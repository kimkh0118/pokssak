"""AI 채점 사용 횟수와 결과 저장. 횟수를 DB에 두어 서버가 다시 켜져도 하루 한도가 유지된다.

하루는 구글 무료 한도와 같이 미국 태평양 시간 자정에 바뀐다. 서버 1대 기준(프로세스 안에서 잠금).
"""

from __future__ import annotations

import hashlib
import hmac
import threading
import time
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from . import db as dbm
from .clock import now_iso
from .settings import settings

_lock = threading.Lock()
_recent: list[float] = []
_pause_until = 0.0


def _day() -> str:
    return datetime.now(ZoneInfo("America/Los_Angeles")).date().isoformat()


def digest(v: str) -> str:
    """사람·글을 되짚을 수 없게: 서버 키를 섞은 해시."""
    secret = (settings.gemini_api_key or settings.anthropic_api_key or "pokssak").encode()
    return hmac.new(secret, v.encode(), hashlib.sha256).hexdigest()


def cache_key(version: str, notes: str) -> str:
    # 키가 바뀌어도 쓸 수 있게 글 해시는 버전만 섞는다(글은 저장하지 않음)
    return hashlib.sha256(f"{version}|{' '.join(notes.split())}".encode()).hexdigest()


def _count(c, day: str, name: str) -> int:
    r = c.execute("SELECT count FROM ai_usage WHERE day = ? AND name = ?", (day, name)).fetchone()
    return r["count"] if r else 0


_cleaned = ""


def take(name: str, limit: int) -> bool:
    """한 번 쓴다. 하루 한도를 넘으면 False. DB를 한 번만 다녀온다(원격 DB라 왕복이 곧 대기 시간)."""
    global _cleaned
    with _lock, dbm.connect() as c:
        day = _day()
        n = c.execute("INSERT INTO ai_usage (day, name, count) VALUES (?, ?, 1) "
                      "ON CONFLICT(day, name) DO UPDATE SET count = count + 1 RETURNING count", (day, name)).fetchone()["count"]
        if _cleaned != day:  # 오래된 기록은 하루 한 번만 지운다
            old = (datetime.fromisoformat(day) - timedelta(days=7)).date().isoformat()
            c.execute("DELETE FROM ai_usage WHERE day < ?", (old,))
            _cleaned = day
        return n <= limit


def give_back(name: str) -> None:
    with _lock, dbm.connect() as c:
        c.execute("UPDATE ai_usage SET count = count - 1 WHERE day = ? AND name = ? AND count > 0", (_day(), name))


def used(name: str, day: str) -> int:
    with dbm.connect() as c:
        return _count(c, day, name)


def add(name: str, day: str) -> None:
    with _lock, dbm.connect() as c:
        c.execute("INSERT INTO ai_usage (day, name, count) VALUES (?, ?, 1) "
                  "ON CONFLICT(day, name) DO UPDATE SET count = count + 1", (day, name))


def can_gemini() -> bool:
    global _recent
    now = time.monotonic()
    with _lock:
        _recent = [t for t in _recent if now - t < 60]
        if now < _pause_until or len(_recent) >= settings.gemini_rpm_limit:
            return False
        with dbm.connect() as c:
            if _count(c, _day(), "gemini_blocked"):
                return False
        _recent.append(now)
    return take("gemini", settings.gemini_daily_limit)


def gemini_limited(daily: bool) -> None:
    """구글이 한도 초과를 알려 줌: 하루치면 오늘은 그만, 분당이면 1분만 쉼."""
    global _pause_until
    if daily:
        take("gemini_blocked", 1)
    else:
        _pause_until = time.monotonic() + 60


def cached(key: str) -> list | None:
    with dbm.connect() as c:
        r = c.execute("SELECT findings FROM ai_cache WHERE key = ?", (key,)).fetchone()
    return dbm.loads(r["findings"]) if r else None


def remember(key: str, codes: list, model: str) -> None:
    with dbm.connect() as c:
        c.execute("INSERT OR REPLACE INTO ai_cache VALUES (?, ?, ?, ?)", (key, dbm.dumps(codes), model, now_iso()))


def today() -> dict:
    with dbm.connect() as c:
        return {n: _count(c, _day(), n) for n in ("gemini", "gemini_blocked", "claude")}
