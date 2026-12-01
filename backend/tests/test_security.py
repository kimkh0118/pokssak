"""이메일 가입 차단·계정 가로채기 방지·요청 제한·주소 조작 방지."""

import asyncio

import pytest
from fastapi.testclient import TestClient

from app import auth, db as dbm, property as prop, ratelimit
from app.adapters.common import fail, ok
from app.main import app
from app.settings import settings

CRED = {"email": "admin@example.com", "password": "password123"}


def test_이메일_가입은_꺼져_있고_예전_로그인_기록도_막힌다(monkeypatch):
    with TestClient(app) as c:
        c.post("/api/auth/signup", json=CRED)
        c.post("/api/auth/login", json=CRED)
        assert c.get("/api/auth/me").json()["user"]["isAdmin"] is False  # 이메일 확인 없이는 관리자가 아니다
        monkeypatch.setattr(settings, "email_login", False)
        assert c.get("/api/auth/me").json()["user"] is None
        assert c.post("/api/auth/login", json=CRED).status_code == 404
        assert c.post("/api/auth/signup", json=CRED | {"email": "x@example.com"}).status_code == 404


def test_남이_먼저_만든_계정에_구글로_들어오면_비밀번호와_기록이_끊긴다(monkeypatch):
    auth.signup("victim@example.com", "attacker-pass")
    stolen = auth.login("victim@example.com", "attacker-pass")
    monkeypatch.setattr(settings, "email_login", False)
    mine = auth.google_login("victim@example.com", "sub")
    assert auth.current_user(mine) and auth.current_user(stolen) is None
    monkeypatch.setattr(settings, "email_login", True)
    assert auth.current_user(stolen) is None
    with pytest.raises(auth.AuthError):
        auth.login("victim@example.com", "attacker-pass")
    again = auth.google_login("victim@example.com", "sub")
    assert auth.current_user(mine) and auth.current_user(again)  # 구글 로그인끼리는 서로 끊지 않는다


def test_요청이_많으면_막고_관리자는_막지_않는다(monkeypatch):
    monkeypatch.setattr(settings, "rate_limit", True)
    monkeypatch.setattr(ratelimit, "_hits", {})
    with TestClient(app) as c:
        codes = [c.post("/api/lookup", json={}).status_code for _ in range(9)]
        assert codes[:8] == [400] * 8 and codes[8] == 429
        assert c.post("/api/lookup", json={}, headers={"x-forwarded-for": "9.9.9.9"}).status_code == 400  # 다른 사람은 그대로
        assert c.get("/api/status").status_code == 200
        c.cookies.set(auth.SESSION_COOKIE, auth.google_login("admin@example.com", "s"))
        assert all(c.post("/api/lookup", json={}).status_code == 400 for _ in range(20))
    rule = ratelimit.rule_for("POST", "/api/analyses/x/refresh")
    got = [ratelimit.allow(rule, f"ip:{i}", True) for i in range(101)]  # 주소를 바꿔 가며 불러도 전체 합계로 막는다
    assert got[:100] == [True] * 100 and got[100] is False


def test_화면이_보낸_주소를_그대로_믿지_않는다(monkeypatch):
    real = {"id": "P1-1", "roadAddr": "부산광역시 영도구 수정길 62 (신선동3가)", "pnu": "P1"}
    calls = []

    async def search(q):
        calls.append(q)
        return ok([real], "juso")
    monkeypatch.setattr(prop, "_found", prop.OrderedDict())
    monkeypatch.setattr(prop.juso, "search", search)
    got = asyncio.run(prop.trusted("live", {**real, "pnu": "FAKE", "admCd": "26", "emdNm": "<b>"}))
    assert got == real and calls == ["부산광역시 영도구 수정길 62"]
    asyncio.run(prop.trusted("live", real))
    assert len(calls) == 1  # 한 번 확인한 주소는 다시 묻지 않는다
    for bad in ({**real, "id": "none"}, {"id": 1, "roadAddr": "x"}, {}):
        with pytest.raises(ValueError):
            asyncio.run(prop.trusted("live", bad))

    async def down(q):
        return fail("network", "juso", "x")
    monkeypatch.setattr(prop.juso, "search", down)
    with pytest.raises(ValueError, match="잠시 뒤"):
        asyncio.run(prop.trusted("live", {**real, "id": "P9-9"}))


def test_API_문서는_공개하지_않는다():
    with TestClient(app) as c:
        assert [c.get(p).status_code for p in ("/docs", "/redoc", "/openapi.json")] == [404] * 3
