"""로그인 + 필수 동의를 마친 회원만 자료 조회·분석을 쓸 수 있다."""

import pytest
from fastapi.testclient import TestClient

from app import consents
from app.main import app
from app.settings import settings

ALL = {"age14": True, "terms": True, "privacy": True, "notify": False}


@pytest.fixture(autouse=True)
def locked(monkeypatch):
    monkeypatch.setattr(settings, "require_member", True)


def member(c, email="a@example.com"):
    c.post("/api/auth/signup", json={"email": email, "password": "password1"})
    c.post("/api/auth/login", json={"email": email, "password": "password1"})


def test_비회원은_조회는_되고_내자산_문의는_못함():
    with TestClient(app) as c:
        assert c.get("/api/address", params={"mode": "sample", "q": "예시"}).status_code != 401
        assert c.post("/api/lookup", json={}).status_code != 401
        for path in ("/api/assets", "/api/inquiries", "/api/notifications"):
            r = c.get(path)
            assert r.status_code == 401 and r.json()["code"] == "login_required", path
        assert c.post("/api/inquiries", json={}).status_code == 401
        assert c.post("/api/lookups/x/watch", json={}).status_code == 401
        assert c.post("/api/analyses/x/save", json={}).status_code == 401
        assert c.get("/api/status").status_code == 200
        assert c.get("/api/auth/me").json() == {"user": None}
        assert c.get("/api/push/key").status_code == 200


def test_로그인해도_필수_동의_전에는_막힘():
    with TestClient(app) as c:
        member(c)
        assert c.get("/api/auth/me").json()["user"]["consented"] is False
        r = c.get("/api/address", params={"mode": "sample", "q": "예시"})
        assert r.status_code == 403 and r.json()["code"] == "consent_required"


def test_필수_하나라도_빠지면_저장_안됨():
    with TestClient(app) as c:
        member(c)
        r = c.post("/api/consents", json=ALL | {"privacy": False})
        assert r.status_code == 400 and "개인정보" in r.json()["error"]
        assert c.get("/api/consents").json()["complete"] is False


def test_동의_후에는_조회되고_선택항목은_기록만():
    with TestClient(app) as c:
        member(c)
        st = c.post("/api/consents", json=ALL).json()
        assert st["complete"] and st["agreed"]["notify"] is False
        assert c.get("/api/auth/me").json()["user"]["consented"] is True
        assert c.get("/api/address", params={"mode": "sample", "q": "예시"}).status_code == 200


def test_약관이_바뀌면_다시_동의해야함(monkeypatch):
    with TestClient(app) as c:
        member(c)
        c.post("/api/consents", json=ALL)
        monkeypatch.setattr(consents, "VERSION", "2027-01-01")
        assert c.get("/api/address", params={"mode": "sample", "q": "예시"}).status_code == 403
        c.post("/api/consents", json=ALL)
        assert c.get("/api/address", params={"mode": "sample", "q": "예시"}).status_code == 200


def test_동의는_로그인해야_저장():
    with TestClient(app) as c:
        assert c.post("/api/consents", json=ALL).status_code == 401


def test_탈퇴하면_기록이_모두_지워지고_다시_막힘():
    from app import db as dbm
    with TestClient(app) as c:
        member(c)
        c.post("/api/consents", json=ALL)
        uid = c.get("/api/auth/me").json()["user"]["id"]
        assert c.post("/api/auth/delete").json() == {"ok": True}
        assert c.get("/api/auth/me").json() == {"user": None}
        with dbm.connect() as db:
            for t, col in (("users", "id"), ("user_consents", "user_id"), ("sessions", "user_id")):
                assert db.execute(f"SELECT COUNT(*) FROM {t} WHERE {col} = ?", (uid,)).fetchone()[0] == 0
        assert c.get("/api/assets").status_code == 401


def test_비회원_1번_회원_하루_10번(monkeypatch):
    from datetime import datetime, timedelta
    from app import clock
    from app.settings import settings
    from .test_flow import ANSWERS
    monkeypatch.setattr(settings, "require_member", True)
    with TestClient(app) as c:
        a = next(x for x in c.get("/api/address", params={"mode": "sample", "q": "예시"}).json()["data"] if x["id"] == "sample-vacant")
        look = lambda: c.post("/api/lookup", json={"mode": "sample", "address": a})
        lk = look().json()
        body = {"lookupId": lk["id"], "answers": ANSWERS}
        new = lambda: c.post("/api/analyses", json=body)
        first = new().json()["id"]
        r = new()
        assert r.status_code == 401 and r.json()["code"] == "guest_limit" and look().status_code == 401
        assert c.get(f"/api/analyses/{first}").status_code == 200  # 본 결과는 다시 열 수 있음
        member(c)
        c.post("/api/consents", json=ALL)
        assert [new().status_code for _ in range(10)] == [200] * 10
        assert new().status_code == 429 and look().json()["code"] == "daily_limit"
        clock.set_now(clock.now() + timedelta(days=1))
        assert new().status_code == 200
