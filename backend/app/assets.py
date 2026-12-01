"""내 자산 상세·결과 공유.
공유는 만든 때의 요약만 저장하고 30일 뒤 닫힌다."""

from __future__ import annotations

import secrets
from datetime import timedelta

from . import analyses, db as dbm, valuation
from .clock import now, now_iso

SHARE_DAYS = 30
MAX_SHARES = 10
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


# 처리 방법별 할 일(순서대로). 화면 글은 frontend/src/lib/plans.ts
STEPS = {"house": ("registry", "tidy", "broker", "contract"),
         "land": ("registry", "support", "quote", "work", "report", "broker")}


def progress(c, watch_id: str) -> dict:
    r = c.execute("SELECT nickname, plan, done FROM asset_progress WHERE watch_id = ?", (watch_id,)).fetchone()
    return {"nickname": r["nickname"], "plan": r["plan"], "done": dbm.loads(r["done"])} if r else {"nickname": None, "plan": None, "done": []}


def set_progress(user: dict, watch_id: str, body: dict) -> dict:
    """보낸 항목만 바꾼다. 방법을 바꿔도 마친 일은 남겨 둔다(되돌리면 그대로)."""
    with dbm.connect() as c:
        _watch(c, user, watch_id)
        p = progress(c, watch_id)
        if "nickname" in body:
            v = body["nickname"]
            if v is not None and (not isinstance(v, str) or len(v.strip()) > 20):
                raise AssetError("집 이름은 20자까지 쓸 수 있어요.")
            p["nickname"] = (v or "").strip() or None
        if "plan" in body:
            if body["plan"] is not None and (not isinstance(body["plan"], str) or body["plan"] not in STEPS):
                raise AssetError("처리 방법을 다시 골라 주세요.")
            p["plan"] = body["plan"]
        if "step" in body:
            step = body["step"]
            if not isinstance(step, str) or step not in STEPS.get(p["plan"] or "", ()) or not isinstance(body.get("on"), bool):
                raise AssetError("할 일을 다시 확인해 주세요.")
            p["done"] = [x for x in p["done"] if x != step] + ([step] if body["on"] else [])
        c.execute("INSERT INTO asset_progress VALUES (?, ?, ?, ?, ?) ON CONFLICT(watch_id) DO UPDATE SET nickname = excluded.nickname, "
                  "plan = excluded.plan, done = excluded.done, updated_at = excluded.updated_at",
                  (watch_id, p["nickname"], p["plan"], dbm.dumps(p["done"]), now_iso()))
    return p


def _calc(data: dict) -> dict | None:
    """금액을 낼 수 있는 결과의 기준 계산. 권리·대상 문제가 있으면 None."""
    if any(k in h for h in data["eligibility"]["holdReasons"] for k in LEGAL):
        return None
    calc = data["result"]["calc"]
    return calc["withoutSupport"]["base"] if calc else None


def detail(user: dict, watch_id: str) -> dict:
    with dbm.connect() as c:
        w, prog = _watch(c, user, watch_id), progress(c, watch_id)
    data = analyses.get(w["analysis_id"], user, None)
    b = _calc(data)
    return {"id": w["id"], "analysisId": w["analysis_id"], "createdAt": w["created_at"], "roadAddr": w["road_addr"], "jibunAddr": w["jibun_addr"],
            "draft": bool(data["answers"].get("draft")), "base": b, "blocked": b is None and bool(data["result"]["calc"]),
            "demolitionKnown": bool((data["result"]["calc"] or {}).get("demolitionKnown")),
            "progress": prog, "updatedAt": data["updatedAt"]}


# ---------------------------------------------------------------- 공유
def create_share(user: dict, analysis_id: str, guest: str | None, show_address: bool) -> dict:
    data = analyses.get(analysis_id, user, guest)
    b = _calc(data)
    if not b:
        raise AssetError("금액이 계산된 결과만 공유할 수 있어요.")
    known = data["result"]["calc"]["demolitionKnown"]
    a = data["address"]
    payload = {"place": a.get("roadAddr") if show_address else " ".join(x for x in ("부산", a.get("sggNm"), a.get("emdNm")) if x),
               "showAddress": show_address, "demolitionKnown": known, "draft": bool(data["answers"].get("draft")),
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
    return {"token": token, "place": payload["place"], "expiresAt": expires}


def list_shares(user: dict, analysis_id: str) -> list[dict]:
    with dbm.connect() as c:
        rows = c.execute("SELECT token, payload, expires_at FROM shares WHERE user_id = ? AND analysis_id = ? AND expires_at > ? ORDER BY created_at DESC",
                         (user["id"], analysis_id, now().isoformat())).fetchall()
    return [{"token": r["token"], "expiresAt": r["expires_at"], "place": dbm.loads(r["payload"])["place"]} for r in rows]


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
