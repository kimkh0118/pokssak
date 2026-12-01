"""내 자산 상세·금액 조정·결과 공유.
조정한 금액은 공공자료 계산을 바꾸지 않고 따로 보관한다. 공유는 만든 때의 요약만 저장하고 30일 뒤 닫힌다."""

from __future__ import annotations

import secrets
from datetime import timedelta

from . import analyses, db as dbm, engine, valuation
from .clock import now, now_iso

SHARE_DAYS = 30
MAX_SHARES = 10
MAX_WON = 100_000_000_000
# 금액을 낼 수 없는 권리·대상 문제(화면의 LEGAL_KEYS 와 같은 목록)
LEGAL = ("소유 형태", "법인", "소유자가 다름", "임차인", "공동주택", "집합", "부산광역시", "주용도", "범위와 비용을 구분")


class AssetError(Exception):
    pass


def history(c, watch_id: str) -> list[dict]:
    """하루 한 점. 계산 기준이 바뀐 앞 기록은 값이 튀어 보이므로 뺀다."""
    rows = c.execute("SELECT house_value, land_value, checked_at FROM price_snapshots WHERE watch_id = ? AND rule = ? "
                     "ORDER BY id DESC LIMIT 180", (watch_id, valuation.RULE)).fetchall()
    days: dict[str, dict] = {}
    for r in reversed(rows):
        days[r["checked_at"][:10]] = {"date": r["checked_at"][:10], "house": r["house_value"], "land": r["land_value"]}
    return list(days.values())[-90:]


def _watch(c, user: dict, watch_id: str):
    row = c.execute("SELECT w.id, w.analysis_id, w.created_at, a.road_addr, a.jibun_addr FROM watched_assets w JOIN assets a ON a.id = w.asset_id "
                    "WHERE w.id = ? AND w.user_id = ? AND w.deleted_at IS NULL", (watch_id, user["id"])).fetchone()
    if not row:
        raise analyses.NotFound("내 자산을 찾을 수 없어요.")
    return row


def _adjust_row(c, watch_id: str) -> dict | None:
    r = c.execute("SELECT house, land, demolition, updated_at FROM asset_adjustments WHERE watch_id = ?", (watch_id,)).fetchone()
    return dict(r) if r else None


def _calc(data: dict) -> dict | None:
    """금액을 낼 수 있는 결과의 기준 계산. 권리·대상 문제가 있으면 None."""
    if any(k in h for h in data["eligibility"]["holdReasons"] for k in LEGAL):
        return None
    calc = data["result"]["calc"]
    return calc["withoutSupport"]["base"] if calc else None


def _rescale(b: dict, adj: dict) -> dict:
    return engine.scenario(adj["house"], adj["land"], adj["demolition"], b["C_H"], b["C_L"], b["G"])


def detail(user: dict, watch_id: str) -> dict:
    with dbm.connect() as c:
        w = _watch(c, user, watch_id)
        hist, adj = history(c, watch_id), _adjust_row(c, watch_id)
    data = analyses.get(w["analysis_id"], user, None)
    b = _calc(data)
    ref = data["reference"]
    return {"id": w["id"], "analysisId": w["analysis_id"], "createdAt": w["created_at"], "roadAddr": w["road_addr"], "jibunAddr": w["jibun_addr"],
            "draft": bool(data["answers"].get("draft")), "base": b, "blocked": b is None and bool(data["result"]["calc"]),
            "demolitionKnown": bool((data["result"]["calc"] or {}).get("demolitionKnown")),
            "adjust": adj, "adjusted": _rescale(b, adj) if b and adj else None,
            "score": (ref["house"].get("condition") or {}).get("score"), "dataIssue": data["dataIssue"],
            "official": data["trend"]["official"]["points"], "history": hist, "updatedAt": data["updatedAt"]}


def set_adjust(user: dict, watch_id: str, body: dict) -> dict:
    vals = []
    for k, label in (("house", "집값"), ("land", "땅값"), ("demolition", "철거비")):
        v = body.get(k)
        if isinstance(v, bool) or not isinstance(v, (int, float)) or not 0 <= v <= MAX_WON or (k != "demolition" and v <= 0):
            raise AssetError(f"{label}을 확인해 주세요.")
        vals.append(float(v))
    with dbm.connect() as c:
        _watch(c, user, watch_id)
        c.execute("INSERT INTO asset_adjustments VALUES (?, ?, ?, ?, ?) ON CONFLICT(watch_id) DO UPDATE SET house = excluded.house, "
                  "land = excluded.land, demolition = excluded.demolition, updated_at = excluded.updated_at", (watch_id, *vals, now_iso()))
    return detail(user, watch_id)


def clear_adjust(user: dict, watch_id: str) -> dict:
    with dbm.connect() as c:
        _watch(c, user, watch_id)
        c.execute("DELETE FROM asset_adjustments WHERE watch_id = ?", (watch_id,))
    return detail(user, watch_id)


# ---------------------------------------------------------------- 공유
def create_share(user: dict, analysis_id: str, guest: str | None, show_address: bool, use_adjusted: bool) -> dict:
    data = analyses.get(analysis_id, user, guest)
    b = _calc(data)
    if not b:
        raise AssetError("금액이 계산된 결과만 공유할 수 있어요.")
    known = data["result"]["calc"]["demolitionKnown"]
    with dbm.connect() as c:
        w = c.execute("SELECT id FROM watched_assets WHERE analysis_id = ? AND user_id = ? AND deleted_at IS NULL", (analysis_id, user["id"])).fetchone()
        adj = _adjust_row(c, w["id"]) if w and use_adjusted else None
    if use_adjusted and not adj:
        raise AssetError("저장한 조정 금액이 없어요.")
    if adj:
        b, known = _rescale(b, adj), True
    a = data["address"]
    payload = {"place": a.get("roadAddr") if show_address else " ".join(x for x in ("부산", a.get("sggNm"), a.get("emdNm")) if x),
               "showAddress": show_address, "adjusted": bool(adj), "demolitionKnown": known, "draft": bool(data["answers"].get("draft")),
               "sample": data["mode"] == "sample", "dataIssue": data["dataIssue"], "calculatedAt": data["updatedAt"],
               **{k: b[k] for k in ("H", "L", "D", "M_H", "M_L", "N_H", "N_L", "delta")}}
    token, t = secrets.token_urlsafe(18), now()
    with dbm.connect() as c:
        c.execute("DELETE FROM shares WHERE expires_at <= ?", (t.isoformat(),))
        n = c.execute("SELECT COUNT(*) AS n FROM shares WHERE user_id = ? AND analysis_id = ?", (user["id"], analysis_id)).fetchone()["n"]
        if n >= MAX_SHARES:
            raise AssetError(f"공유 링크는 집마다 {MAX_SHARES}개까지예요. 안 쓰는 링크를 지워 주세요.")
        expires = (t + timedelta(days=SHARE_DAYS)).isoformat()
        c.execute("INSERT INTO shares VALUES (?, ?, ?, ?, ?, ?)", (token, user["id"], analysis_id, dbm.dumps(payload), t.isoformat(), expires))
    return {"token": token, "place": payload["place"], "adjusted": payload["adjusted"], "expiresAt": expires}


def list_shares(user: dict, analysis_id: str) -> list[dict]:
    with dbm.connect() as c:
        rows = c.execute("SELECT token, payload, expires_at FROM shares WHERE user_id = ? AND analysis_id = ? AND expires_at > ? ORDER BY created_at DESC",
                         (user["id"], analysis_id, now().isoformat())).fetchall()
    return [{"token": r["token"], "expiresAt": r["expires_at"], **{k: dbm.loads(r["payload"])[k] for k in ("place", "adjusted")}} for r in rows]


def delete_share(user: dict, token: str) -> None:
    with dbm.connect() as c:
        n = c.execute("DELETE FROM shares WHERE token = ? AND user_id = ?", (token, user["id"])).rowcount
    if not n:
        raise analyses.NotFound("공유 링크를 찾을 수 없어요.")


def open_share(token: str) -> dict:
    with dbm.connect() as c:
        r = c.execute("SELECT payload, expires_at FROM shares WHERE token = ? AND expires_at > ?", (token, now().isoformat())).fetchone()
    if not r:
        raise analyses.NotFound("공유가 끝났거나 없는 링크예요. 보낸 분께 다시 요청해 주세요.")
    return dbm.loads(r["payload"]) | {"expiresAt": r["expires_at"]}
