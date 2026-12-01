"""내 자산 상세·금액 조정·공유 링크: 본인만 쓰고, 공유에는 요약만 담긴다."""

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


def test_금액_조정은_내_자산_주인만():
    with TestClient(app) as c, TestClient(app) as other:
        login(c)
        aid, wid = make(c)
        d = c.get(f"/api/assets/{wid}").json()
        assert d["base"] and d["adjust"] is None and d["history"]
        vals = {"house": 100_000_000, "land": 200_000_000, "demolition": 30_000_000}
        r = c.put(f"/api/assets/{wid}/adjust", json=vals).json()
        assert r["adjusted"]["N_L"] == 200_000_000 - 30_000_000 - 1_800_000 - d["base"]["C_L"] + d["base"]["G"]
        assert r["adjusted"]["M_H"] == 500_000 and r["base"] == d["base"]  # 공공자료 계산은 그대로
        for bad in ({}, vals | {"house": 0}, vals | {"land": "1"}, vals | {"demolition": -1}, vals | {"house": True}):
            assert c.put(f"/api/assets/{wid}/adjust", json=bad).status_code == 400
        login(other, "o@example.com")
        assert other.get(f"/api/assets/{wid}").status_code == 404
        assert other.put(f"/api/assets/{wid}/adjust", json=vals).status_code == 404
        assert c.delete(f"/api/assets/{wid}/adjust").json()["adjust"] is None
        c.delete(f"/api/assets/{wid}")
        assert c.put(f"/api/assets/{wid}/adjust", json=vals).status_code == 404  # 내 자산에서 빼면 못 쓴다


def test_공유는_로그인해야_만들고_요약만_담는다():
    with TestClient(app) as c, TestClient(app) as other:
        login(c)
        aid, wid = make(c)
        assert other.post(f"/api/analyses/{aid}/share", json={}).status_code == 401
        assert c.post(f"/api/analyses/{aid}/share", json={"useAdjusted": True}).status_code == 400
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


def test_조정한_금액_공유와_탈퇴_뒤_정리():
    with TestClient(app) as c:
        login(c)
        aid, wid = make(c)
        c.put(f"/api/assets/{wid}/adjust", json={"house": 1e8, "land": 3e8, "demolition": 1e7})
        s = c.post(f"/api/analyses/{aid}/share", json={"useAdjusted": True}).json()
        p = c.get(f"/api/shared/{s['token']}").json()
        assert p["adjusted"] and p["H"] == 1e8
        c.post("/api/auth/logout")
        assert c.get(f"/api/shared/{s['token']}").status_code == 200
        c.post("/api/auth/login", json={"email": "own@example.com", "password": "password123"})
        assert c.delete(f"/api/assets/{wid}").status_code == 200
        assert c.get(f"/api/shared/{s['token']}").status_code == 404
        from app import auth
        with dbm.connect() as db:
            uid = db.execute("SELECT id FROM users").fetchone()["id"]
        auth.delete_account(uid)
        with dbm.connect() as db:
            assert db.execute("SELECT COUNT(*) AS n FROM asset_adjustments").fetchone()["n"] == 0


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
