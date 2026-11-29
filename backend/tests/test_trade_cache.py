"""실거래 저장·장애 대비: 못 받은 자료로 가격을 확정하거나 알리지 않는다."""

import asyncio
from datetime import datetime

from app import analyses, comps, valuation
from app.adapters import trades
from app.settings import settings

MONTHS = trades.recent_months(24, datetime(2026, 10, 22).date())


def _net(monkeypatch, up):
    calls = []

    async def get(client, url, params, source, headers=None):
        calls.append(params["DEAL_YMD"])
        if not up["ok"]:
            return 200, "<OpenAPI_ServiceResponse><cmmMsgHeader><errMsg>HTTP_ERROR</errMsg><returnReasonCode>04</returnReasonCode></cmmMsgHeader></OpenAPI_ServiceResponse>"
        ym = params["DEAL_YMD"]
        return 200, (f"<response><header><resultCode>000</resultCode></header><body><items><item><umdNm>가동</umdNm><dealYear>{ym[:4]}</dealYear>"
                     f"<dealMonth>{int(ym[4:])}</dealMonth><dealDay>1</dealDay><dealAmount>10,000</dealAmount><plottageAr>100</plottageAr></item></items>"
                     "<totalCount>1</totalCount></body></response>")
    monkeypatch.setattr(settings, "data_go_kr_key", "k")
    monkeypatch.setattr(trades, "get", get)

    async def nosleep(_):
        return None
    monkeypatch.setattr("app.adapters.common.asyncio.sleep", nosleep)
    return calls


def run():
    return asyncio.run(trades.collect("house", "26200", MONTHS))


def test_두번째부터는_저장된_달을_쓰고_장애여도_값이_유지된다(monkeypatch):
    up = {"ok": True}
    calls = _net(monkeypatch, up)
    first = run()
    assert first["ok"] and len(first["data"]) == 24 and len(calls) == 24
    run()
    assert len(calls) == 24  # 다시 부르지 않음
    up["ok"] = False
    from app import clock
    from datetime import timedelta
    clock.set_now(clock.now() + timedelta(days=30))
    r = run()
    assert r["ok"] and len(r["data"]) == 24 and not r["failedMonths"] and r["staleMonths"]
    n = len(calls)
    run()
    assert len(calls) == n  # 장애 뒤 5분은 부르지 않음


def test_저장된_것도_없으면_실패로_알린다(monkeypatch):
    _net(monkeypatch, {"ok": False})
    r = run()
    assert not r["ok"]
    assert analyses.data_issue({"mode": "live", "houseTrades": r, "landTrades": r}) == "failed"


def _t(umd, unit, month="2026-09", gbn="중개거래"):
    return {"kind": "house", "umdNm": umd, "dealDate": f"{month}-01", "amountWon": unit * 100, "landArea": 100.0, "jimok": "대",
            "houseType": "단독", "buildYear": 2000, "dealingGbn": gbn, "floorArea": unit}


def test_세건이_안되면_넓히고_직거래는_뺀다():
    sub = {"umdNm": "신선동3가", "landArea": 100.0, "buildYear": 2000, "jimok": "대"}
    data = [_t("신선동3가", 500_000), _t("신선동2가", 1_000_000, "2025-05"), _t("신선동1가", 1_100_000, "2025-04"),
            _t("신선동1가", 1_200_000, "2025-03"), _t("신선동2가", 100_000, "2025-02", "직거래"), _t("다른동", 9_000_000)]
    out = comps.reference_price("house", {"ok": True, "data": data}, sub, MONTHS[:12], MONTHS)
    assert out["sampleSize"] == 4 and "신선동 일대" in out["scope"] and out["value"] == 105_000_000


def test_땅거래_한건이_시세비율을_정하지_않는다():
    lt = {"ok": True, "data": [_t("가동", 5_000_000) | {"kind": "land", "zoning": "제2종일반주거지역"}]}
    v = valuation.estimate({"umdNm": "가동", "landArea": 100.0, "buildYear": 2000, "jimok": "대"}, {"pblntfPclnd": 1_000_000, "prposArea1Nm": "제2종일반주거지역"},
                           None, {"decisions": []}, lt, None, {"base": MONTHS[:12], "extended": MONTHS}, datetime(2026, 10, 22).date())
    assert v["land"]["value"] < 270_000_000  # 1건(5억)에 끌려가지 않음
