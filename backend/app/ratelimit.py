"""요청 횟수 제한(서버 1대 기준, 메모리). 로그인한 사람은 계정별, 비회원은 접속 주소별로 세고,
주소는 속일 수 있으므로 비회원 전체 합계도 함께 제한한다. 관리자는 제한하지 않는다."""

from __future__ import annotations

import threading
import time
from collections import deque

# (이름, 방법, 경로 확인, 1분, 1시간, 비회원 전체 1시간)
RULES = [
    ("address", "GET", lambda p: p == "/api/address", 40, 400, 3000),
    ("lookup", "POST", lambda p: p == "/api/lookup", 8, 40, 400),
    ("analyze", "POST", lambda p: p == "/api/analyses", 8, 30, 300),
    ("update", "PUT", lambda p: p.startswith("/api/analyses/"), 10, 60, 300),
    ("refresh", "POST", lambda p: p.startswith("/api/analyses/") and p.endswith("/refresh"), 4, 20, 100),
    ("watch", "POST", lambda p: p.startswith("/api/lookups/"), 8, 40, 100),
    ("share", "POST", lambda p: p.startswith("/api/analyses/") and p.endswith("/share"), 10, 40, 100),
    ("inquiry", "POST", lambda p: p == "/api/inquiries", 3, 15, 30),
    ("brokers", "GET", lambda p: p.startswith("/api/analyses/") and p.endswith("/brokers"), 10, 60, 100),
    ("auth", "POST", lambda p: p in ("/api/auth/login", "/api/auth/signup"), 5, 20, 100),
    ("shared", "GET", lambda p: p.startswith("/api/shared/"), 30, 200, 3000),
]
_hits: dict[str, deque] = {}
_lock = threading.Lock()


def rule_for(method: str, path: str):
    return next((r for r in RULES if r[1] == method and r[2](path)), None)


def _over(key: str, now: float, minute: int | None, hour: int) -> bool:
    q = _hits.setdefault(key, deque())
    while q and now - q[0] > 3600:
        q.popleft()
    return len(q) >= hour or (minute is not None and sum(1 for t in q if now - t < 60) >= minute)


def allow(rule, who: str, guest: bool) -> bool:
    name, _, _, minute, hour, total = rule
    now = time.monotonic()
    with _lock:
        if len(_hits) > 5000:  # 오래된 기록 정리
            for k in [k for k, q in _hits.items() if not q or now - q[-1] > 3600]:
                del _hits[k]
        keys = [(f"{name}:{who}", minute, hour)] + ([(f"{name}:*", None, total)] if guest else [])
        if any(_over(k, now, m, h) for k, m, h in keys):
            return False
        for k, _, _ in keys:
            _hits[k].append(now)
        return True
