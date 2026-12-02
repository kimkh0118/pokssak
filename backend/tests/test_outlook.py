"""집값 전망: 서버가 계산한 사실만 근거로 쓰고, 글이 있으면 채점과 한 번에, 없으면 전망만 부른다."""

from fastapi.testclient import TestClient

from datetime import timedelta

from app import clock, condition, db as dbm, outlook
from app.main import app
from app.settings import settings
from tests.test_flow import ANSWERS, lookup

F = [{"id": "f1", "text": "집값이 8% 내렸어요", "pct": -8.0}, {"id": "f2", "text": "공시가격이 1% 올랐어요", "pct": 1.0},
     {"id": "f3", "text": "거래가 줄었어요", "pct": None}]


def look(level, reasons=("f1",), conf="high", fs=F):
    return outlook.check({"level": level, "confidence": conf, "reasons": list(reasons)}, fs)


def test_AI_답을_사실로_검사한다():
    assert look("down")["level"] == "down" and look("down", ("f1", "f9", "f1"))["reasons"] == ["집값이 8% 내렸어요"]
    assert look("big_down")["level"] == "down"  # 크게 움직인 사실이 둘 이상이어야 대폭
    two = [F[0], {**F[1], "pct": -9.0}]
    assert look("big_down", fs=two) | {"at": 0} == {"level": "big_down", "confidence": "high", "agree": {"same": 2, "total": 2}, "reasons": ["집값이 8% 내렸어요"], "at": 0}
    up = look("up", fs=two)
    assert up["level"] == "flat" and up["confidence"] == "low"  # 사실과 정반대
    assert look("down", ("없음",))["confidence"] == "low" and look("down", ())["reasons"]
    assert look("down", fs=F[:1])["confidence"] == "low"  # 근거 하나
    assert look("moon") is None and outlook.check("x", F) is None and look("up", fs=[]) is None


def test_튀는_값과_적은_거래는_근거로_쓰지_않는다():
    m = [f"{2026 - (12 - x) // 12 if False else 2026 if x > 0 else 2025}{(x - 1) % 12 + 1:02d}" for x in range(10, -14, -1)]

    def trades(late, early, n):
        d = lambda ym, won: {"dealDate": f"{ym[:4]}-{ym[4:]}-05", "umdNm": "갑동", "landArea": 100, "amountWon": won, "houseType": "단독"}  # noqa: E731
        return {"ok": True, "data": [d(m[4], late)] * n + [d(m[15], early)] * n}
    base = {"months": {"extended": m}, "address": {"emdNm": "갑동", "sggNm": "을구"}, "landTrades": {"ok": False},
            "housePrice": {"ok": False}, "land": {"ok": False, "data": None}}
    got = outlook.facts(base | {"houseTrades": trades(110, 100, 20)})
    assert got[0]["pct"] == 10.0 and got[0]["text"].startswith("갑동 집값이 1년 전보다 10% 올랐어요")
    assert outlook.facts(base | {"houseTrades": trades(300, 100, 20)}) == []  # 착시
    assert outlook.facts(base | {"houseTrades": trades(110, 100, 3)}) == []  # 거래가 적음
    assert outlook.facts(base | {"houseTrades": trades(110, 100, 20) | {"failedMonths": ["202601"]}}) == []


def setup(monkeypatch):
    calls = []

    def gemini(notes, facts=None):
        calls.append((bool(notes), bool(facts)))
        return {"findings": [("leak", "물이 새요")] if notes else None,
                "outlook": outlook.check({"level": "down", "confidence": "mid", "reasons": ["f1"]}, facts) if facts else None}
    monkeypatch.setattr(settings, "gemini_api_key", "k")
    monkeypatch.setattr(condition, "_gemini", gemini)
    monkeypatch.setattr(outlook, "facts", lambda lk: F)
    return calls


def test_글과_전망은_따로_묻고_전망에는_글을_보내지_않는다(monkeypatch):
    calls = setup(monkeypatch)
    with TestClient(app) as c, TestClient(app) as other:
        lk = lookup(c)
        c.post("/api/analyses", json={"lookupId": lk["id"], "answers": ANSWERS | {"notes": "물이 새요"}})
        assert sorted(calls) == [(False, True), (True, False)]  # 비회원도 결과에서 전망을 본다(전망 요청에 글 없음)
        c.post("/api/auth/signup", json={"email": "o@example.com", "password": "password123"})
        c.post("/api/auth/login", json={"email": "o@example.com", "password": "password123"})
        calls.clear()
        aid = c.post("/api/analyses", json={"lookupId": lk["id"], "answers": ANSWERS | {"notes": "지붕에서 물이 새요"}}).json()["id"]
        assert sorted(calls) == [(False, True), (True, False)]
        wid = c.get("/api/assets").json()["assets"][0]["id"]
        d = c.get(f"/api/assets/{wid}").json()
        assert d["outlook"]["level"] == "down" and d["outlook"]["reasons"] == ["집값이 8% 내렸어요"]
        calls.clear()
        c.put(f"/api/analyses/{aid}", json={"answers": ANSWERS | {"notes": "벽에서 물이 새요"}})
        assert calls == [(True, False)] and c.get(f"/api/assets/{wid}").json()["outlook"]  # 답을 바꿔도 전망은 그대로
        calls.clear()
        c.post("/api/analyses", json={"lookupId": lk["id"], "answers": ANSWERS})
        assert calls == [(False, True)]
        calls.clear()
        r = c.post(f"/api/assets/{wid}/outlook")
        assert r.status_code == 400 and "일주일에 한 번" in r.json()["error"] and not calls
        clock.set_now(clock.now() + timedelta(days=7, minutes=1))
        assert c.post(f"/api/assets/{wid}/outlook").json()["level"] == "down" and calls == [(False, True)]
        assert c.post(f"/api/assets/{wid}/outlook").status_code == 400
        from app import analyses
        with dbm.connect() as db:
            u = db.execute("SELECT u.id, a.id AS aid FROM users u JOIN analyses a ON a.owner_user_id = u.id ORDER BY a.created_at DESC").fetchone()
        assert analyses.refresh_outlook(u["aid"], {"id": u["id"], "isAdmin": True})  # 관리자는 제한 없음
        clock.set_now(clock.now() + timedelta(days=8))
        assert other.post(f"/api/assets/{wid}/outlook").status_code == 401
        monkeypatch.setattr(condition, "_gemini", lambda n, f=None: None)
        assert c.post(f"/api/assets/{wid}/outlook").status_code == 400
        assert c.get(f"/api/assets/{wid}").json()["outlook"]  # 실패해도 예전 전망은 남는다


def test_전망에는_주소와_글을_보내지_않는다():
    u = condition._user(None, F)
    assert u.startswith("[사실]") and "[글]" not in u and "findings" not in condition._system_prompt(False, True)
