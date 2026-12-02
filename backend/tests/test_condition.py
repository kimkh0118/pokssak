"""집 상태 점수 → 예상 집값 보정."""

from fastapi.testclient import TestClient

from app import comps, condition
from app.main import app
from app.settings import settings

BASE = {"ownership": "single", "usage": "vacant", "direction": "recovery", "condition": "old", "access": "narrow"}


def test_객관식만으로_기본_점수():
    a = condition.assess(BASE, None)
    keys = {i["key"]: i for i in a["items"]}
    assert keys["maintenance"]["score"] == -1 and keys["access"]["score"] == -1
    assert a["pct"] == -6.0 and a["source"] == "choices"


def test_주관식_키워드가_점수를_바꾼다():
    a = condition.assess(BASE, "지붕이 슬레이트고 비 오면 물이 새요. 형제 공동명의예요.")
    keys = {i["key"]: i for i in a["items"]}
    assert a["source"] == "rules"                      # 테스트는 키 없음 → 키워드 규칙
    assert keys["roof"]["score"] == -2 and keys["structure"]["score"] == -1 and keys["rights"]["score"] == -1
    assert "슬레이트" in keys["roof"]["evidence"]
    assert a["pct"] == -6 - 6 - 5 - 2                  # 관리 -3, 진입 -3, 지붕 -6, 누수 -5, 권리 -2


def test_좋은_상태는_올라가고_보정에는_한도():
    good = condition.assess(BASE | {"condition": "usable", "access": "good"}, "작년에 전면 리모델링했고 남향이라 햇볕 잘 들어요")
    assert good["pct"] > 0 and good["pct"] <= condition.MAX_PCT
    bad = condition.assess(BASE | {"condition": "severe", "access": "none", "usage": "occupied", "ownership": "joint"},
                           "폐가 수준이고 기울어 있어요. 슬레이트 지붕, 소송 중이고 공장 옆이라 냄새나요")
    assert bad["pct"] == condition.MIN_PCT and bad["capped"]


def test_항목_점수_합이_총점이고_총점이_가격을_정한다():
    house = {"value": 100_000_000, "range": {"min": 60_000_000, "max": 130_000_000}}
    items = [{"key": "maintenance", "pct": -3.0}, {"key": "roof", "pct": -6.0}, {"key": "access", "pct": -3.0}]
    out = condition.apply(house, {"pct": -12.0, "items": items})
    pts = [i["points"] for i in out["condition"]["items"]]
    assert pts == [-6, -12, -6] and out["condition"]["score"] == 50 + sum(pts) == 26
    assert out["condition"]["finalPct"] == -12.0 and round(out["value"]) == 88_000_000
    assert out["baseRange"] == {"min": 75_000_000, "max": 112_000_000} and out["range"] is None
    best = condition.apply(house, {"pct": 12.0, "items": [{"key": "renovation", "pct": 12.0}]})
    assert best["condition"]["score"] == 100 and round(best["value"]) == 112_000_000
    assert condition.apply(house, {"pct": 0.0, "items": []})["condition"]["score"] == 50

def test_분석에_저장되고_답을_고치면_다시_계산():
    with TestClient(app) as c:
        found = c.get("/api/address", params={"mode": "sample", "q": "예시"}).json()["data"]
        lk = c.post("/api/lookup", json={"mode": "sample", "address": next(a for a in found if a["id"] == "sample-vacant")}).json()
        aid = c.post("/api/analyses", json={"lookupId": lk["id"], "answers": BASE | {"notes": "비 오면 물이 새요"}}).json()["id"]
        r = c.get(f"/api/analyses/{aid}").json()
        assess = r["answers"]["assessment"]
        assert any(i["key"] == "structure" for i in assess["items"])
        house = r["reference"]["house"]
        if house.get("baseValue"):
            assert house["value"] < house["baseValue"] and house["condition"]["pct"] == assess["pct"]
        c.put(f"/api/analyses/{aid}", json={"answers": BASE | {"condition": "usable", "notes": "올수리 했어요"}})
        again = c.get(f"/api/analyses/{aid}").json()["answers"]["assessment"]
        assert again["pct"] > assess["pct"]


TEXT = "옥상에서 물이 샙니다. 그리고 슬레이트 지붕이에요."
WANT = ["leak", "roof_slate"]


class _R:
    def __init__(self, codes=None, status=200, text=""):
        self.status_code, self.text, self.codes = status, text, codes

    def raise_for_status(self): pass

    def json(self):
        import json
        return {"candidates": [{"content": {"parts": [{"text": json.dumps({"findings": self.codes})}]}}]}


def _keys(monkeypatch, gemini, claude=None):
    import httpx
    import anthropic
    from types import SimpleNamespace as N
    from app import db
    from app.settings import settings
    db.connect().close()
    calls = {"gemini": 0, "claude": 0}
    monkeypatch.setattr(settings, "gemini_api_key", "g")
    monkeypatch.setattr(settings, "anthropic_api_key", "c" if claude is not None else None)

    def post(*a, **k):
        calls["gemini"] += 1
        return gemini

    class Client:
        def __init__(self, **k): self.messages = self
        def parse(self, **k):
            calls["claude"] += 1
            assert k["model"] == "claude-haiku-5-5" and k["system"] == condition._system_prompt(True, False)
            return N(stop_reason="end_turn", parsed_output=N(findings=claude, outlook=None))

    monkeypatch.setattr(httpx, "post", post)
    monkeypatch.setattr(anthropic, "Anthropic", Client)
    return calls


def test_제미나이와_하이쿠는_같은_사실이면_점수가_같다(monkeypatch):
    from app import ai_usage
    _keys(monkeypatch, _R(WANT + ["bogus"]))
    g = condition.assess(BASE, TEXT)
    monkeypatch.setattr(ai_usage, "cached", lambda k: None)
    calls = _keys(monkeypatch, _R(status=429, text="GenerateRequestsPerDayPerProject"), list(reversed(WANT)))
    h = condition.assess(BASE, TEXT)
    assert calls == {"gemini": 1, "claude": 1} and g == h and g["source"] == "ai"


def test_하루_한도를_넘으면_다음부터_바로_하이쿠_비회원도(monkeypatch):
    calls = _keys(monkeypatch, _R(status=429, text="PerDay"), WANT)
    condition.assess(BASE, TEXT + "1")
    condition.assess(BASE, TEXT + "2")
    assert calls == {"gemini": 1, "claude": 2}
    assert condition.assess(BASE, TEXT + "3")["source"] == "ai" and calls["claude"] == 3


def test_분당_초과는_하루를_막지_않는다(monkeypatch):
    from app import ai_usage
    calls = _keys(monkeypatch, _R(status=429, text="PerMinute"), WANT)
    condition.assess(BASE, TEXT + "1")
    condition.assess(BASE, TEXT + "2")
    assert calls["gemini"] == 1  # 1분 쉼
    monkeypatch.setattr(ai_usage, "_pause_until", 0.0)
    condition.assess(BASE, TEXT + "3")
    assert calls["gemini"] == 2


def test_같은_글은_다시_부르지_않고_새_글은_항상_AI로(monkeypatch):
    calls = _keys(monkeypatch, _R(WANT))
    for _ in range(3):
        condition.assess(BASE, TEXT)
    assert calls["gemini"] == 1
    assert condition.assess(BASE, "비 오면 물이 새요")["source"] == "ai"  # 짧거나 예시 같은 글도 거르지 않는다
    for i in range(5):
        condition.assess(BASE, TEXT + f"m{i}")
    assert calls["gemini"] == 7


def test_하이쿠_하루_최대를_넘으면_키워드로(monkeypatch):
    calls = _keys(monkeypatch, _R(status=429, text="PerDay"), WANT)
    monkeypatch.setattr(settings, "claude_daily_limit", 1)
    condition.assess(BASE, TEXT + "1")
    a = condition.assess(BASE, TEXT + "2")
    assert a["source"] == "rules" and a["aiMissed"] == "busy" and calls["claude"] == 1


def test_쓴_내용은_모두_평가하고_영향이_없으면_0점(monkeypatch):
    _keys(monkeypatch, _R(["env_bad|옆에 공사장", "other_good|마당이 넓어요", "neutral|안녕하세요", "other_good|정원이 예뻐요", "leak|지붕을 고쳤어요"]))
    a = condition.assess({}, "안녕하세요 옆에 공사장 마당이 넓어요 정원이 예뻐요 지붕을 고쳤어요")
    assert {i["key"]: i["score"] for i in a["items"]} == {"environment": -1, "other": 1, "renovation": 1}
    got = {h["quote"]: (h["used"], h["code"]) for h in a["heard"]}
    assert got["안녕하세요"] == (False, "neutral") and got["정원이 예뻐요"][0] is False and len(got) == 5
    _keys(monkeypatch, _R([]))
    assert condition.assess({}, "아무 말")["heard"][0]["code"] == "neutral"  # AI가 빈 답을 줘도 평가가 남는다


def test_부정_표현은_깎지_않는다():
    f = condition.findings_from_rules
    assert f("물이 안 새요. 세입자도 없어요. 소음이 없고 금이 가지 않았어요.") == {}
    assert list(f("세입자가 안 나가요")) == ["occupied_dispute", "occupied"]
    assert condition.scores_of(f("세입자가 안 나가요"))["occupancy"]["score"] == -2
    assert list(f("차가 못 들어가요")) == ["access_none"]


def test_답과_글이_겹치면_더_나쁜_쪽을_한_번만():
    k = lambda a: {i["key"]: (i["score"], i["from"]) for i in a["items"]}  # noqa: E731
    a = condition.assess(BASE | {"checks": {"leak": "none", "roof": "slate"}}, "비 오면 물이 새요. 차가 못 들어가요.")
    assert k(a)["structure"] == (-1, "text") and k(a)["roof"] == (-2, "check") and k(a)["access"] == (-2, "text")
    same = condition.assess(BASE, "골목이 좁아요")
    assert k(same)["access"] == (-1, "question") and "겹쳐서" in same["heard"][0]["why"]
    good = condition.assess(BASE | {"condition": "severe"}, "관리를 잘했어요")
    assert k(good)["maintenance"] == (-2, "question") and "달라서" in good["heard"][0]["why"]
    assert k(condition.assess(BASE | {"condition": "unknown"}, "관리를 잘했어요"))["maintenance"] == (2, "text")


def test_모든_사실은_항목_범위_안():
    for c, (factor, score, *_x) in condition.FINDINGS.items():
        assert condition._clamp(factor, score) == score and score != 0, c
    assert {c for c, _p in condition.RULES} == {c for c in condition.FINDINGS if not c.startswith("other_")}


def test_few_nearby_trades_lower_house_score():
    house = {"value": 100_000_000}
    score = lambda n: condition.apply(house, {"pct": 0.0, "items": []}, n)["condition"]["score"]  # noqa: E731
    assert [score(n) for n in (None, 6, 5, 3, 2, 0)] == [50, 50, 46, 46, 42, 36]
    assert condition.demand_item(0, 0)["pct"] == -3.5 and condition.demand_item(2, 10)["pct"] == -4.0
    ok = {"ok": True, "data": [{"dealDate": "2026-10-01", "umdNm": "우동", "amountWon": 1, "landArea": 90}]}
    assert comps.market_count(ok, {"umdNm": "우동"}, ["202610"]) == 1
    assert comps.market_count(ok | {"failedMonths": ["202609"]}, {"umdNm": "우동"}, ["202610"]) is None


def test_글에서_읽은_내용과_반영_여부를_남긴다():
    a = condition.assess(BASE | {"checks": {"leak": "none"}}, "비 오면 물이 새요. 지붕이 슬레이트예요.")
    by = {h["code"]: h for h in a["heard"]}
    assert by["roof_slate"]["used"] and by["leak"]["used"]
    roof = next(i for i in a["items"] if i["key"] == "roof")
    assert roof["from"] == "text" and any(i["key"] == "structure" for i in a["items"])
    assert condition.assess(BASE, None)["heard"] is None
    assert [h["code"] for h in condition.assess(BASE, "마당에 감나무가 있어요")["heard"]] == ["neutral"]


def test_고친_일은_깎지_않는다():
    assert list(condition.findings_from_rules("작년에 누수는 다 고쳤고 멀쩡해요")) == ["repair_partial"]
    assert "leak" in condition.findings_from_rules("천장에서 물이 떨어져요")


def test_AI가_느리면_잠시_부르지_않는다(monkeypatch):
    import httpx
    calls = []

    def slow(*a, **k):
        calls.append(k["timeout"])
        raise httpx.ReadTimeout("slow")
    monkeypatch.setattr(httpx, "post", slow)
    monkeypatch.setattr(settings, "gemini_api_key", "k")
    monkeypatch.setattr(condition, "_slow_until", 0.0)
    clock = iter([100.0, 100.0, 105.1, 105.1, 106.0])
    from types import SimpleNamespace
    monkeypatch.setattr(condition, "time", SimpleNamespace(monotonic=lambda: next(clock)))
    assert condition._gemini("창문이 깨졌어요") is None and condition._gemini("벽에 금이 갔어요") is None
    assert calls == [condition.AI_TIMEOUT]
    monkeypatch.undo()


def test_AI가_못_읽으면_다시_읽을_수_있다(monkeypatch):
    monkeypatch.setattr(settings, "gemini_api_key", "k")
    monkeypatch.setattr(condition, "_haiku", lambda n, f=None: None)
    monkeypatch.setattr(condition, "_gemini", lambda n, f=None: None)
    a = condition.assess({}, "옆에 공사장이 있어요")
    assert a["source"] == "rules" and a["aiMissed"] == "busy"
    assert [i["key"] for i in a["items"]] == ["environment"]  # 키워드로도 읽는다
    monkeypatch.setattr(condition, "_gemini", lambda n, f=None: {"findings": [("env_bad", None)], "outlook": None})
    a = condition.assess({}, "옆에 공사장이 있어요")
    assert a["source"] == "ai" and a["aiMissed"] is None


def test_글의_어느_부분이_점수가_됐는지_남긴다(monkeypatch):
    n = "옆에  공사장이 있고 지붕이 슬레이트예요"
    _keys(monkeypatch, _R(["env_bad|옆에 공사장", "roof_slate|지어낸 말", "없는코드|옆에"]))
    a = condition.assess({}, n)
    by = {i["key"]: i["quotes"] for i in a["items"]}
    assert by == {"environment": ["옆에 공사장"], "roof": []}  # 글에 없는 말은 근거로 쓰지 않는다
    assert condition.assess({}, n) == a  # 저장된 결과에서도 같은 근거
    from app import db as dbm
    with dbm.connect() as c:
        assert "공사장" not in c.execute("SELECT findings FROM ai_cache").fetchone()["findings"]  # 글은 저장하지 않는다
    monkeypatch.setattr(settings, "gemini_api_key", None)
    monkeypatch.setattr(settings, "anthropic_api_key", None)
    r = condition.assess({}, "집은 커요. 비 오면 물이 새요, 끝")
    assert r["items"][0]["quotes"] == ["비 오면 물이 새요"]


def test_제미나이가_느리면_하이쿠를_같이_불러_먼저_온_답을_쓴다(monkeypatch):
    import time
    monkeypatch.setattr(condition, "HEDGE", 0.05)

    def slow(*_):
        time.sleep(1)
        return {"findings": [("leak", None)]}
    monkeypatch.setattr(condition, "_gemini", slow)
    monkeypatch.setattr(condition, "_haiku", lambda *_: {"findings": [("worn", None)]})
    t = time.time()
    assert condition._read("x") == ({"findings": [("worn", None)]}, "claude") and time.time() - t < 0.8
    monkeypatch.setattr(condition, "_haiku", lambda *_: None)
    assert condition._read("x")[1] == "gemini"  # 하이쿠가 실패하면 제미나이를 마저 기다린다
    calls = []
    monkeypatch.setattr(condition, "HEDGE", 1)
    monkeypatch.setattr(condition, "_gemini", lambda *_: {"findings": []})
    monkeypatch.setattr(condition, "_haiku", lambda *_: calls.append(1))
    assert condition._read("x") == ({"findings": []}, "gemini") and not calls  # 빠르면 유료 AI는 부르지 않는다


def test_없는_문제와_계획과_공공자료_내용은_점수가_되지_않는다():
    f = lambda x, n: condition._located([x], n)[0][0]  # noqa: E731
    for raw in ("pest|쥐는 없어요", "leak|물이 안 새요", "repair_full|리모델링하려고요", "other_good2|재개발된다는 소문", "other_good|집이 커요",
                "other_good|방이 4개예요", "env_danger|귀신 나와요", "env_danger|침수된 적 없어요", "occupied|세입자 나갔어요"):
        assert f(raw, raw.split("|")[1]) == "neutral", raw
    for raw in ("ruined|사람이 살 수 없어요", "env_bad|가로등이 없어서 어두워요", "occupied_dispute|세입자가 안 나가요", "env_bad|조용하지 않아요",
                "env_bad|햇빛이 안 들어요", "utility_bad|수도가 안 나와요"):
        assert f(raw, raw.split("|")[1]) == raw.split("|")[0], raw
    assert f("roof_slate|슬레이트를 새로 갈았어요", "슬레이트를 새로 갈았어요") == "repair_partial"


def test_이웃_소음을_AI가_0점으로_넘겨도_감점한다(monkeypatch):
    from app import condition
    monkeypatch.setattr(condition, "_read", lambda n, f=None: ({"findings": [("neutral", "옆집이 시끄러워요")], "outlook": None}, "claude"))
    monkeypatch.setattr(condition.settings, "gemini_api_key", "x")
    a = condition.assess({}, "옆집이 시끄러워요")
    assert [(i["key"], i["score"]) for i in a["items"]] == [("environment", -1)]
    assert [h["code"] for h in a["heard"]] == ["env_bad"]
    # 소음이 없다는 말은 그대로 0점
    monkeypatch.setattr(condition, "_read", lambda n, f=None: ({"findings": [("neutral", "소음은 없어요")], "outlook": None}, "claude"))
    assert condition.assess({}, "소음은 없어요")["items"] == []


def test_지금은_조용하거나_걱정만_하면_감점하지_않는다(monkeypatch):
    from app import condition
    monkeypatch.setattr(condition.settings, "gemini_api_key", "x")
    for text, ai, want in (("예전엔 시끄러웠는데 지금은 조용해요", "env_bad", 1), ("공사가 끝나서 이제 조용해요", "neutral", 1),
                           ("시끄러울까 봐 걱정이에요", "neutral", None)):
        monkeypatch.setattr(condition, "_read", lambda n, f=None, c=ai, t=text: ({"findings": condition._located([f"{c}|{t}"], t), "outlook": None}, "claude"))
        got = [i["score"] for i in condition.assess({}, text)["items"] if i["key"] == "environment"]
        assert got == ([want] if want else []), (text, got)


def test_OpenAI_키가_있으면_그것만_쓰고_몰리거나_한도를_넘으면_키워드로(monkeypatch):
    from app import condition
    calls = []
    monkeypatch.setattr(condition.settings, "openai_api_key", "x")
    monkeypatch.setattr(condition, "_gemini", lambda *a: calls.append("gemini"))
    monkeypatch.setattr(condition, "_haiku", lambda *a: calls.append("claude"))
    monkeypatch.setattr(condition, "_openai", lambda n, f=None, w=0: calls.append("openai") or {"findings": [("utility_bad", "보일러가 완전히 고장", 3)], "outlook": None})
    a = condition.assess({}, "보일러가 완전히 고장 났어요")
    assert calls == ["openai"] and [(i["key"], i["score"]) for i in a["items"]] == [("maintenance", -3)]
    monkeypatch.setattr(condition, "_openai", lambda *a: None)
    b = condition.assess({}, "보일러가 조금 이상해요 ")
    assert b["source"] == "rules" and b["aiMissed"] == "busy"


def test_크기에_따라_점수가_다르다():
    from app import condition
    s = lambda c, n: condition.scores_of([c], {c: n})[condition.FINDINGS[c][0]]["score"]  # noqa: E731
    assert (s("utility_bad", 1), s("utility_bad", 2), s("utility_bad", 3)) == (-1, -2, -3)
    assert (s("repair_partial", 1), s("repair_full", 3)) == (1, 3)
    assert condition.size_of("utility_bad", "보일러가 가끔 안 돼요") == 1 and condition.size_of("structural", "벽이 크게 갈라졌어요") == 3


def test_전망은_글을_보지_않는다(monkeypatch):
    from app import condition
    seen = []
    monkeypatch.setattr(condition.settings, "openai_api_key", "x")
    monkeypatch.setattr(condition, "_openai", lambda n, f=None, w=0: seen.append((n, bool(f))) or (
        {"findings": [("worn", None, 2)], "outlook": None} if n else {"findings": None, "outlook": {"level": "flat"}}))
    a = condition.assess({}, "집이 낡았어요 집값이 오를 거예요", [{"id": "a", "text": "x", "pct": 1}])
    assert sorted(seen, key=str) == sorted([("집이 낡았어요 집값이 오를 거예요", False), (None, True)], key=str)
    assert a["outlook"] == {"level": "flat"}
