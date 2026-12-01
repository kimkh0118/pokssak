"""집마다 향후 1년 집값 전망(5단계). 금액은 예상하지 않는다.

서버가 공공자료로 사실을 계산해 주고, AI는 단계와 그 사실 번호만 고른다(AI가 숫자나 이유를 지어낼 수 없음).
주소·이름·쓴 글은 전망에 쓰지 않는다. 사실과 정반대이거나 근거가 약한 '대폭'은 서버가 낮춘다."""

from __future__ import annotations

from datetime import datetime, timedelta
from statistics import median

from .clock import now_iso
from .comps import dong_group

LEVELS = ("big_up", "up", "flat", "down", "big_down")
CONFIDENCE = ("high", "mid", "low")
BIG = 7.0  # 이만큼 움직인 사실이 둘 이상 없으면 '대폭'이라고 하지 않는다
MIN_N = 8  # 동네, 구는 이 두 배
ODD = 25.0  # 1년에 이보다 크게 움직인 값은 팔린 집의 종류가 달라 생긴 착시로 보고 쓰지 않는다


WAIT = timedelta(days=7)


def next_at(look: dict) -> datetime:
    return datetime.fromisoformat(look["at"]) + WAIT


def _units(trades: dict, months: set[str], dong: str | None, kind: str) -> list[float]:
    out = []
    for t in trades["data"] if (trades or {}).get("ok") else []:
        if t.get("cancelled") or t.get("shareDeal") or not t.get("amountWon") or not t.get("landArea"):
            continue
        if t["dealDate"][:7].replace("-", "") not in months or (dong and dong_group(t.get("umdNm")) != dong):
            continue
        if kind == "house" and t.get("houseType") and t["houseType"] not in ("단독", "다가구"):
            continue
        if kind == "land" and t.get("jimok") not in (None, "대"):
            continue
        out.append(t["amountWon"] / t["landArea"])
    return out


def facts(lk: dict) -> list[dict]:
    """[{id, text, pct}] pct 는 값의 변화율(방향·크기 검사용). 최근 두 달은 신고가 덜 끝나 뺀다."""
    out: list[dict] = []

    def add(text: str, pct: float | None = None):
        out.append({"id": f"f{len(out) + 1}", "text": text, "pct": None if pct is None else round(pct, 1)})

    def say(p: float) -> str:
        return "거의 그대로예요" if abs(p) < 1 else f"{abs(p):.0f}% {'올랐어요' if p > 0 else '내렸어요'}"
    m = lk["months"]["extended"]
    late, early = set(m[2:13]), set(m[13:24])
    a = lk.get("address") or {}
    sgg, dong = a.get("sggNm") or "이 구", dong_group(a.get("emdNm"))
    ht, lt = lk["houseTrades"], lk["landTrades"]
    if not ht.get("failedMonths"):
        for where, d in ((dong, dong), (sgg, None)):  # 동네 거래가 넉넉하면 동네, 아니면 구
            x, y = _units(ht, late, d, "house"), _units(ht, early, d, "house")
            need = MIN_N if d else MIN_N * 2
            p = (median(x) / median(y) - 1) * 100 if len(x) >= need and len(y) >= need else None
            if p is not None and abs(p) <= ODD:
                add(f"{where} 집값이 1년 전보다 {say(p)}", p)
                break
        x, y = _units(ht, set(m[2:8]), None, "house"), _units(ht, set(m[8:14]), None, "house")
        if len(x) >= MIN_N * 2 and len(y) >= MIN_N * 2:
            p = (median(x) / median(y) - 1) * 100
            if abs(p) <= ODD:
                add(f"{sgg} 집값이 최근 6개월 {say(p)}", p)
        nx, ny = len(_units(ht, late, None, "house")), len(_units(ht, early, None, "house"))
        if nx + ny >= 20 and ny:
            v = (nx / ny - 1) * 100
            add(f"{sgg} 집 거래가 1년 전보다 {'비슷해요' if abs(v) < 10 else f'{abs(v):.0f}% ' + ('늘었어요' if v > 0 else '줄었어요')}")
    if lt.get("ok") and not lt.get("failedMonths"):
        x, y = _units(lt, late, None, "land"), _units(lt, early, None, "land")
        p = (median(x) / median(y) - 1) * 100 if len(x) >= MIN_N * 2 and len(y) >= MIN_N * 2 else None
        if p is not None and abs(p) <= ODD:
            add(f"{sgg} 땅값이 1년 전보다 {say(p)}", p)
    hp = lk.get("housePrice") or {}
    hist = ((hp.get("data") or {}).get("history") or []) if hp.get("ok") else []
    if len(hist) >= 2 and hist[-2].get("price"):
        p = (hist[-1]["price"] / hist[-2]["price"] - 1) * 100
        add(f"이 집 공시가격이 작년보다 {say(p)}", p)
    land = lk["land"]["data"] if lk["land"]["ok"] else {}
    lh = land.get("history") or []
    if len(lh) >= 2 and lh[-2].get("price"):
        p = (lh[-1]["price"] / lh[-2]["price"] - 1) * 100
        add(f"이 땅 공시지가가 작년보다 {say(p)}", p)
    if not any(f["pct"] is not None for f in out):
        return []  # 값의 흐름을 하나도 모르면 전망하지 않는다
    return out


PROMPT = ("outlook: 아래 [사실]만 보고 이 집의 1년 뒤 값을 고른다. big_up(+7%↑) up(+2~7%) flat(±2%) down(-2~-7%) big_down(-7%↓). "
          "한 해의 공시가격보다 실거래 흐름을, 오래된 흐름보다 최근 흐름을 더 본다. 사실이 엇갈리거나 약하면 flat과 low. "
          "reasons는 근거가 된 사실 번호(f1 등) 1~3개, confidence는 high·mid·low.")


def as_text(fs: list[dict]) -> str:
    return "[사실]\n" + "\n".join(f"{f['id']}: {f['text']}" for f in fs)


def check(raw, fs: list[dict]) -> dict | None:
    """AI 답 검사. 없는 근거는 버리고, 사실과 어긋나면 낮춘다."""
    if not isinstance(raw, dict) or raw.get("level") not in LEVELS or not fs:
        return None
    level = raw["level"]
    conf = raw.get("confidence") if raw.get("confidence") in CONFIDENCE else "low"
    by = {f["id"]: f for f in fs}
    reasons = [by[i] for i in dict.fromkeys(x for x in (raw.get("reasons") or []) if isinstance(x, str)) if i in by][:3]
    pcts = [f["pct"] for f in fs if f["pct"] is not None]
    up, down = level in ("up", "big_up"), level in ("down", "big_down")
    if (up and max(pcts) <= 0) or (down and min(pcts) >= 0):  # 사실 가운데 같은 방향이 하나도 없음
        level, conf = "flat", "low"
    elif level == "big_up" and sum(p >= BIG for p in pcts) < 2:
        level = "up"
    elif level == "big_down" and sum(p <= -BIG for p in pcts) < 2:
        level = "down"
    if len(pcts) < 2 or (max(pcts) > 2 and min(pcts) < -2):  # 근거가 하나뿐이거나 방향이 엇갈림
        conf = "low" if len(pcts) < 2 or conf == "low" else "mid"
    if not reasons:
        reasons, conf = [f for f in fs if f["pct"] is not None][:2], "low"
    band = lambda p: "up" if p > 2 else "down" if p < -2 else "flat"  # noqa: E731
    way = "up" if level in ("up", "big_up") else "down" if level in ("down", "big_down") else "flat"
    agree = {"same": sum(band(p) == way for p in pcts), "total": len(pcts)}  # AI 확신이 아니라 같은 방향인 사실의 수
    return {"level": level, "confidence": conf, "agree": agree, "reasons": [f["text"] for f in reasons], "at": now_iso()}
