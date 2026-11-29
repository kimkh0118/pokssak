"""국토교통부 실거래 자료: 단독·다가구 매매(15126465), 토지 매매(15126466).
지역코드(시군구 5자리)·계약년월로 조회하고, totalCount 기준으로 모든 페이지를 모은다.
한 페이지라도 실패한 달은 '실패한 달'로 기록하며 거래 0건으로 처리하지 않는다.
지번은 일부만 공개되므로 복원하거나 대상 필지와 연결하지 않는다."""

from __future__ import annotations

import asyncio
import math
from datetime import date

import httpx

from .. import db as dbm
from ..clock import now, now_iso
from ..codes import num, text
from ..settings import settings
from .common import fail, get, ok, parse_data_go_kr, retry_transient

HOUSE = {"source": "국토교통부 단독/다가구 매매 실거래가 자료",
         "url": "https://apis.data.go.kr/1613000/RTMSDataSvcSHTrade/getRTMSDataSvcSHTrade"}
LAND = {"source": "국토교통부 토지 매매 실거래가 자료",
        "url": "https://apis.data.go.kr/1613000/RTMSDataSvcLandTrade/getRTMSDataSvcLandTrade"}
PAGE_SIZE = 1000


def _date(i: dict) -> str:
    return f"{text(i.get('dealYear')) or '0000'}-{(text(i.get('dealMonth')) or '1').zfill(2)}-{(text(i.get('dealDay')) or '1').zfill(2)}"


def _won(v) -> int | None:
    n = num(v)
    return round(n * 10_000) if n is not None else None  # 만원 → 원


def _cancelled(i: dict) -> bool:
    return text(i.get("cdealType")) == "O" or bool(text(i.get("cdealDay")))


def house_from_item(i: dict) -> dict:
    year = num(i.get("buildYear"))
    return {
        "kind": "house", "umdNm": text(i.get("umdNm")), "houseType": text(i.get("houseType")),
        "jibunMasked": text(i.get("jibun")),
        "landArea": num(i.get("plottageAr")), "floorArea": num(i.get("totalFloorAr")),
        "dealDate": _date(i), "amountWon": _won(i.get("dealAmount")),
        "buildYear": int(year) if year and year > 1900 else None,  # 실제 자료의 1900은 '미상'
        "cancelled": _cancelled(i), "dealingGbn": text(i.get("dealingGbn")), "shareDeal": False,
    }


def land_from_item(i: dict) -> dict:
    return {
        "kind": "land", "umdNm": text(i.get("umdNm")), "jibunMasked": text(i.get("jibun")),
        "landArea": num(i.get("dealArea")), "jimok": text(i.get("jimok")), "zoning": text(i.get("landUse")),
        "dealDate": _date(i), "amountWon": _won(i.get("dealAmount")),
        "cancelled": _cancelled(i), "dealingGbn": text(i.get("dealingGbn")),
        "shareDeal": text(i.get("shareDealingType")) == "지분",
    }


def recent_months(n: int, today: date) -> list[str]:
    """이번 달을 뺀 최근 n개월 YYYYMM(신고 지연 고려)."""
    out, y, m = [], today.year, today.month
    for _ in range(n):
        m -= 1
        if m == 0:
            y, m = y - 1, 12
        out.append(f"{y}{m:02d}")
    return out


# 가격 일괄 확인 중에는 같은 구·같은 기간 실거래를 한 번만 받아 여러 집이 같이 쓴다(pricewatch.check_all 이 켜고 끔)
batch_cache: dict | None = None


async def collect(kind: str, lawd_cd: str, months: list[str]) -> dict:
    key = (kind, lawd_cd, tuple(months))
    if batch_cache is not None and key in batch_cache:
        return batch_cache[key]
    out = await _collect(kind, lawd_cd, months)
    if batch_cache is not None and out.get("ok"):
        batch_cache[key] = out
    return out


FRESH_RECENT, FRESH_OLD = 12 * 3600, 7 * 86400  # 최근 석 달은 12시간, 그 전은 일주일마다 다시 받는다
CONCURRENCY = 6  # 한꺼번에 많이 부르면 기관 서버가 거절해서 나눠 부른다


_down: dict[str, float] = {}


def _load(kind: str, lawd: str) -> dict:
    """저장해 둔 달 {YYYYMM: {at, items}}. 없으면 예전 조회 기록에서 빠진 달 없는 것을 가져온다."""
    with dbm.connect() as c:
        r = c.execute("SELECT months FROM trade_cache WHERE kind = ? AND lawd_cd = ?", (kind, lawd)).fetchone()
        if r:
            return dbm.loads(r["months"])
        rows = c.execute("SELECT payload FROM public_lookups WHERE mode = 'live' AND pnu LIKE ? ORDER BY created_at DESC LIMIT 12",
                         (lawd + "%",)).fetchall()
    for row in rows:
        t = dbm.loads(row["payload"]).get("houseTrades" if kind == "house" else "landTrades") or {}
        if t.get("ok") and not t.get("failedMonths") and t.get("monthsQueried"):
            out = {m: {"at": 0, "items": []} for m in t["monthsQueried"]}
            for x in t["data"]:
                m = x["dealDate"][:7].replace("-", "")
                if m in out:
                    out[m]["items"].append(x)
            return out
    return {}


def _save(kind: str, lawd: str, months: dict) -> None:
    with dbm.connect() as c:
        c.execute("INSERT OR REPLACE INTO trade_cache VALUES (?, ?, ?, ?)", (kind, lawd, dbm.dumps(months), now_iso()))


async def _collect(kind: str, lawd_cd: str, months: list[str]) -> dict:
    spec, mapper = (HOUSE, house_from_item) if kind == "house" else (LAND, land_from_item)
    if not settings.data_go_kr_key:
        return fail("not_configured", spec["source"], "DATA_GO_KR_SERVICE_KEY가 설정되지 않았습니다.")
    saved = _load(kind, lawd_cd)
    t = now().timestamp()
    need = [m for i, m in enumerate(months) if m not in saved or t - saved[m]["at"] > (FRESH_RECENT if i < 3 else FRESH_OLD)]
    gate = asyncio.Semaphore(CONCURRENCY)

    async with httpx.AsyncClient() as client:
        @retry_transient
        async def page(ym: str, no: int) -> dict:
            status, body = await get(client, spec["url"], {"serviceKey": settings.data_go_kr_key, "LAWD_CD": lawd_cd,
                                                         "DEAL_YMD": ym, "pageNo": no, "numOfRows": PAGE_SIZE}, spec["source"])
            return body if status is None else parse_data_go_kr(body, status, spec["source"])

        async def month(ym: str) -> dict:
            async with gate:
                first = await page(ym, 1)
                if not first["ok"]:
                    return first
                items = list(first["items"])
                for no in range(2, math.ceil((first["totalCount"] or 0) / PAGE_SIZE) + 1):
                    nxt = await page(ym, no)
                    if not nxt["ok"]:
                        return {**nxt, "partialPages": no - 1}
                    items += nxt["items"]
                return {"ok": True, "items": items}

        results = {}
        if need and now().timestamp() < _down.get(kind, 0):  # 방금 장애였으면 5분 동안은 저장된 자료만 쓴다
            down = fail("upstream", spec["source"], "기관 서버 장애로 잠시 뒤 다시 시도합니다.")
            results = {m: down for m in need}
        elif need:  # 한 달 먼저 불러 보고, 기관 장애·인증 문제면 나머지는 부르지 않는다(기다림·호출 낭비 방지)
            results[need[0]] = await month(need[0])
            if results[need[0]]["ok"]:
                results |= dict(zip(need[1:], await asyncio.gather(*(month(m) for m in need[1:]))))
            else:
                _down[kind] = t + 300
                results |= {m: results[need[0]] for m in need[1:]}

    for m, r in results.items():
        if r["ok"]:
            saved[m] = {"at": t, "items": [mapper(i) for i in r["items"]]}
    if any(r["ok"] for r in results.values()):
        _save(kind, lawd_cd, {m: v for m, v in saved.items() if m >= months[-1]})
    have = [m for m in months if m in saved]
    failed = [m for m in months if m not in saved]
    if not have:  # 저장된 것도 없으면 실패로 알린다(0건으로 보지 않음)
        return next(r for r in results.values() if not r["ok"])
    stale = [m for m in have if m in results and not results[m]["ok"]]
    trades = [x for m in have for x in saved[m]["items"]]
    out = ok(trades, spec["source"], asOf=f"{months[-1]}~{months[0]} 계약분", unit="원, ㎡",
             note=f"조회 실패한 달: {', '.join(failed)} (거래 0건으로 처리하지 않음)" if failed else None)
    out.update(monthsQueried=months, failedMonths=failed, staleMonths=stale)
    return out
