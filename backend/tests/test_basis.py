"""결론의 근거: 반복 의심 거래, 상태 미확인, 공동 소유, 사용량 차감."""

import threading

from fastapi.testclient import TestClient

from app import analyses, comps, condition, valuation
from app.main import app
from app.settings import settings
from tests.test_flow import ANSWERS, lookup


def trade(day, amount=1_190_000_000, **k):
    return {"kind": "house", "umdNm": "광안동", "houseType": "단독", "jibunMasked": "1**", "landArea": 226.1, "floorArea": 117.65,
            "dealDate": day, "amountWon": amount, "buildYear": 2007, "cancelled": False, "dealingGbn": "중개거래", "shareDeal": False, **k}


SUBJ = {"umdNm": "광안동", "landArea": 210, "buildYear": 2010, "jimok": "대"}
M = ["202604", "202603", "202602", "202601"]


def ref(*ts):
    return comps.reference_price("house", {"ok": True, "data": list(ts)}, SUBJ, M, M)


def test_날짜만_다른_같은_조건_거래는_합치지_않고_표시한다():
    r = ref(trade("2026-04-30"), trade("2026-01-30"))
    assert r["sampleSize"] == 2 and r["distinctSize"] == 1 and all(d["possibleRepeat"] for d in r["decisions"])
    assert r["value"] == 1_190_000_000 / 226.1 * 210  # 값은 그대로
    other = ref(trade("2026-04-30"), trade("2026-01-30", floorArea=118))
    assert other["distinctSize"] == 2 and not any(d.get("possibleRepeat") for d in other["decisions"])


def test_해제된_거래와_값이_같은_재신고는_살린다():
    r = ref(trade("2026-04-30", cancelled=True), trade("2026-04-30"))
    assert r["sampleSize"] == 1 and [d["reason"] for d in r["decisions"]] == ["해제된 거래", "기준 충족"]
    dup = ref(trade("2026-04-30"), trade("2026-04-30"))
    assert dup["sampleSize"] == 1 and dup["decisions"][1]["reason"].startswith("중복")


def test_수집_사용_제외_건수를_나눠_센다():
    r = ref(trade("2026-04-30"), trade("2026-04-01", landArea=50), trade("2026-03-01", buildYear=1970), trade("2026-02-01", cancelled=True),
            trade("2026-02-01", umdNm="먼동"))
    assert r["counts"]["collected"] == 5 and r["counts"]["nearby"] == 4 and r["counts"]["used"] == 1
    assert {x["why"]: x["n"] for x in r["counts"]["excluded"]} == {"크기가 달라요": 1, "지은 해가 달라요": 1, "취소된 거래예요": 1}


def test_방법이_하나면_임의의_범위를_만들지_않는다():
    one = valuation._combine([{"key": "a", "value": 100.0, "weight": 1}])
    two = valuation._combine([{"key": "a", "value": 100.0, "weight": 1}, {"key": "b", "value": 150.0, "weight": 1}])
    assert one["value"] == 100 and one["range"] is None
    assert two["value"] == 125 and two["range"] == {"min": 100, "max": 150}


def test_상태를_모르면_50점이_아니라_모름():
    k = lambda a: condition.state_known(a, condition.assess(a, a.get("notes")))  # noqa: E731
    assert not k({"condition": "unknown"}) and not k({"condition": "unknown", "access": "narrow", "ownership": "joint"})
    assert not k({"condition": "unknown", "checks": {"environment": "good"}}) and not k({"condition": "unknown", "notes": "옆에 공사장이 있어요"})
    assert k({"condition": "usable"}) and k({"condition": "unknown", "checks": {"leak": "none"}}) and k({"condition": "unknown", "notes": "비 오면 물이 새요"})


def result(c, **a):
    lk = lookup(c)
    return c.get("/api/analyses/" + c.post("/api/analyses", json={"lookupId": lk["id"], "answers": ANSWERS | a}).json()["id"]).json()


def test_모르는_상태와_모르는_명의가_결과에_표시되고_금액은_같다():
    with TestClient(app) as c:
        base = result(c)
        unknown = result(c, condition="unknown")
        assert "state_unknown" in unknown["basis"]["notes"] and unknown["basis"]["weak"]
        assert "state_unknown" not in base["basis"]["notes"] and base["reference"]["house"]["condition"]["stateKnown"]
        joint = result(c, ownership="other")
        assert "whole_property" in joint["basis"]["notes"] and "whole_property" not in base["basis"]["notes"]
        # 부동산 전체의 비교는 명의와 무관하게 같은 산식(권리 점수 보정만 다름)
        assert joint["result"]["calc"]["withoutSupport"]["base"]["L"] == base["result"]["calc"]["withoutSupport"]["base"]["L"]
        assert joint["result"]["status"] == "hold" and joint["result"]["executionRecommendation"] is None


def test_사용량은_미리_알려주고_실패하면_세지_않으며_동시에_눌러도_넘지_않는다(monkeypatch):
    monkeypatch.setattr(settings, "require_member", True)
    monkeypatch.setattr(settings, "member_daily_results", 2)
    with TestClient(app) as c:
        from app import auth
        c.cookies.set(auth.SESSION_COOKIE, auth.google_login("m@example.com", "m"))
        c.post("/api/consents", json={"age14": True, "terms": True, "privacy": True, "notify": False})
        assert c.get("/api/quota").json() == {"blocked": None}
        lk = lookup(c)
        assert c.post("/api/analyses", json={"lookupId": "없음", "answers": ANSWERS}).status_code == 404
        boom = analyses.create
        monkeypatch.setattr(analyses, "create", lambda *a, **k: (_ for _ in ()).throw(analyses.NotEligible("x")))
        assert c.post("/api/analyses", json={"lookupId": lk["id"], "answers": ANSWERS}).status_code == 400
        monkeypatch.setattr(analyses, "create", boom)
        codes = []
        ts = [threading.Thread(target=lambda: codes.append(c.post("/api/analyses", json={"lookupId": lk["id"], "answers": ANSWERS}).status_code)) for _ in range(5)]
        [t.start() for t in ts], [t.join() for t in ts]
        assert sorted(codes) == [200, 200, 429, 429, 429]
        assert c.get("/api/quota").json() == {"blocked": "member"}
        assert c.post("/api/lookup", json={"mode": "sample", "address": {}}).status_code == 429  # 비싼 조회 전에 막는다


def test_비회원_한도도_미리_알려준다(monkeypatch):
    monkeypatch.setattr(settings, "require_member", True)
    with TestClient(app) as c:
        assert c.get("/api/quota").json() == {"blocked": None}
        result(c)
        assert c.get("/api/quota").json() == {"blocked": "guest"}


def test_명의를_모르면_감점하지_않고_공동이면_감점한다():
    keys = lambda o: [i["key"] for i in condition.assess({"ownership": o}, None)["items"]]  # noqa: E731
    assert keys("other") == [] and keys("single") == [] and keys("joint") == ["rights"]


def test_같은_요청을_다시_보내면_한_번만_만든다():
    rid = "11111111-2222-4333-8444-555555555555"
    with TestClient(app) as c, TestClient(app) as other:
        body = {"lookupId": lookup(c)["id"], "answers": ANSWERS, "requestId": rid}
        assert c.post("/api/analyses", json=body).json()["id"] == rid
        assert c.post("/api/analyses", json=body).json()["id"] == rid
        theirs = other.post("/api/analyses", json=body | {"lookupId": lookup(other)["id"]}).json()["id"]
        assert theirs != rid  # 남의 번호로는 남의 결과를 열 수 없다


def test_AI가_둘_다_멈춰도_정해진_시간_안에_끝난다(monkeypatch):
    import time
    from app import condition
    monkeypatch.setattr(condition, "AI_TOTAL", 0.4)
    monkeypatch.setattr(condition, "HEDGE", 0.1)
    monkeypatch.setattr(condition, "_gemini", lambda *a: time.sleep(1.5))
    monkeypatch.setattr(condition, "_haiku", lambda *a: time.sleep(1.5))
    t = time.time()
    assert condition._read("x") == (None, "none") and time.time() - t < 1
    monkeypatch.setattr(condition, "_gemini", lambda *a: None)
    t = time.time()
    assert condition._read("x") == (None, "none") and time.time() - t < 1


def test_막힌_답은_AI와_계산_없이_이유만_주고_고치면_정상으로_된다(monkeypatch):
    from app import condition, explain
    calls = []
    real, real_look, real_explain = condition.findings_of, condition.outlook_of, explain.ai_explain
    monkeypatch.setattr(condition, "findings_of", lambda *x: calls.append("notes") or real(*x))
    monkeypatch.setattr(condition, "outlook_of", lambda *x: calls.append("outlook") or real_look(*x))
    monkeypatch.setattr(explain, "ai_explain", lambda *x: calls.append("explain") or real_explain(*x))
    with TestClient(app) as c:
        for bad in ({"ownership": "joint"}, {"corporate": True}, {"ownerMismatch": True}, {"usage": "occupied"}):
            calls.clear()
            r = result(c, notes="벽에 금이 갔어요", **bad)
            assert calls == [] and r["result"]["calc"] is None and r["demolitionEstimate"] is None
            assert r["reference"]["house"]["value"] is None and r["reference"]["land"]["value"] is None
            assert r["eligibility"]["holdReasons"] and r["answers"]["notes"] == "벽에 금이 갔어요"
            fixed = c.put(f"/api/analyses/{r['id']}", json={"answers": ANSWERS | {"notes": "벽에 금이 갔어요"}}).json()
            assert "notes" in calls and fixed["result"]["calc"] and fixed["demolitionEstimate"] and fixed["reference"]["house"]["value"]
            calls.clear()
            again = c.put(f"/api/analyses/{r['id']}", json={"answers": ANSWERS | bad}).json()
            assert calls == [] and again["result"]["calc"] is None
