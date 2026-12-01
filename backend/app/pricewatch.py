"""내 자산 예상 가격 변동 알림(앱 알림함 + 웹 푸시).

하루 두 번(한국 시간 09:00·21:00, PRICE_WATCH_HOURS) 공공자료를 한꺼번에 받아 모든 내 자산의 예상 가격을 새로 계산한다.
- 실거래가는 구(시군구)·기간별로 한 번만 받아 같은 구의 집들이 함께 쓴다(호출 수 절약)
- 서버가 꺼져 있어 시각을 놓치면 켜진 뒤 그 회차를 한 번 실행
- 예상 가격: 직전 기록보다 PRICE_ALERT_PCT(기본 3%) 이상 바뀌고, 비교 거래가 PRICE_ALERT_MIN_SAMPLES(기본 3)건 이상일 때만 알림
  (거래 한두 건 때문에 출렁이는 값은 알리지 않음)
- 공시가격: 새 연도 개별주택가격이 나오면 변동률과 함께 따로 알림(1년에 한 번)
처음 저장할 때 기준값을 남기며 그때는 알리지 않는다.

수동 실행:  backend/.venv/bin/python -m app.pricewatch      (작업 디렉터리: backend)
"""

from __future__ import annotations

import asyncio
import logging
import threading
import time
import uuid
from datetime import timedelta

from . import analyses, areatrades, db as dbm, property as prop, push, valuation
from .clock import KST, now, now_iso
from .settings import settings

log = logging.getLogger("pricewatch")


def _values(analysis_id: str) -> dict | None:
    with dbm.connect() as c:
        row = c.execute("SELECT * FROM analyses WHERE id = ?", (analysis_id,)).fetchone()
    if not row:
        return None
    a = analyses.compute(row)
    ref = a["reference"]
    lk = prop.get_lookup(row["lookup_id"]) or {}
    hp = (lk.get("housePrice") or {}).get("data") if (lk.get("housePrice") or {}).get("ok") else None
    # 거래가 적은 동네는 값이 흔들리므로 집값 변동 알림을 보내지 않게 표본을 낮춰 적는다
    thin = any(i["key"] == "demand" for i in (ref["house"].get("condition") or {}).get("items", []))
    samples = min(ref["house"].get("sampleSize") or 0, 2) if thin else ref["house"].get("sampleSize")
    return {"house": ref["house"].get("value"), "land": ref["land"].get("value"),
            "houseSamples": samples, "address": a["address"],
            "officialYear": int(hp["stdrYear"]) if hp and hp.get("stdrYear") else None, "officialValue": (hp or {}).get("housePc")}


def _snapshot(c, watch_id: str, analysis_id: str, v: dict, base: bool = False):
    c.execute("INSERT INTO price_snapshots (watch_id, analysis_id, house_value, land_value, house_samples, official_year, official_value, "
              "checked_at, is_base, rule) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", (watch_id, analysis_id, v["house"], v["land"], v["houseSamples"],
                                                                         v.get("officialYear"), v.get("officialValue"), now_iso(), int(base), valuation.RULE))


def baseline(watch_id: str, analysis_id: str) -> None:
    """내 자산 저장 시 기준값(알림 없음). 이미 기록이 있으면 그대로 둔다."""
    with dbm.connect() as c:
        if c.execute("SELECT 1 FROM price_snapshots WHERE watch_id = ?", (watch_id,)).fetchone():
            return
    v = _values(analysis_id)
    if v:
        with dbm.connect() as c:
            _snapshot(c, watch_id, analysis_id, v, base=True)


def area_baseline(watch_id: str, analysis_id: str) -> None:
    """내 자산에 저장할 때 이미 있던 동네 거래는 알리지 않는다."""
    with dbm.connect() as c:
        row = c.execute("SELECT lookup_id FROM analyses WHERE id = ?", (analysis_id,)).fetchone()
        lk = prop.get_lookup(row["lookup_id"]) if row else None
        if lk and not c.execute("SELECT 1 FROM area_trades_seen WHERE watch_id = ?", (watch_id,)).fetchone():
            areatrades.fresh(c, watch_id, lk)


def rebase(analysis_id: str) -> None:
    """답·집 범위·자료 상태가 바뀌어 값이 달라진 것은 시세 변동이 아니므로 비교 기준을 새로 잡는다(알림 없음).
    계산에 실패해도 앞 기록의 표시가 바뀌어 있어 다음 확인 때 알림 없이 기준이 다시 잡힌다."""
    with dbm.connect() as c:
        ids = [r["id"] for r in c.execute("SELECT id FROM watched_assets WHERE analysis_id = ? AND deleted_at IS NULL", (analysis_id,)).fetchall()]
        for wid in ids:
            c.execute("UPDATE price_snapshots SET rule = 'replaced' WHERE watch_id = ?", (wid,))
    if not ids:
        return
    try:
        v = _values(analysis_id)
    except Exception as e:  # noqa: BLE001 — 기준값 실패가 답 저장을 막지 않게
        log.warning("기준값 다시 잡기 실패: %s", type(e).__name__)
        return
    if v:
        with dbm.connect() as c:
            for wid in ids:
                _snapshot(c, wid, analysis_id, v, base=True)


def _pct(old: float | None, new: float | None) -> float | None:
    return (new / old - 1) * 100 if old and new else None


def _won(v: float) -> str:
    v = round(v / 10_000) * 10_000
    eok, man = int(v // 100_000_000), int((v % 100_000_000) // 10_000)
    return f"{eok}억 {man:,}만 원" if eok and man else f"{eok}억 원" if eok else f"{man:,}만 원"


def _refresh_lookup(analysis_id: str) -> None:
    """공공자료(실거래·공시가격)를 새로 조회해 분석이 최신 자료를 쓰게 한다."""
    with dbm.connect() as c:
        row = c.execute("SELECT lookup_id FROM analyses WHERE id = ?", (analysis_id,)).fetchone()
    old = prop.get_lookup(row["lookup_id"]) if row else None
    if not old:
        return
    new = asyncio.run(prop.lookup(old["mode"], old["address"]))
    # 실거래를 다 받지 못했으면 이번 회차는 건너뛴다(빠진 자료로 가격이 변한 것처럼 알리지 않게)
    if analyses.data_issue(new) in ("failed", "partial") or not new["land"]["ok"]:
        raise RuntimeError("trade data incomplete")
    with dbm.connect() as c:
        c.execute("UPDATE analyses SET lookup_id = ?, updated_at = ? WHERE id = ?", (new["id"], now_iso(), analysis_id))


def check_all(refresh: bool = True) -> dict:
    """모든 내 자산을 한 번에 확인. 반환: {checked, alerts, failed}"""
    from .adapters import trades as trades_adapter
    trades_adapter.batch_cache = {}
    try:
        return _check_all(refresh)
    finally:
        trades_adapter.batch_cache = None


def _check_all(refresh: bool) -> dict:
    out = {"checked": 0, "alerts": 0, "failed": 0}
    with dbm.connect() as c:
        watches = c.execute("SELECT w.id, w.user_id, w.asset_id, w.analysis_id, a.road_addr, a.jibun_addr FROM watched_assets w "
                            "JOIN assets a ON a.id = w.asset_id WHERE w.deleted_at IS NULL AND w.analysis_id IS NOT NULL").fetchall()
    for w in watches:
        try:
            if not analyses.listed(w["analysis_id"]):
                continue
            if refresh:
                _refresh_lookup(w["analysis_id"])
            v = _values(w["analysis_id"])
            if not v:
                continue
            with dbm.connect() as c:
                # 비교 기준: 마지막으로 알린 때(또는 처음 저장한 때)의 기록 — 매일 조금씩 바뀌어도 누적 변동을 잡는다
                last = c.execute("SELECT * FROM price_snapshots WHERE watch_id = ? AND is_base = 1 ORDER BY id DESC LIMIT 1",
                                 (w["id"],)).fetchone()
                changed = bool(last) and last["rule"] != valuation.RULE  # 계산 기준이 바뀌면 값 변동은 알리지 않고 기준값만 새로 잡는다
                alerts = _alerts(last, v | {"houseSamples": 0} if changed else v) if last else []
                _snapshot(c, w["id"], w["analysis_id"], v, base=not last or changed or bool(alerts))
                out["checked"] += 1
                name = w["road_addr"] or w["jibun_addr"] or "내 자산"
                for title, body in alerts:
                    c.execute("INSERT INTO notifications (id, user_id, dedupe_key, asset_id, program_id, event, title, body, created_at) "
                              "VALUES (?, ?, ?, ?, NULL, 'price_change', ?, ?, ?)",
                              (str(uuid.uuid4()), w["user_id"], f"price:{w['id']}:{title}:{now_iso()}", w["asset_id"], title,
                               f"[{name}] {body}", now_iso()))
            for title, body in alerts:
                push.send(w["user_id"], title, f"{name} — {body}", url=f"/analyses/{w['analysis_id']}")
                out["alerts"] += 1
            _area_alert(w, out)
        except Exception as e:  # noqa: BLE001 — 한 집이 실패해도 나머지는 계속
            out["failed"] += 1
            log.warning("내 자산 가격 확인 실패(%s): %s", w["id"], type(e).__name__)
    return out


def _area_alert(w, out: dict) -> None:
    """같은 동에서 새로 신고된 집 거래 알림. 같은 동에 내 집이 여러 채면 한 번만."""
    with dbm.connect() as c:
        row = c.execute("SELECT lookup_id FROM analyses WHERE id = ?", (w["analysis_id"],)).fetchone()
    lk = prop.get_lookup(row["lookup_id"]) if row else None
    if not lk:
        return
    with dbm.connect() as c:
        new = areatrades.fresh(c, w["id"], lk)
        if not new:
            return
        title, body = areatrades.message(new)
        mark = ",".join(sorted(areatrades.key(t) for t in new))
        n = c.execute("INSERT OR IGNORE INTO notifications (id, user_id, dedupe_key, asset_id, program_id, event, title, body, created_at) "
                      "VALUES (?, ?, ?, ?, NULL, 'area_trade', ?, ?, ?)",
                      (str(uuid.uuid4()), w["user_id"], f"area:{w['user_id']}:{mark}", w["asset_id"], title, body, now_iso())).rowcount
    if n:
        push.send(w["user_id"], title, body, url=f"/my/{w['id']}")
        out["alerts"] += 1


def _alerts(last, v: dict) -> list[tuple[str, str]]:
    """직전 기록(last)과 새 값(v)을 비교해 보낼 알림 목록. 기준: ±PRICE_ALERT_PCT 이상 + 비교 거래 최소 건수."""
    out = []
    samples = v.get("houseSamples") or 0
    if samples >= settings.price_alert_min_samples:
        parts = []
        for key, label in (("house", "그대로 팔 때"), ("land", "철거 후 땅")):
            p = _pct(last[f"{key}_value"], v[key])
            if p is not None and abs(p) >= settings.price_alert_pct:
                parts.append(f"{label} {_won(last[f'{key}_value'])} → {_won(v[key])} ({'+' if p > 0 else ''}{p:.1f}%)")
        if parts:
            up = (v["house"] or 0) >= (last["house_value"] or 0)
            out.append((f"예상 가격이 {'올랐어요' if up else '내렸어요'}", " · ".join(parts) + f" · 주변 거래 {samples}건 기준"))
    year, value = v.get("officialYear"), v.get("officialValue")
    prev_year, prev_value = last["official_year"], last["official_value"]
    if year and prev_year and year > prev_year and value and prev_value:
        p = _pct(prev_value, value)
        out.append((f"{year}년 공시가격이 발표됐어요", f"개별주택가격 {_won(prev_value)} → {_won(value)} ({'+' if p > 0 else ''}{p:.1f}%)"))
    return out


def run_once() -> dict:
    with dbm.connect() as c:
        rid = c.execute("INSERT INTO price_watch_runs (started_at) VALUES (?)", (now_iso(),)).lastrowid
    try:
        out = check_all()
        with dbm.connect() as c:
            c.execute("UPDATE price_watch_runs SET finished_at = ?, checked = ?, alerts = ? WHERE id = ?",
                      (now_iso(), out["checked"], out["alerts"], rid))
        return out
    except Exception as e:  # noqa: BLE001
        with dbm.connect() as c:
            c.execute("UPDATE price_watch_runs SET finished_at = ?, error = ? WHERE id = ?", (now_iso(), type(e).__name__, rid))
        raise


def current_slot(at=None):
    """지금이 속한 확인 회차의 시작 시각(09:00 또는 21:00 한국 시간). 첫 회차 전이면 전날 마지막 회차."""
    at = (at or now()).astimezone(KST)
    hours = sorted(settings.price_watch_hours)
    past = [h for h in hours if h <= at.hour]
    if past:
        return at.replace(hour=past[-1], minute=0, second=0, microsecond=0)
    return (at - timedelta(days=1)).replace(hour=hours[-1], minute=0, second=0, microsecond=0)


def due(at=None) -> bool:
    """이번 회차(09시·21시)에 아직 실행 기록이 없으면 실행(서버가 꺼져 있었으면 켜진 뒤 실행)."""
    slot = current_slot(at).isoformat()
    with dbm.connect() as c:
        last = c.execute("SELECT started_at FROM price_watch_runs ORDER BY id DESC LIMIT 1").fetchone()
    return not last or last["started_at"] < slot


def start_scheduler():
    if not settings.price_watch_enabled:
        return

    def loop():
        while True:
            try:
                if due():
                    log.info("내 자산 예상 가격 확인: %s", run_once())
            except Exception as e:  # noqa: BLE001
                log.warning("내 자산 가격 확인 작업 실패: %s", type(e).__name__)
            time.sleep(300)
    threading.Thread(target=loop, name="price-watch", daemon=True).start()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    dbm.connect().close()
    print(run_once())
