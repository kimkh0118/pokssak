"""우리 동네 거래: 내 자산과 같은 동에서 새로 신고된 단독·다가구 거래를 찾는다.
실거래 자료는 번지 일부를 가리므로 정확한 위치는 말하지 않는다. 처음 저장할 때는 기준만 남기고 알리지 않는다."""

from __future__ import annotations

import hashlib
from datetime import timedelta

from . import comps, db as dbm
from .clock import now_iso, today_kst

ALERT_DAYS = 120  # 계약 뒤 신고가 늦을 수 있어 넉넉히. 이보다 오래된 거래는 새로 들어와도 알리지 않는다


def key(t: dict) -> str:
    return hashlib.sha256("|".join(str(x) for x in comps._dup_key(t)).encode()).hexdigest()[:16]


def nearby(lk: dict, days: int) -> list[dict]:
    """같은 동 단독·다가구 거래(해제·지분 거래 제외), 최근 계약순"""
    ht, dong = lk.get("houseTrades") or {}, comps.dong_group((lk.get("address") or {}).get("emdNm"))
    if not ht.get("ok") or not dong:
        return []
    since = (today_kst() - timedelta(days=days)).isoformat()
    out, seen = [], set()
    for t in sorted(ht["data"], key=lambda x: x["dealDate"], reverse=True):
        if t["dealDate"] < since or comps.dong_group(t.get("umdNm")) != dong or t.get("cancelled") or t.get("shareDeal") or not t.get("amountWon"):
            continue
        if t.get("houseType") and t["houseType"] not in ("단독", "다가구"):
            continue
        k = key(t)
        if k not in seen:
            seen.add(k)
            out.append(t)
    return out


def recent(lk: dict, limit: int = 3) -> list[dict]:
    return [{k: t.get(k) for k in ("dealDate", "umdNm", "amountWon", "landArea", "buildYear")} for t in nearby(lk, 365)[:limit]]


def fresh(c, watch_id: str, lk: dict) -> list[dict]:
    """이번에 처음 본 거래. 기록이 없으면 지금 것을 기준으로 남기고 빈 목록."""
    if not (lk.get("houseTrades") or {}).get("ok"):
        return []
    now_list = nearby(lk, ALERT_DAYS)
    row = c.execute("SELECT keys FROM area_trades_seen WHERE watch_id = ?", (watch_id,)).fetchone()
    old = set(dbm.loads(row["keys"])) if row else None
    new = [] if old is None else [t for t in now_list if key(t) not in old]
    if old is None or new:
        keys = [key(t) for t in now_list] + [k for k in (old or ())]  # 자료가 잠깐 빠졌다 돌아와도 다시 알리지 않게 남겨 둔다
        c.execute("INSERT INTO area_trades_seen VALUES (?, ?, ?) ON CONFLICT(watch_id) DO UPDATE SET keys = excluded.keys, updated_at = excluded.updated_at",
                  (watch_id, dbm.dumps(list(dict.fromkeys(keys))[:400]), now_iso()))
    return new


def _won(v: float) -> str:
    from .pricewatch import _won as f
    return f(v)


def _line(t: dict) -> str:
    y, m, d = t["dealDate"].split("-")
    parts = [f"땅 {t['landArea']:g}㎡" if t.get("landArea") else None, f"{t['buildYear']}년 지음" if t.get("buildYear") else None, f"{int(m)}월 {int(d)}일 계약"]
    return ", ".join(p for p in parts if p)


def message(new: list[dict]) -> tuple[str, str]:
    dong = new[0]["umdNm"]
    if len(new) == 1:
        return f"{dong} 집이 {_won(new[0]['amountWon'])}에 팔렸어요", _line(new[0])
    rest = f" 외 {len(new) - 3}채" if len(new) > 3 else ""
    return f"{comps.dong_group(dong)}에서 집 {len(new)}채가 팔렸어요", " / ".join(f"{_won(t['amountWon'])}({_line(t)})" for t in new[:3]) + rest
