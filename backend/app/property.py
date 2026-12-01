"""주소 → 6개 공공자료 조회 → 기본정보·범위·지원 대상 점검. 공공자료 캐시(public_lookups)에는 개인정보가 없다."""

from __future__ import annotations

import time
from collections import OrderedDict
from datetime import datetime, timedelta

import asyncio
import uuid

from . import db as dbm
from .adapters import building, juso, sample, trades, vworld
from .clock import now, now_iso, today_kst
from .codes import is_busan

COLLECTIVE = ("아파트", "연립주택", "다세대주택", "공동주택", "오피스텔")


_found: OrderedDict[str, dict] = OrderedDict()  # 검색해서 보여 준 주소(주소 id → 기관이 준 값)


async def search(mode: str, keyword: str) -> dict:
    if mode == "sample":
        return sample.search(keyword)
    r = await juso.search(keyword)
    for a in r["data"] if r["ok"] else []:
        _found[a["id"]] = a
        _found.move_to_end(a["id"])
    while len(_found) > 2000:
        _found.popitem(last=False)
    return r


async def trusted(mode: str, address: dict) -> dict:
    """화면이 보낸 주소를 그대로 믿지 않고 기관이 준 주소로 바꾼다(가짜 주소·다른 땅 번호 저장을 막음)."""
    if mode == "sample":
        return address
    aid, road = address.get("id"), address.get("roadAddr")
    if not isinstance(aid, str) or not isinstance(road, str):
        raise ValueError("주소를 다시 검색해 주세요.")
    if aid not in _found:  # 서버가 다시 켜진 뒤: 같은 주소를 다시 찾아 확인한다
        r = await search(mode, road.split("(")[0].strip()[:80])
        if not r["ok"]:
            raise ValueError("주소를 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요.")
    if aid not in _found:
        raise ValueError("주소를 다시 검색해 주세요.")
    return dict(_found[aid])


def is_main(b: dict) -> bool:
    return not b.get("mainAtchGbCdNm") or "주건축물" in b["mainAtchGbCdNm"]


def public_checks(address: dict, buildings: dict, land: dict) -> list[dict]:
    """공공자료로 알 수 있는 지원 대상 조건. status: pass | fail | unknown"""
    checks = []

    def add(key, label, status, detail):
        checks.append({"key": key, "label": label, "status": status, "detail": detail})

    add("busan", "부산광역시 소재", "pass" if is_busan(address.get("admCd")) else "fail",
        "법정동코드 앞자리 26" if is_busan(address.get("admCd")) else "부산광역시 주소가 아닙니다.")
    if address.get("bdKdcd") == "1":
        add("type", "단독·다가구주택", "fail", "공동주택(아파트·연립·다세대) 호실은 대상이 아닙니다.")
    elif not buildings["ok"]:
        add("type", "단독·다가구주택", "unknown", f"건축물대장 확인 불가: {buildings['error']['message']}")
    else:
        main = [b for b in buildings["data"] if is_main(b)]
        collective = any("집합" in (b.get("regstrKindCdNm") or "") or any(c in (b.get("mainPurpsCdNm") or "") for c in COLLECTIVE)
                         for b in buildings["data"])
        detached = any((b.get("mainPurpsCd") or "").startswith("01") for b in main)
        if collective:
            add("type", "단독·다가구주택", "fail", "집합건축물·공동주택입니다.")
        elif detached:
            add("type", "단독·다가구주택", "pass", ", ".join(dict.fromkeys(b.get("mainPurpsCdNm") or "" for b in main)))
        else:
            add("type", "단독·다가구주택", "fail", f"주용도: {', '.join(dict.fromkeys(b.get('mainPurpsCdNm') or '미상' for b in main))}")

    # 분석 범위와 공적 자료 일치
    if buildings["ok"]:
        main = [b for b in buildings["data"] if is_main(b)]
        bylot = any((b.get("bylotCnt") or 0) > 0 for b in buildings["data"])
        if len(main) > 1 or bylot:
            add("scope", "분석할 건물·필지 범위", "unknown",
                ("주건축물 여러 개" if len(main) > 1 else "") + (" · 다른 필지(외필지)에 걸친 건물" if bylot else "") + " — 범위 확인 필요")
        else:
            add("scope", "분석할 건물·필지 범위", "pass", "주건축물 1개, 단일 필지")
        plat = next((b.get("platArea") for b in main if b.get("platArea")), None)
        if land["ok"] and plat and land["data"].get("lndpclAr"):
            diff = abs(plat - land["data"]["lndpclAr"]) / land["data"]["lndpclAr"]
            add("consistency", "건축물대장·토지정보 일치", "pass" if diff <= 0.05 else "fail",
                f"대지면적 {plat:g}㎡ / 토지면적 {land['data']['lndpclAr']:g}㎡" + ("" if diff <= 0.05 else " — 차이가 커서 범위 확인 필요"))
        else:
            add("consistency", "건축물대장·토지정보 일치", "unknown", "비교할 면적 정보가 부족합니다.")
    else:
        add("scope", "분석할 건물·필지 범위", "unknown", "건축물대장을 확인하지 못했습니다.")
        add("consistency", "건축물대장·토지정보 일치", "unknown", "건축물대장을 확인하지 못했습니다.")
    return checks


FALLBACK_KINDS = ("network", "upstream", "rate_limit", "parse")


def _with_saved(pnu: str, parts: dict) -> dict:
    """기관 서버가 잠깐 끊겼으면 같은 땅을 예전에 조회해 둔 자료를 쓴다(meta.stale 표시). '자료 없음'은 바꾸지 않는다."""
    need = [k for k, v in parts.items() if not v["ok"] and (v.get("error") or {}).get("kind") in FALLBACK_KINDS]
    if not need:
        return parts
    out = dict(parts)
    with dbm.connect() as c:
        rows = c.execute("SELECT payload FROM public_lookups WHERE mode = 'live' AND pnu = ? ORDER BY created_at DESC LIMIT 8", (pnu,)).fetchall()
    for row in rows:
        old = dbm.loads(row["payload"])
        for k in list(need):
            v = old.get(k)
            if v and v.get("ok"):
                out[k] = v | {"meta": (v.get("meta") or {}) | {"stale": True}}
                need.remove(k)
        if not need:
            break
    return out


BUILDING_FRESH = timedelta(days=7)  # 건축물대장은 거의 바뀌지 않는다
BUILDING_SHORT = 4  # 예전 자료가 있으면 이만큼만 다시 시도하고 예전 자료를 쓴다
BUILDING_LONG = 12  # 처음 조회하는 집도 재시도까지 합쳐 이 이상은 기다리지 않는다
_bld_down = 0.0


def _saved_building(pnu: str) -> dict | None:
    with dbm.connect() as c:
        rows = c.execute("SELECT payload FROM public_lookups WHERE mode = 'live' AND pnu = ? ORDER BY created_at DESC LIMIT 3", (pnu,)).fetchall()
    for row in rows:
        b = dbm.loads(row["payload"]).get("buildings") or {}
        if b.get("ok"):
            return b
    return None


async def _buildings(pnu: str) -> dict:
    """건축물대장: 일주일 안에 받은 것은 바로 쓰고, 오래됐으면 잠깐만 다시 시도한다(기관 서버가 자주 느려서)."""
    global _bld_down
    saved = await asyncio.to_thread(_saved_building, pnu)
    stale = saved and saved | {"meta": (saved.get("meta") or {}) | {"stale": True}}
    if saved:
        at = (saved.get("meta") or {}).get("fetchedAt")
        if at and now() - datetime.fromisoformat(at) < BUILDING_FRESH:
            return saved
        if time.monotonic() < _bld_down:  # 방금 느렸으면 5분 동안은 예전 자료
            return stale
    try:
        out = await asyncio.wait_for(building.titles(pnu), BUILDING_SHORT if saved else BUILDING_LONG)
    except asyncio.TimeoutError:
        out = {"ok": False, "data": None, "error": {"kind": "network", "source": building.SOURCE, "message": "응답 시간이 초과되었습니다.", "code": None}}
    if not out["ok"] and out["error"]["kind"] in FALLBACK_KINDS:
        _bld_down = time.monotonic() + 300
        return stale or out
    return out


async def lookup(mode: str, address: dict) -> dict:
    if mode == "sample":
        known = next((a for a in sample.ADDRESSES if a["id"] == address.get("id")), None)
        if not known:
            raise ValueError("알 수 없는 예시 주소입니다.")
        address = known
    pnu = address.get("pnu")
    if not pnu:
        raise ValueError("지번(법정동코드·본번·부번)이 없어 필지를 특정할 수 없습니다.")
    sgg = pnu[:5]
    base_months = trades.recent_months(12, today_kst())
    ext_months = trades.recent_months(24, today_kst())

    if mode == "sample":
        results = (sample.buildings(pnu), sample.characteristics(pnu), sample.land_use(pnu),
                   sample.trades("house", ext_months), sample.trades("land", ext_months),
                   {"ok": False, "data": None, "error": {"kind": "no_result", "message": "예시 모드"}})
    else:
        results = await asyncio.gather(_buildings(pnu), vworld.characteristics(pnu), vworld.land_use(pnu),
                                       trades.collect("house", sgg, ext_months), trades.collect("land", sgg, ext_months),
                                       vworld.house_price(pnu))
    bld, land, use, house_trades, land_trades, house_price = results
    if mode == "live":
        s = _with_saved(pnu, {"buildings": bld, "land": land, "landUse": use, "housePrice": house_price})
        bld, land, use, house_price = s["buildings"], s["land"], s["landUse"], s["housePrice"]

    out = {
        "id": str(uuid.uuid4()), "mode": mode, "createdAt": now_iso(), "address": address, "pnu": pnu,
        "buildings": bld, "land": land, "landUse": use, "houseTrades": house_trades, "landTrades": land_trades,
        "housePrice": house_price,  # 개별주택가격(공시) — 시세 추정 보조 근거
        "months": {"base": base_months, "extended": ext_months},
        "mainBuildings": [b for b in bld["data"] if is_main(b)] if bld["ok"] else [],
        "checks": public_checks(address, bld, land),
    }
    payload = dbm.dumps(out)
    with dbm.connect() as c:
        c.execute("INSERT INTO public_lookups VALUES (?, ?, ?, ?, ?)", (out["id"], mode, pnu, payload, out["createdAt"]))
    _keep(out["id"], payload)
    return out


_recent: OrderedDict[str, str] = OrderedDict()  # 최근 조회(바뀌지 않는 자료)는 원격 DB에서 다시 받지 않는다. 꺼낼 때마다 새로 풀어 서로 섞이지 않게


def _keep(lookup_id: str, payload: str) -> None:
    _recent[lookup_id] = payload
    _recent.move_to_end(lookup_id)
    while len(_recent) > 24:
        _recent.popitem(last=False)


def get_lookup(lookup_id: str) -> dict | None:
    if lookup_id in _recent:
        return dbm.loads(_recent[lookup_id])
    with dbm.connect() as c:
        row = c.execute("SELECT payload FROM public_lookups WHERE id = ?", (lookup_id,)).fetchone()
    if not row:
        return None
    _keep(lookup_id, row["payload"])
    return dbm.loads(row["payload"])
