"""내 자산 상세와 진행표: 본인만 쓴다."""

from fastapi.testclient import TestClient

from app import db as dbm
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


def test_하루_한도는_관리자만_없다(monkeypatch):
    from app import analyses
    monkeypatch.setattr(settings, "member_daily_results", 0)
    assert analyses.limit_reached({"id": "a", "isAdmin": False}, None) == "member"
    assert analyses.limit_reached({"id": "b", "isAdmin": True}, None) is None


def test_건축물대장에_없으면_그_이유를_알려준다():
    from app import eligibility, property as prop
    from app.adapters.common import fail, ok
    a = {"admCd": "2638010200", "bdKdcd": "0"}
    land = ok({"lndpclAr": 208.0}, "토지")
    ans = {"ownership": "single", "usage": "vacant"}
    none = prop.public_checks(a, fail("no_result", "대장", "해당 지번의 건축물대장 표제부가 없습니다."), land)
    assert eligibility.evaluate(ans, none, {})["holdReasons"] == ["건축물대장에 등록된 건물이 없음"]
    down = prop.public_checks(a, fail("network", "대장", "응답 시간이 초과되었습니다."), land)
    assert eligibility.evaluate(ans, down, {})["holdReasons"] == ["건축물대장을 불러오지 못함"]
    joint = eligibility.evaluate(ans | {"ownership": "joint"}, none, {})["holdReasons"]
    assert len(joint) == 2  # 답 때문에 막힌 이유도 함께
