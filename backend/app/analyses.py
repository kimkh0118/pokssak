"""분석: 공공자료 + 네 질문 + 상담·견적 입력 → 참고가격·계산·추천·지원사업 매칭·철거 플랜.
분석은 입력(답변·근거)만 저장하고 결과는 같은 규칙 버전으로 다시 계산한다.
접근 권한: 로그인 사용자는 본인 분석만, 비회원은 같은 브라우저 세션 토큰으로만 열 수 있다."""

from __future__ import annotations

import threading
import uuid

from . import ai_usage, outlook, condition, demolition, trend, valuation, comps, db as dbm, eligibility, engine, explain, plan
from .auth import token_hash
from .clock import now, now_iso, today_kst
from .property import get_lookup, is_main
from .settings import settings


class AccessError(Exception):
    pass


class OutlookWait(Exception):
    """전망은 일주일에 한 번"""


class NotFound(Exception):
    pass


class NotEligible(Exception):
    """부산 단독·다가구주택이 아니면 분석·내 자산 저장을 하지 않는다."""


BLOCKING = {"busan": "부산광역시에 있는 집만 분석할 수 있어요.",
            "type": "단독·다가구주택만 분석하고 내 자산으로 저장할 수 있어요. 아파트·연립·다세대·상가 등은 대상이 아니에요."}


def ensure_target(lk: dict):
    for c in lk.get("checks") or []:
        if c.get("key") in BLOCKING and c.get("status") == "fail":
            raise NotEligible(BLOCKING[c["key"]])


UNUSABLE = "금액을 계산할 수 없는 집이라 내 자산에 저장할 수 없어요."


def unusable(lk: dict | None, scope: dict | None) -> bool:
    """폭싹이 금액을 낼 수 없는 집: 대상이 아님, 건축물대장에 없음, 건물·필지 범위를 나눌 수 없음.
    답을 고치면 풀리는 경우(거주 중·법인 등)와 기관 서버 장애는 해당하지 않는다."""
    if not lk:
        return False
    checks = {c.get("key"): c for c in lk.get("checks") or []}
    if any(checks.get(k, {}).get("status") == "fail" for k in BLOCKING):
        return True
    b = lk.get("buildings") or {}
    if not b.get("ok"):
        return (b.get("error") or {}).get("kind") == "no_result"
    sc = scope or {}
    return checks.get("scope", {}).get("status", "pass") != "pass" and not (sc.get("buildingKey") and sc.get("costsSeparable"))


_usable: dict[str, bool] = {}


def listed(analysis_id: str | None) -> bool:
    """내 자산에 보일 집인지(같은 자료·범위는 다시 계산하지 않음)"""
    with dbm.connect() as c:
        row = c.execute("SELECT lookup_id, answers FROM analyses WHERE id = ?", (analysis_id,)).fetchone()
    if not row:
        return False
    scope = dbm.loads(row["answers"]).get("scope") or {}
    key = f"{row['lookup_id']}|{dbm.dumps(scope)}"
    if key not in _usable:
        if len(_usable) > 2000:
            _usable.clear()
        _usable[key] = not unusable(get_lookup(row["lookup_id"]), scope)
    return _usable[key]


def _scope_key(pnu: str, building_key: str | None) -> str:
    return f"{pnu}:{building_key or 'all'}"


def data_issue(lk: dict) -> str | None:
    """실거래 자료 상태: failed(못 받음) · partial(일부 달 빠짐) · stale(저장해 둔 자료 사용) · None(정상)"""
    if lk.get("mode") == "sample":
        return None
    ts = (lk["houseTrades"], lk["landTrades"])
    if any(not t.get("ok") for t in ts):
        return "failed"
    if any(t.get("failedMonths") for t in ts):
        return "partial"
    return "stale" if any(t.get("staleMonths") for t in ts) else None


def refresh(analysis_id: str, user, guest) -> dict:
    """공공자료를 다시 받아 이 결과를 새로 계산한다. 새 자료가 더 나쁘면 바꾸지 않는다."""
    import asyncio

    from . import property as prop
    row = _row(analysis_id, user, guest)
    old = get_lookup(row["lookup_id"])
    new = asyncio.run(prop.lookup(old["mode"], old["address"]))
    rank = {None: 0, "stale": 1, "partial": 2, "failed": 3}
    if rank[data_issue(new)] <= rank[data_issue(old)] and new["buildings"]["ok"] and new["land"]["ok"]:
        with dbm.connect() as c:
            c.execute("UPDATE analyses SET lookup_id = ?, updated_at = ? WHERE id = ?", (new["id"], now_iso(), analysis_id))
        if data_issue(old):  # 빠진 자료가 채워져 달라진 값은 시세 변동이 아니다
            from . import pricewatch
            pricewatch.rebase(analysis_id)
    return get(analysis_id, user, guest)


def limit_reached(user: dict | None, guest: str | None) -> str | None:
    """새 결과를 더 볼 수 없으면 이유('guest'·'member'). 이미 본 결과를 다시 여는 것은 세지 않는다."""
    if user and user.get("isAdmin"):  # 관리자는 한도 없음
        return None
    if user:
        return "member" if ai_usage.used("result:" + ai_usage.digest(user["id"]), today_kst().isoformat()) >= settings.member_daily_results else None
    if not guest:
        return None
    with dbm.connect() as c:
        n = c.execute("SELECT COUNT(*) AS n FROM analyses WHERE guest_token_hash = ?", (token_hash(guest),)).fetchone()["n"]
    return "guest" if n >= settings.guest_results else None


def count_result(user: dict | None) -> None:
    if user:
        ai_usage.add("result:" + ai_usage.digest(user["id"]), today_kst().isoformat())


def _facts(lk: dict) -> list[dict]:
    try:
        return outlook.facts(lk)
    except (KeyError, TypeError, ValueError):  # 예전 자료 모양이 달라도 저장을 막지 않는다
        return []


def refresh_outlook(analysis_id: str, user: dict) -> dict | None:
    """전망 다시 보기"""
    row = _row(analysis_id, user, None)
    if eligibility.answer_blocked(dbm.loads(row["answers"])):
        raise OutlookWait("질문 답을 먼저 고쳐 주세요.")
    old = dbm.loads(row["answers"]).get("outlook")
    if old and not user.get("isAdmin") and outlook.next_at(old) > now():
        raise OutlookWait(f"전망은 일주일에 한 번 볼 수 있어요. {outlook.next_at(old):%-m월 %-d일}부터 다시 볼 수 있어요.")
    look = condition.outlook_of(_facts(get_lookup(row["lookup_id"])))
    if look:
        with dbm.connect() as c:
            c.execute("UPDATE analyses SET answers = ? WHERE id = ?", (dbm.dumps({**dbm.loads(row["answers"]), "outlook": look}), analysis_id))
    return look


def made(request_id: str | None, user: dict | None, guest: str | None) -> tuple[dict | None, str | None]:
    """(같은 요청으로 이미 만든 내 결과, 새로 만들 때 쓸 번호). 다른 사람의 번호면 쓰지 않는다."""
    if not request_id:
        return None, None
    with dbm.connect() as c:
        if not c.execute("SELECT 1 FROM analyses WHERE id = ?", (request_id,)).fetchone():
            return None, request_id
    try:
        _row(request_id, user, guest)
    except AccessError:
        return None, None
    return {"id": request_id, "saved": None}, None


def create(lookup_id: str, answers: dict, scope: dict, user: dict | None, guest_token: str | None, later=None, aid: str | None = None) -> dict:
    lk = get_lookup(lookup_id)
    if not lk:
        raise NotFound("조회 기록을 찾을 수 없습니다. 주소부터 다시 진행해 주세요.")
    ensure_target(lk)
    # 집 상태 점수(객관식 + 주관식)를 한 번 계산해 답과 함께 저장 → 이후 계산·매일 가격 확인은 이 값을 그대로 쓴다
    # 글 채점과 같은 AI 호출에서 1년 전망도 받는다(글이 없으면 전망만)
    # 비교를 막는 답이면 AI 에 보내지 않는다(답을 고치면 그때 보낸다)
    stop = eligibility.answer_blocked(answers)
    a = condition.assess(answers, None if stop else answers.get("notes"), None if stop else _facts(lk))
    look = a.pop("outlook", None)
    answers = {**answers, "assessment": a} | ({"outlook": look} if look else {})
    a = lk["address"]
    key = _scope_key(lk["pnu"], scope.get("buildingKey"))
    aid, now = aid or str(uuid.uuid4()), now_iso()
    with dbm.connect() as c:
        row = c.execute("SELECT id FROM assets WHERE scope_key = ?", (key,)).fetchone()
        asset_id = row["id"] if row else str(uuid.uuid4())
        if not row:
            c.execute("INSERT INTO assets VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                      (asset_id, key, lk["pnu"], scope.get("buildingKey"), a.get("roadAddr"), a.get("jibunAddr"), a.get("sggNm"), now))
        c.execute("INSERT INTO analyses VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                  (aid, asset_id, lookup_id, user["id"] if user else None, None if user else token_hash(guest_token or ""),
                   dbm.dumps({**answers, "scope": scope}), engine.RULE_VERSION, now, now))
    saved = save_asset(user, aid, later) if user and not unusable(lk, scope) else None
    return {"id": aid, "saved": saved}


# 질문에 답하기 전(정보 확인 단계)에 내 자산으로 저장할 때 쓰는 임시 답변.
# 모르는 값은 'unknown', 소유 형태는 가장 흔한 단독 소유로 두고 draft 표시 → 결과 화면에서 답하라고 안내한다.
DRAFT_ANSWERS = {"ownership": "single", "corporate": False, "ownerMismatch": False, "usage": "unknown",
                 "direction": "undecided", "condition": "unknown", "access": "unknown", "vacancyMonths": None, "draft": True}


def road_access(lk: dict) -> str | None:
    """앞 도로 자료 → 차량 진입(화면 Flow.tsx 의 roadAccess 와 같은 규칙). 자료가 없으면 None."""
    name = (lk["land"]["data"].get("roadSideCodeNm") or "") if lk["land"]["ok"] else ""
    if name.startswith(("광대", "중로", "소로")):
        return "good"
    if name.startswith("세로"):
        return "none" if "불" in name else "narrow"
    return "none" if "맹지" in name else None


def watch_from_lookup(lookup_id: str, scope: dict, user: dict, later=None) -> dict:
    """정보 확인 단계에서 바로 내 자산으로 저장(질문은 나중에)."""
    lk = get_lookup(lookup_id)
    if lk and unusable(lk, scope):
        raise NotEligible(UNUSABLE)
    acc = road_access(lk) if lk else None
    answers = DRAFT_ANSWERS | ({"access": acc, "accessFrom": "road"} if acc else {})
    out = create(lookup_id, answers, scope, user, None, later)
    return {"analysisId": out["id"], "saved": out["saved"]}


def claim(user: dict, analysis_id: str, guest: str | None) -> None:
    """게스트로 본 결과를 로그인한 뒤 저장하면 내 것으로 옮긴다(같은 브라우저에서 만든 결과만)."""
    if guest:
        with dbm.connect() as c:
            c.execute("UPDATE analyses SET owner_user_id = ?, guest_token_hash = NULL WHERE id = ? AND owner_user_id IS NULL AND guest_token_hash = ?",
                      (user["id"], analysis_id, token_hash(guest)))


def _run(later, fn, *args) -> None:
    """기준 가격 계산처럼 화면에 바로 필요 없는 일은 응답을 보낸 뒤에 한다(later = BackgroundTasks.add_task)."""
    later(fn, *args) if later else fn(*args)


def _baseline(watch_id: str, analysis_id: str, moved: bool) -> None:
    from . import pricewatch  # 예상 가격 기준값(이후 변동 알림의 비교 대상)
    try:
        if moved:  # 같은 집을 다시 조회해 답이 달라졌을 수 있다
            pricewatch.rebase(analysis_id)
        pricewatch.baseline(watch_id, analysis_id)
        pricewatch.area_baseline(watch_id, analysis_id)
    except Exception:  # noqa: BLE001 — 기준값 실패가 저장을 막지 않게
        pass


def save_asset(user: dict, analysis_id: str, later=None) -> dict:
    """로그인 사용자의 조회 완료 시 내 자산으로 자동 저장(같은 범위는 중복 저장하지 않음)."""
    if not listed(analysis_id):
        with dbm.connect() as c:
            if c.execute("SELECT 1 FROM analyses WHERE id = ? AND owner_user_id = ?", (analysis_id, user["id"])).fetchone():
                raise NotEligible(UNUSABLE)
    with dbm.connect() as c:
        an = c.execute("SELECT asset_id FROM analyses WHERE id = ? AND owner_user_id = ?", (analysis_id, user["id"])).fetchone()
        if not an:
            raise AccessError("이 분석에 접근할 수 없습니다.")
        row = c.execute("SELECT id, deleted_at, analysis_id FROM watched_assets WHERE user_id = ? AND asset_id = ?", (user["id"], an["asset_id"])).fetchone()
        if row:
            c.execute("UPDATE watched_assets SET analysis_id = ?, deleted_at = NULL WHERE id = ?", (analysis_id, row["id"]))
            out = {"id": row["id"], "created": False}
            moved = row["analysis_id"] != analysis_id
        else:
            wid = str(uuid.uuid4())
            c.execute("INSERT INTO watched_assets VALUES (?, ?, ?, ?, ?, NULL)", (wid, user["id"], an["asset_id"], analysis_id, now_iso()))
            out = {"id": wid, "created": True}
            moved = False
    _run(later, _baseline, out["id"], analysis_id, moved)
    return out


def _row(analysis_id: str, user: dict | None, guest_token: str | None):
    with dbm.connect() as c:
        row = c.execute("SELECT * FROM analyses WHERE id = ?", (analysis_id,)).fetchone()
    if not row:
        raise NotFound("분석을 찾을 수 없습니다.")
    if row["owner_user_id"]:
        if not user or (user["id"] != row["owner_user_id"] and not user.get("isAdmin")):
            raise AccessError("이 분석에 접근할 수 없습니다.")
    elif row["guest_token_hash"] != token_hash(guest_token or ""):
        raise AccessError("이 분석은 처음 조회한 브라우저에서만 열 수 있습니다. 저장하려면 로그인하세요.")
    return row


def inputs_of(analysis_id: str) -> dict:
    with dbm.connect() as c:
        rows = c.execute("SELECT field, payload FROM evidence_inputs WHERE analysis_id = ?", (analysis_id,)).fetchall()
    return {r["field"]: dbm.loads(r["payload"]) for r in rows}


def update(analysis_id: str, user, guest, inputs: dict | None, answers: dict | None, later=None) -> dict:
    row = _row(analysis_id, user, guest)
    with dbm.connect() as c:
        for field, payload in (inputs or {}).items():
            if payload is None:
                c.execute("DELETE FROM evidence_inputs WHERE analysis_id = ? AND field = ?", (analysis_id, field))
            else:
                c.execute("INSERT INTO evidence_inputs VALUES (?, ?, ?, ?) ON CONFLICT(analysis_id, field) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at",
                          (analysis_id, field, dbm.dumps(payload), now_iso()))
        if answers:
            old = dbm.loads(row["answers"])
            merged = {**old, **answers}
            merged.pop("draft", None)  # 질문에 답했으면 임시 답변 표시를 지운다
            stop = eligibility.answer_blocked(merged)
            a = condition.assess(merged, None if stop else merged.get("notes"), None if stop or merged.get("outlook") else _facts(get_lookup(row["lookup_id"])))
            look = a.pop("outlook", None)
            merged["assessment"] = a
            if look:
                merged["outlook"] = look
            c.execute("UPDATE analyses SET answers = ?, updated_at = ? WHERE id = ?", (dbm.dumps(merged), now_iso(), analysis_id))
        else:
            c.execute("UPDATE analyses SET updated_at = ? WHERE id = ?", (now_iso(), analysis_id))
    if answers:
        from . import pricewatch
        _run(later, pricewatch.rebase, analysis_id)
    return get(analysis_id, user, guest)


def basis(answers: dict, reference: dict, result: dict, issue: str | None) -> dict:
    """결론을 얼마나 믿을 수 있는지: 점수를 만들지 않고, 실제로 확인되는 약점만 코드로 남긴다."""
    h, l = reference["house"], reference["land"]
    notes = []
    distinct = h.get("distinctSize", h.get("sampleSize") or 0)
    if distinct < comps.MIN_SAMPLES:
        notes.append("house_few")
    if any(d.get("possibleRepeat") for d in h.get("decisions") or [] if d["included"]):
        notes.append("house_repeat")
    if l.get("distinctSize", l.get("sampleSize") or 0) < comps.MIN_SAMPLES:
        notes.append("land_few")
    if any((x.get("valuation") or {}).get("agreement") == "check" for x in (h, l)):
        notes.append("methods_apart")
    if issue:
        notes.append("data_issue")
    if (h.get("condition") or {}).get("stateKnown") is False:
        notes.append("state_unknown")
    calc = result.get("calc")
    if calc and calc["demolitionKnown"] and calc["withoutSupport"]["consistentWinner"] in (None, "mixed", "tie"):
        notes.append("sensitive")  # 가격·철거비가 ±10% 달라지면 우열이 바뀌는지 계산해 본 결과
    weak = any(n in notes for n in ("house_few", "land_few", "methods_apart", "data_issue", "state_unknown", "sensitive"))
    if answers.get("ownership") not in (None, "single"):
        notes.append("whole_property")  # 전체 부동산 기준. 지분별 금액은 계산하지 않는다
    return {"weak": weak, "notes": notes, "houseUsed": h.get("sampleSize") or 0, "landUsed": l.get("sampleSize") or 0}


_locks: dict[str, threading.Lock] = {}
_locks_guard = threading.Lock()


def slot(user: dict | None, guest: str | None) -> threading.Lock:
    """한 사람의 '한도 확인 → 저장 → 차감'을 한 번에 하나씩(연달아 눌러 한도를 넘지 않게)."""
    key = f"u:{user['id']}" if user else f"g:{guest}" if guest else "new"
    with _locks_guard:
        if len(_locks) > 2000:
            for k in [k for k, v in _locks.items() if not v.locked()]:
                del _locks[k]
        return _locks.setdefault(key, threading.Lock()) if key != "new" else threading.Lock()


def compute(row) -> dict:
    lk = get_lookup(row["lookup_id"])
    answers = dbm.loads(row["answers"])
    scope = answers.get("scope") or {}
    inputs = inputs_of(row["id"])
    main = lk["mainBuildings"]
    building = next((x for x in main if x.get("mgmBldrgstPk") == scope.get("buildingKey")), main[0] if len(main) == 1 else None)
    land = lk["land"]["data"] if lk["land"]["ok"] else {}
    land_area = land.get("lndpclAr") or (building or {}).get("platArea")
    build_year = int(building["useAprDay"][:4]) if building and building.get("useAprDay") else None
    subject = {"umdNm": lk["address"].get("emdNm"), "landArea": land_area, "buildYear": build_year, "jimok": land.get("lndcgrCodeNm") or "대"}
    reference = {
        "house": comps.reference_price("house", lk["houseTrades"], subject, lk["months"]["base"], lk["months"]["extended"]),
        "land": comps.reference_price("land", lk["landTrades"], subject, lk["months"]["base"], lk["months"]["extended"]),
    }
    # 중개사 방식 추정(거래 비교 + 원가법 + 공시가격 비율). 값이 나오면 비교 기준값으로 쓴다(상담 가격 입력 시 그 값이 우선)
    val = valuation.estimate(subject, land, building, reference["house"], lk["landTrades"], lk.get("housePrice"), lk["months"], today_kst())
    for k in ("house", "land"):
        est = val[k]
        reference[k]["valuation"] = est
        if est["value"]:
            reference[k].update(value=est["value"], range=est["range"], estimated=True)
    # 집 상태 보정: 그대로 팔 때(집값)에만. 땅값은 건물 상태와 무관
    reference["house"] = condition.apply(reference["house"], answers.get("assessment") or condition.assess(answers, None),
                                          comps.market_count(lk["houseTrades"], subject, lk["months"]["extended"]),
                                          comps.market_count(lk["landTrades"], subject, lk["months"]["extended"]))
    if reference["house"].get("condition"):
        reference["house"]["condition"]["stateKnown"] = condition.state_known(answers, reference["house"]["condition"])
    elig = eligibility.evaluate(answers, lk["checks"], scope)
    stop = eligibility.answer_blocked(answers)
    if stop:  # 막힌 답이면 금액을 만들지 않는다
        for k in ("house", "land"):
            reference[k].update(value=None, range=None)
            reference[k].pop("valuation", None)
    # 철거비를 따로 입력하지 않았으면 예상 철거비(개략 범위)로 비교한다(가정값 — 확정 추천 근거는 아님)
    demo = None if stop else demolition.estimate(building, answers, today_kst().year)
    calc_inputs = inputs
    if demo and not (inputs.get("D") or {}).get("quote"):
        calc_inputs = inputs | {"D": {"quote": {"kind": "assumption", "min": demo["min"], "max": demo["max"],
                                                "source": "예상 철거비(개략)", "checkedOn": today_kst().isoformat()}}}
    result = engine.evaluate(calc_inputs, {"eligibility": elig, "reference": reference,
                                      "floorArea": (building or {}).get("totArea"), "access": answers.get("access")})
    if stop:
        result["calc"] = None  # 예전에 넣은 상담 가격이 있어도 비교하지 않는다
    out = {
        "id": row["id"], "mode": lk["mode"], "ruleVersion": row["rule_version"], "createdAt": row["created_at"], "updatedAt": row["updated_at"],
        "address": lk["address"], "pnu": lk["pnu"], "checks": lk["checks"],
        "public": {k: lk[k] for k in ("buildings", "land", "landUse")} | {"mainBuildings": main, "building": building},
        "dataIssue": data_issue(lk),
        "tradeStatus": {k: {kk: lk[k].get(kk) for kk in ("ok", "failedMonths", "meta", "error")} for k in ("houseTrades", "landTrades")},
        "answers": answers, "inputs": inputs, "eligibility": elig, "reference": reference, "result": result,
        "explanation": (explain.rule_based if stop else explain.ai_explain)(result, answers.get("direction")),
        "demolitionEstimate": demo, "savable": not unusable(lk, scope), "basis": basis(answers, reference, result, data_issue(lk)),
        "trend": {"official": trend.official(land, lk.get("housePrice"), land_area),
                  "trades": trend.trades(lk["houseTrades"], lk["landTrades"], subject, lk["months"]["extended"])},
        "holding": engine.holding_guide(inputs), "remodel": engine.remodel_option(inputs),
    }
    out["plan"] = plan.build(out)
    return out


def get(analysis_id: str, user: dict | None, guest: str | None) -> dict:
    return compute(_row(analysis_id, user, guest))


