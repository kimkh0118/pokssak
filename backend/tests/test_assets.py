"""내 자산 상세·공유 링크: 본인만 쓰고, 공유에는 요약만 담긴다."""

from datetime import timedelta

from fastapi.testclient import TestClient

from app import clock, db as dbm
from app.main import app
from app.settings import settings
from tests.test_flow import ANSWERS, lookup


def login(c, email="own@example.com"):
    c.post("/api/auth/signup", json={"email": email, "password": "password123"})
    c.post("/api/auth/login", json={"email": email, "password": "password123"})


def make(c):
    lk = lookup(c)
    aid = c.post("/api/analyses", json={"lookupId": lk["id"], "answers": ANSWERS | {"notes": "비밀 메모"}}).json()["id"]
    return aid, c.get("/api/assets").json()["assets"][0]["id"]


def test_내_자산_상세는_주인만():
    with TestClient(app) as c, TestClient(app) as other:
        login(c)
        aid, wid = make(c)
        d = c.get(f"/api/assets/{wid}").json()
        assert d["base"] and d["analysisId"] == aid
        login(other, "o@example.com")
        assert other.get(f"/api/assets/{wid}").status_code == 404
        c.delete(f"/api/assets/{wid}")
        assert c.get(f"/api/assets/{wid}").status_code == 404


def test_진행표는_주인만_바꾸고_탈퇴하면_지워진다():
    from app import auth
    with TestClient(app) as c, TestClient(app) as other:
        login(c)
        aid, wid = make(c)
        url = f"/api/assets/{wid}/progress"
        assert c.get("/api/assets").json()["assets"][0]["progress"] == {"nickname": None, "plan": None, "done": []}
        assert c.put(url, json={"step": "quote", "on": True}).status_code == 400  # 방법을 먼저 고른다
        assert c.put(url, json={"plan": "land"}).json()["plan"] == "land"
        c.put(url, json={"step": "quote", "on": True})
        assert c.put(url, json={"step": "quote", "on": True}).json()["done"] == ["quote"]
        for bad in ({"plan": "x"}, {"plan": ["land"]}, {"step": "tidy", "on": True}, {"step": "quote", "on": 1}, {"nickname": "가" * 21}, {"nickname": 3}):
            assert c.put(url, json=bad).status_code == 400, bad
        assert c.put(url, json={"nickname": " 할머니 집 "}).json() == {"nickname": "할머니 집", "plan": "land", "done": ["quote"]}
        assert c.get(f"/api/assets/{wid}").json()["progress"]["done"] == ["quote"]
        assert c.put(url, json={"step": "quote", "on": False}).json()["done"] == []
        login(other, "o@example.com")
        assert other.put(url, json={"plan": "house"}).status_code == 404
        with dbm.connect() as db:
            uid = db.execute("SELECT id FROM users WHERE email = 'own@example.com'").fetchone()["id"]
        auth.delete_account(uid)
        with dbm.connect() as db:
            assert db.execute("SELECT COUNT(*) AS n FROM asset_progress").fetchone()["n"] == 0


def test_공유는_로그인해야_만들고_요약만_담는다():
    with TestClient(app) as c, TestClient(app) as other:
        login(c)
        aid, wid = make(c)
        assert other.post(f"/api/analyses/{aid}/share", json={}).status_code == 401
        s = c.post(f"/api/analyses/{aid}/share", json={}).json()
        r = other.get(f"/api/shared/{s['token']}")
        assert r.status_code == 200 and r.json()["showAddress"] is False
        full = c.get(f"/api/analyses/{aid}").json()["address"]
        assert full["roadAddr"] not in r.text and full["jibunAddr"] not in r.text
        assert "비밀" not in r.text and "own@example.com" not in r.text and aid not in r.text
        s2 = c.post(f"/api/analyses/{aid}/share", json={"showAddress": True}).json()
        assert other.get(f"/api/shared/{s2['token']}").json()["place"] == full["roadAddr"]
        login(other, "o@example.com")
        assert other.post(f"/api/analyses/{aid}/share", json={}).status_code == 403
        assert other.delete(f"/api/shares/{s['token']}").status_code == 404
        assert c.delete(f"/api/shares/{s['token']}").status_code == 200
        assert other.get(f"/api/shared/{s['token']}").status_code == 404
        assert len(c.get(f"/api/analyses/{aid}/share").json()["shares"]) == 1
        clock.set_now(clock.now() + timedelta(days=31))
        assert other.get(f"/api/shared/{s2['token']}").status_code == 404


def test_내_자산에서_빼거나_탈퇴하면_공유가_닫힌다():
    from app import auth
    with TestClient(app) as c:
        login(c)
        aid, wid = make(c)
        t1 = c.post(f"/api/analyses/{aid}/share", json={}).json()["token"]
        c.delete(f"/api/assets/{wid}")
        assert c.get(f"/api/shared/{t1}").status_code == 404
        t2 = c.post(f"/api/analyses/{aid}/share", json={}).json()["token"]
        with dbm.connect() as db:
            uid = db.execute("SELECT id FROM users").fetchone()["id"]
        auth.delete_account(uid)
        assert c.get(f"/api/shared/{t2}").status_code == 404


def test_앞_도로_자료로_차량_진입을_채운다():
    from app import analyses, condition
    land = lambda v: {"land": {"ok": True, "data": {"roadSideCodeNm": v}}}
    got = [analyses.road_access(land(v)) for v in ("중로한면", "소로각지", "세로한면(가)", "세로한면(불)", "맹지", "", None)]
    assert got == ["good", "good", "narrow", "none", "none", None, None]
    assert analyses.road_access({"land": {"ok": False, "data": None}}) is None
    assert "access" in condition.from_choices({"access": "narrow"})
    assert "access" not in condition.from_choices({"access": "narrow", "accessFrom": "road"})  # 도로 보정과 겹치지 않게


def test_게스트_결과를_로그인_뒤_저장하면_내_것():
    with TestClient(app) as c, TestClient(app) as other:
        lk = lookup(c)
        aid = c.post("/api/analyses", json={"lookupId": lk["id"], "answers": ANSWERS}).json()["id"]
        login(other, "o@example.com")
        assert other.post(f"/api/analyses/{aid}/save").status_code == 403
        login(c)
        assert c.post(f"/api/analyses/{aid}/save").status_code == 200
        assert len(c.get("/api/assets").json()["assets"]) == 1


def test_잠금에서도_공유_링크는_열린다(monkeypatch):
    monkeypatch.setattr(settings, "require_member", True)
    with TestClient(app) as c:
        assert c.get("/api/shared/none").status_code == 404
        assert c.post("/api/analyses/x/share", json={}).status_code == 401
        assert c.get("/api/assets/x").status_code == 401


def test_하루_한도는_관리자만_없다(monkeypatch):
    from app import analyses
    monkeypatch.setattr(settings, "member_daily_results", 0)
    assert analyses.limit_reached({"id": "a", "isAdmin": False}, None) == "member"
    assert analyses.limit_reached({"id": "b", "isAdmin": True}, None) is None
