"""FastAPI 앱. 화면은 /api/* 만 호출한다. 사용자별 자료 접근은 서버에서 권한을 검사한다."""

from __future__ import annotations

if __name__ == "__main__":  # 직접 실행하면 아래 상대 import가 실패하므로 안내만 하고 끝낸다
    raise SystemExit("app/main.py 는 직접 실행하지 않습니다. 대신:  backend/.venv/bin/python backend/run.py")

import logging
import secrets
import time
from contextlib import asynccontextmanager

from fastapi import BackgroundTasks, FastAPI, HTTPException, Query, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, RedirectResponse
from pydantic import ValidationError

from . import analyses, assets, ratelimit, auth, consents, db as dbm, inquiries, google_oauth, keepalive, pricewatch, property as prop, push
from .clock import now_iso
from .schemas import (
    Answers, CreateAnalysis, Credentials, Evidence, LookupRequest, Scope, UpdateAnalysis,
)
from .settings import settings

logging.basicConfig(level=logging.INFO)
logging.getLogger("httpx").setLevel(logging.WARNING)  # 요청 주소(인증키 포함)를 로그에 남기지 않음
logging.getLogger("httpcore").setLevel(logging.WARNING)


@asynccontextmanager
async def lifespan(_: FastAPI):
    dbm.connect().close()  # 마이그레이션
    keepalive.start()  # Render 무료 서버가 잠들지 않게 10분마다 자기 주소 열기
    pricewatch.start_scheduler()  # 내 자산 예상 가격 확인(09시·21시)
    yield


app = FastAPI(title="부산 빈집 처리 비교 API", version="2.0", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


# 로그인·필수 동의 없이 열 수 있는 API
OPEN_API = ("/api/status", "/api/auth/", "/api/consents", "/api/push/key", "/api/shared/")
# 비회원도 조회·분석은 가능. 아래(내 자산·문의·알림·관리자)는 회원 전용
MEMBER_API = ("/api/assets", "/api/shares/", "/api/lookups/", "/api/inquiries", "/api/notifications", "/api/push/", "/api/admin/")


def _member_path(path: str) -> bool:
    return path.startswith(MEMBER_API) or (path.startswith("/api/analyses/") and path.endswith(("/save", "/share")))


@app.middleware("http")
async def member_only(request: Request, call_next):
    path = request.url.path
    if settings.rate_limit and (rule := ratelimit.rule_for(request.method, path)):
        u = user_of(request)
        ip = (request.headers.get("x-forwarded-for") or (request.client.host if request.client else "")).split(",")[0].strip()[:64]
        if not (u and u["isAdmin"]) and not ratelimit.allow(rule, f"u:{u['id']}" if u else f"ip:{ip}", not u):
            return JSONResponse({"error": "요청이 너무 많아요. 잠시 뒤 다시 시도해 주세요.", "code": "too_many"}, 429)
    if settings.require_member and path.startswith("/api/") and not path.startswith(OPEN_API):
        u = user_of(request)
        if not u:
            if _member_path(path):
                return JSONResponse({"error": "로그인이 필요해요.", "code": "login_required"}, 401)
        elif not consents.complete(u["id"]):
            return JSONResponse({"error": "필수 항목 동의가 필요해요.", "code": "consent_required"}, 403)
    return await call_next(request)


@app.exception_handler(HTTPException)
async def http_error(_: Request, e: HTTPException):
    return JSONResponse({"error": e.detail}, status_code=e.status_code)


@app.exception_handler(RequestValidationError)
async def validation_error(_: Request, e: RequestValidationError):
    first = e.errors()[0] if e.errors() else {}
    where = ".".join(str(x) for x in first.get("loc", [])[1:])
    return JSONResponse({"error": f"입력값을 확인해 주세요({where}): {str(first.get('msg', '')).removeprefix('Value error, ')}"}, 400)


# ---------------------------------------------------------------- 사용자 식별
def user_of(request: Request) -> dict | None:
    return auth.current_user(request.cookies.get(auth.SESSION_COOKIE))


def guest_of(request: Request) -> str | None:
    return request.cookies.get(auth.GUEST_COOKIE)


def require_user(request: Request) -> dict:
    u = user_of(request)
    if not u:
        raise HTTPException(401, "로그인이 필요합니다.")
    return u


def require_admin(request: Request) -> dict:
    u = require_user(request)
    if not u.get("isAdmin"):
        raise HTTPException(403, "관리자만 볼 수 있어요.")
    return u


def _cookie(resp: Response, name: str, value: str, days: int):
    resp.set_cookie(name, value, max_age=days * 86400, httponly=True, samesite="lax",
                    secure=settings.frontend_origin.startswith("https"))


# ---------------------------------------------------------------- 기본
@app.get("/", include_in_schema=False)
def root():
    return RedirectResponse(settings.frontend_origin)


@app.get("/api/status")
def status():
    return {"juso": bool(settings.juso_key), "dataGoKr": bool(settings.data_go_kr_key), "vworld": bool(settings.vworld_key),
            "llm": bool(settings.gemini_api_key or settings.anthropic_api_key), "gemini": bool(settings.gemini_api_key), "claude": bool(settings.anthropic_api_key)}


# ---------------------------------------------------------------- 회원
def _email_login_only():
    if not settings.email_login:
        raise HTTPException(404, "구글 로그인을 이용해 주세요.")


@app.post("/api/auth/signup")
def signup(body: Credentials):
    _email_login_only()
    try:
        return auth.signup(body.email, body.password)
    except auth.AuthError as e:
        raise HTTPException(400, str(e))


@app.post("/api/auth/login")
def login(body: Credentials, response: Response):
    _email_login_only()
    try:
        token = auth.login(body.email, body.password)
    except auth.AuthError as e:
        raise HTTPException(401, str(e))
    _cookie(response, auth.SESSION_COOKIE, token, auth.SESSION_DAYS)
    return {"ok": True}


@app.post("/api/auth/logout")
def logout(request: Request, response: Response):
    auth.logout(request.cookies.get(auth.SESSION_COOKIE))
    response.delete_cookie(auth.SESSION_COOKIE)
    return {"ok": True}


@app.post("/api/auth/delete")
def delete_account(request: Request, response: Response):
    auth.delete_account(require_user(request)["id"])
    response.delete_cookie(auth.SESSION_COOKIE)
    return {"ok": True}


@app.get("/api/auth/google/start")
def google_start(next: str | None = None):
    if not google_oauth.configured():
        return RedirectResponse(f"{settings.frontend_origin}/login?error=google_not_configured", status_code=302)
    url, state = google_oauth.start(next)
    resp = RedirectResponse(url, status_code=302)
    resp.set_cookie(google_oauth.STATE_COOKIE, state, max_age=600, httponly=True, samesite="lax",
                    secure=settings.frontend_origin.startswith("https"))
    return resp


@app.get("/api/auth/google/callback")
def google_callback(request: Request, code: str | None = None, state: str | None = None, error: str | None = None):
    fail = f"{settings.frontend_origin}/login?error="
    if error or not code:
        return RedirectResponse(fail + "google_cancelled", status_code=302)
    try:
        email, sub, next_path = google_oauth.finish(code, state or "", request.cookies.get(google_oauth.STATE_COOKIE))
    except google_oauth.GoogleError:
        return RedirectResponse(fail + "google_failed", status_code=302)
    resp = RedirectResponse(f"{settings.frontend_origin}{next_path}", status_code=302)
    _cookie(resp, auth.SESSION_COOKIE, auth.google_login(email, sub), auth.SESSION_DAYS)
    resp.delete_cookie(google_oauth.STATE_COOKIE)
    return resp


@app.get("/api/auth/config")
def auth_config():
    return {"google": google_oauth.configured()}


@app.get("/api/auth/me")
def me(request: Request):
    u = user_of(request)
    return {"user": u and u | {"consented": consents.complete(u["id"])}}


# ---------------------------------------------------------------- 동의
@app.get("/api/consents")
def consent_status(request: Request):
    return consents.status(require_user(request)["id"])


@app.post("/api/consents")
def consent_save(body: dict, request: Request):
    u = require_user(request)
    try:
        return consents.save(u["id"], {k: bool(v) for k, v in body.items() if isinstance(v, bool)})
    except consents.ConsentError as e:
        raise HTTPException(400, str(e))


# ---------------------------------------------------------------- 주소·공공자료
@app.get("/api/address")
async def address(mode: str = Query(pattern="^(live|sample)$"), q: str = Query(min_length=2, max_length=80)):
    if mode == "sample" and not settings.sample_mode:
        raise HTTPException(404, "예시 모드는 제공하지 않아요.")
    r = await prop.search(mode, q.strip())
    return JSONResponse(r, status_code=200 if r["ok"] else 502)


_refreshed: dict[str, float] = {}


def _limit_response(request: Request) -> JSONResponse | None:
    """무료 횟수를 다 썼으면 안내(비회원 1번 → 로그인, 회원 하루 10번 → 내일)"""
    if not settings.require_member:
        return None
    why = analyses.limit_reached(user_of(request), guest_of(request))
    if why == "guest":
        return JSONResponse({"error": "무료 1번을 다 썼어요. 로그인하면 하루 10번까지 볼 수 있어요.", "code": "guest_limit"}, 401)
    if why == "member":
        return JSONResponse({"error": "오늘 볼 수 있는 10번을 다 썼어요. 내일 다시 이용해 주세요.", "code": "daily_limit"}, 429)
    return None


@app.post("/api/lookup")
async def lookup(body: LookupRequest, request: Request):
    if (limited := _limit_response(request)) is not None:
        return limited
    if body.mode == "sample" and not settings.sample_mode:
        raise HTTPException(404, "예시 모드는 제공하지 않아요.")
    try:
        return await prop.lookup(body.mode, await prop.trusted(body.mode, body.address))
    except ValueError as e:
        raise HTTPException(400, str(e))


# ---------------------------------------------------------------- 분석
def _wrap(fn):
    try:
        return fn()
    except analyses.NotFound as e:
        raise HTTPException(404, str(e))
    except analyses.AccessError as e:
        raise HTTPException(403, str(e))
    except analyses.NotEligible as e:
        raise HTTPException(400, str(e))


@app.post("/api/analyses/{analysis_id}/refresh")
def refresh_analysis(analysis_id: str, request: Request):
    """실거래를 못 받았던 결과 다시 불러오기. 같은 결과는 1분에 한 번만"""
    last = _refreshed.get(analysis_id, 0)
    if time.monotonic() - last < 60:
        raise HTTPException(429, "방금 다시 불러왔어요. 1분 뒤에 눌러 주세요.")
    _wrap(lambda: analyses.get(analysis_id, user_of(request), guest_of(request)))
    _refreshed[analysis_id] = time.monotonic()
    return _wrap(lambda: analyses.refresh(analysis_id, user_of(request), guest_of(request)))


@app.post("/api/analyses")
def create_analysis(body: CreateAnalysis, request: Request, response: Response, bg: BackgroundTasks):
    if (limited := _limit_response(request)) is not None:
        return limited
    user, guest = user_of(request), guest_of(request)
    if not user and not guest:
        guest = secrets.token_urlsafe(24)
        _cookie(response, auth.GUEST_COOKIE, guest, 365)
    out = _wrap(lambda: analyses.create(body.lookupId, body.answers.model_dump(), body.scope.model_dump(), user, guest, bg.add_task))
    analyses.count_result(user)
    return {**out, "loggedIn": bool(user)}


@app.get("/api/analyses/{analysis_id}")
def get_analysis(analysis_id: str, request: Request):
    return _wrap(lambda: analyses.get(analysis_id, user_of(request), guest_of(request)))


_OFFICE_CACHE: dict[str, tuple[float, dict]] = {}


@app.get("/api/analyses/{analysis_id}/brokers")
async def nearby_brokers(analysis_id: str, request: Request):
    """매물을 내놓을 동네 공인중개사무소(국토부 등록 정보). 로그인 + 이 집을 내 자산에 등록한 경우만."""
    import time
    from .adapters import vworld
    u = require_user(request)
    with dbm.connect() as c:
        row = c.execute("SELECT a.lookup_id FROM analyses a JOIN watched_assets w ON w.asset_id = a.asset_id "
                        "WHERE a.id = ? AND w.user_id = ? AND w.deleted_at IS NULL", (analysis_id, u["id"])).fetchone()
    if not row:
        raise HTTPException(403, "내 자산에 등록한 집에서만 공인중개사를 연결할 수 있어요.")
    lk = prop.get_lookup(row["lookup_id"])
    sgg, dong = lk["pnu"][:5], lk["address"].get("emdNm") or ""
    hit = _OFFICE_CACHE.get(sgg)
    if not hit or time.time() - hit[0] > 86400:  # 하루 캐시
        hit = (time.time(), await vworld.offices(sgg))
        _OFFICE_CACHE[sgg] = hit
    res = hit[1]
    if not res["ok"]:
        raise HTTPException(502, res["error"]["message"])
    same = [o for o in res["data"] if dong and f" {dong} " in f" {o['jibunAddr'] or ''} "]
    others = [o for o in res["data"] if o not in same]
    same, others, local_note = await _enrich_offices(same[:20], others[:30], lk)
    return {"dong": dong, "sgg": lk["address"].get("sggNm"), "sameDong": same[:12], "nearby": others[:8],
            "total": len(res["data"]), "source": res["meta"]["source"], "asOf": res["meta"].get("fetchedAt"),
            "sortedBy": "distance" if any(o.get("distanceM") is not None for o in same + others) else "registry",
            "localNote": local_note}


_LOCAL_CACHE: dict[str, tuple[float, dict | None]] = {}


async def _enrich_offices(same: list[dict], others: list[dict], lk: dict) -> tuple[list[dict], list[dict], str | None]:
    """카카오 로컬로 전화번호·위치를 붙이고 집에서 가까운 순으로 정렬. 키가 없거나 꺼져 있으면 그대로 돌려준다."""
    import asyncio
    import time
    import httpx
    from .adapters import kakao_local as kl
    if not kl.configured():
        return same, others, "카카오 로컬 API 키가 없어 전화번호·거리를 표시하지 못했어요."
    sgg = lk["address"].get("sggNm") or ""
    try:
        async with httpx.AsyncClient() as client:
            home = await kl.geocode(client, lk["address"].get("roadAddr") or lk["address"].get("jibunAddr"))

            async def one(o):
                key = o["regNo"] + o["name"]
                hit = _LOCAL_CACHE.get(key)
                if not hit or time.time() - hit[0] > 7 * 86400:  # 1주 캐시
                    hit = (time.time(), await kl.find_office(client, o["name"], sgg, o.get("roadAddr"), o.get("jibunAddr")))
                    _LOCAL_CACHE[key] = hit
                info = hit[1] or {}
                d = kl.distance_m(home, (info["x"], info["y"])) if home and info.get("x") else None
                return o | {"phone": info.get("phone"), "placeUrl": info.get("placeUrl"), "distanceM": round(d) if d is not None else None}
            sem = asyncio.Semaphore(6)

            async def guarded(o):
                async with sem:
                    return await one(o)
            same = list(await asyncio.gather(*(guarded(o) for o in same)))
            others = list(await asyncio.gather(*(guarded(o) for o in others)))
    except kl.KakaoLocalError as e:
        return same, others, str(e)
    except httpx.HTTPError:
        return same, others, "카카오 로컬 API에 연결하지 못했어요."
    key = lambda o: (o.get("distanceM") is None, o.get("distanceM") or 0)  # 거리를 모르는 곳은 뒤로
    return sorted(same, key=key), sorted(others, key=key), None


EVIDENCE_FIELDS = ("H", "L", "M_H", "M_L", "period_H", "period_L")
COST_FIELDS = ("tax", "holding", "finance", "cleanup", "other")


def _ev(v) -> dict:
    return Evidence.model_validate(v).model_dump(exclude_none=True)


def validate_inputs(raw: dict) -> dict:
    out, field = {}, None
    try:
        for field, v in raw.items():
            if v is None:
                out[field] = None
            elif field in EVIDENCE_FIELDS:
                out[field] = _ev(v)
            elif field in ("C_H", "C_L"):
                out[field] = {k: _ev(x) for k, x in v.items() if k in COST_FIELDS and x}
            elif field == "D":
                d = {}
                if v.get("quote"):
                    d["quote"] = _ev(v["quote"])
                if v.get("simulation") and v["simulation"].get("unitPerPyeong"):
                    s = v["simulation"]
                    d["simulation"] = {"unitPerPyeong": float(s["unitPerPyeong"]), "multiplier": float(s.get("multiplier") or 1),
                                       "multiplierShare": min(1.0, max(0.0, float(s.get("multiplierShare") or 1)))}
                out[field] = d
            elif field == "funding":
                out[field] = {"prefund": v.get("prefund") if v.get("prefund") in ("yes", "no", "unknown") else "unknown",
                              "available": float(v["available"]) if v.get("available") not in (None, "") else None}
            elif field == "supports":
                keys = ("name", "programId", "confirmed", "confirmedAmount", "maxAmount", "type", "payment", "saleCompatible",
                        "noDuplicationConfirmed")
                out[field] = [{k: s.get(k) for k in keys} for s in v][:10]
            elif field == "holding":
                out[field] = {k: _ev(x) for k, x in v.items() if k in ("tax", "management", "insurance", "other") and x}
                out[field]["plan"] = str(v.get("plan") or "")[:500]
            elif field == "remodel":
                out[field] = {k: _ev(v[k]) for k in ("priceAfter", "quote") if v.get(k)}
                out[field]["costs"] = {k: _ev(x) for k, x in (v.get("costs") or {}).items() if k in COST_FIELDS and x}
            else:
                raise HTTPException(400, f"알 수 없는 입력 항목: {field}")
    except (ValidationError, ValueError, TypeError, KeyError, AttributeError) as e:
        raise HTTPException(400, f"입력값을 확인해 주세요({field}): {str(e).splitlines()[0][:200]}")
    return out


@app.put("/api/analyses/{analysis_id}")
def update_analysis(analysis_id: str, body: UpdateAnalysis, request: Request, bg: BackgroundTasks):
    inputs = validate_inputs(body.inputs or {})
    answers = None
    if body.answers:
        try:
            answers = Answers.model_validate(body.answers).model_dump()
        except ValidationError as e:
            raise HTTPException(400, f"답변을 확인해 주세요: {e.errors()[0]['msg']}")
    return _wrap(lambda: analyses.update(analysis_id, user_of(request), guest_of(request), inputs, answers, bg.add_task))


# ---------------------------------------------------------------- 내 자산
@app.post("/api/lookups/{lookup_id}/watch")
def watch_lookup(lookup_id: str, body: Scope, request: Request, bg: BackgroundTasks):
    return _wrap(lambda: analyses.watch_from_lookup(lookup_id, body.model_dump(), require_user(request), bg.add_task))


@app.post("/api/analyses/{analysis_id}/save")
def save(analysis_id: str, request: Request, bg: BackgroundTasks):
    u = require_user(request)
    analyses.claim(u, analysis_id, guest_of(request))
    return _wrap(lambda: analyses.save_asset(u, analysis_id, bg.add_task))


@app.get("/api/assets")
def my_assets(request: Request):
    u = require_user(request)
    with dbm.connect() as c:
        rows = c.execute("SELECT w.id, w.analysis_id, w.created_at, a.road_addr, a.jibun_addr, a.pnu FROM watched_assets w "
                         "JOIN assets a ON a.id = w.asset_id WHERE w.user_id = ? AND w.deleted_at IS NULL ORDER BY w.created_at DESC",
                         (u["id"],)).fetchall()
        out = []
        for r in rows:
            snaps = c.execute("SELECT house_value, land_value, checked_at FROM price_snapshots WHERE watch_id = ? ORDER BY id DESC LIMIT 2",
                              (r["id"],)).fetchall()
            latest, prev = (dict(snaps[0]) if snaps else None), (dict(snaps[1]) if len(snaps) > 1 else None)
            out.append(dict(r) | {"price": latest, "previous": prev, "history": assets.history(c, r["id"]), "progress": assets.progress(c, r["id"])})
    return {"assets": out, "alertPct": settings.price_alert_pct}


@app.delete("/api/assets/{watch_id}")
def delete_asset(watch_id: str, request: Request):
    u = require_user(request)
    with dbm.connect() as c:
        n = c.execute("UPDATE watched_assets SET deleted_at = ? WHERE id = ? AND user_id = ? AND deleted_at IS NULL",
                      (now_iso(), watch_id, u["id"])).rowcount
        if n:  # 내 자산에서 빼면 공유 링크도 닫는다
            c.execute("DELETE FROM shares WHERE user_id = ? AND analysis_id = (SELECT analysis_id FROM watched_assets WHERE id = ?)", (u["id"], watch_id))
    if not n:
        raise HTTPException(404, "내 자산을 찾을 수 없습니다.")
    return {"ok": True}


def _asset(fn):
    try:
        return _wrap(fn)
    except assets.AssetError as e:
        raise HTTPException(400, str(e))


@app.get("/api/assets/{watch_id}")
def asset_detail(watch_id: str, request: Request):
    u = require_user(request)
    return _asset(lambda: assets.detail(u, watch_id))


@app.put("/api/assets/{watch_id}/progress")
def asset_progress(watch_id: str, body: dict, request: Request):
    u = require_user(request)
    return _asset(lambda: assets.set_progress(u, watch_id, body))


# ---------------------------------------------------------------- 결과 공유(만들기는 회원만, 열기는 링크를 받은 누구나)
@app.post("/api/analyses/{analysis_id}/share")
def share_create(analysis_id: str, body: dict, request: Request):
    u = require_user(request)
    return _asset(lambda: assets.create_share(u, analysis_id, guest_of(request), body.get("showAddress") is True))


@app.get("/api/analyses/{analysis_id}/share")
def share_list(analysis_id: str, request: Request):
    return {"shares": assets.list_shares(require_user(request), analysis_id)}


@app.delete("/api/shares/{token}")
def share_delete(token: str, request: Request):
    u = require_user(request)
    _asset(lambda: assets.delete_share(u, token))
    return {"ok": True}


@app.get("/api/shared/{token}")
def share_open(token: str):
    return _asset(lambda: assets.open_share(token))


# ---------------------------------------------------------------- 알림(내 자산 예상 가격 변동)
@app.get("/api/notifications")
def my_notifications(request: Request):
    u = require_user(request)
    with dbm.connect() as c:
        rows = c.execute("SELECT n.id, n.event, n.title, n.body, n.asset_id, n.link, n.created_at, n.read_at, w.id AS watch_id FROM notifications n "
                         "LEFT JOIN watched_assets w ON w.asset_id = n.asset_id AND w.user_id = n.user_id AND w.deleted_at IS NULL WHERE n.user_id = ? "
                         "AND n.event IN ('price_change', 'inquiry_reply') ORDER BY n.created_at DESC LIMIT 100", (u["id"],)).fetchall()
    return {"items": [dict(r) for r in rows]}


@app.get("/api/notifications/unread")
def unread_count(request: Request):
    u = user_of(request)
    if not u:
        return {"count": 0}
    with dbm.connect() as c:
        n = c.execute("SELECT count(*) FROM notifications WHERE user_id = ? AND event IN ('price_change', 'inquiry_reply') AND read_at IS NULL",
                      (u["id"],)).fetchone()[0]
    return {"count": n}


@app.post("/api/notifications/read")
def read_all(request: Request):
    u = require_user(request)
    with dbm.connect() as c:
        c.execute("UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL", (now_iso(), u["id"]))
    return {"ok": True}


# ---------------------------------------------------------------- 웹 푸시(휴대폰·브라우저 알림)
@app.get("/api/push/key")
def push_key():
    return {"publicKey": settings.vapid_public_key, "enabled": push.configured()}


@app.post("/api/push/subscribe")
async def push_subscribe(request: Request):
    u = require_user(request)
    try:
        push.subscribe(u["id"], await request.json(), request.headers.get("user-agent"))
    except ValueError as e:
        raise HTTPException(400, str(e))
    return {"ok": True}


@app.post("/api/push/unsubscribe")
async def push_unsubscribe(request: Request):
    u = require_user(request)
    body = await request.json()
    push.unsubscribe(u["id"], body.get("endpoint") or "")
    return {"ok": True}


@app.post("/api/push/test")
def push_test(request: Request):
    u = require_user(request)
    n = push.send(u["id"], "알림이 켜졌어요", "내 자산의 예상 가격이 바뀌면 이렇게 알려드려요.", url="/notifications")
    return {"sent": n}


# ---------------------------------------------------------------- 문의하기
@app.get("/api/inquiries")
def my_inquiries(request: Request):
    return {"inquiries": inquiries.mine(require_user(request)), "categories": inquiries.CATEGORIES}


@app.post("/api/inquiries")
def new_inquiry(body: dict, request: Request):
    try:
        return inquiries.create(require_user(request), str(body.get("category", "")), str(body.get("title", "")),
                                str(body.get("body", "")), str(body.get("custom", "")))
    except inquiries.InquiryError as e:
        raise HTTPException(400, str(e))


@app.get("/api/inquiries/{inquiry_id}")
def one_inquiry(inquiry_id: str, request: Request):
    try:
        return inquiries.get(require_user(request), inquiry_id)
    except LookupError as e:
        raise HTTPException(404, str(e))


@app.get("/api/admin/inquiries")
def admin_inquiries(request: Request, status: str = "all"):
    require_admin(request)
    items = inquiries.all_for_admin(status)
    return {"inquiries": items, "open": sum(1 for i in inquiries.all_for_admin("open"))}


@app.post("/api/admin/inquiries/{inquiry_id}/reply")
def admin_reply(inquiry_id: str, body: dict, request: Request):
    admin = require_admin(request)
    try:
        return inquiries.reply(admin, inquiry_id, str(body.get("reply", "")))
    except inquiries.InquiryError as e:
        raise HTTPException(400, str(e))
    except LookupError as e:
        raise HTTPException(404, str(e))

