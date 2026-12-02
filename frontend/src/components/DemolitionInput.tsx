"use client";

import { useState } from "react";
import { apiRetry, type Analysis } from "@/lib/api";
import { formatAbout, formatWon } from "@/lib/format";
import { toast } from "@/lib/toast";

/** 직접 받은 철거 견적을 넣으면 예상 철거비 대신 그 값으로 두 방법을 다시 비교한다(결과 철거 탭·내 자산 공용) */
export function DemolitionInput({ analysisId, mine, estimate, onSaved }: {
  analysisId: string; mine: number | null; estimate: { min: number; max: number } | null; onSaved: (a: Analysis) => void;
}) {
  const [man, setMan] = useState(mine ? String(Math.round(mine / 10_000)) : "");
  const [busy, setBusy] = useState(false);
  const won = Number(man.replace(/[^0-9]/g, "")) * 10_000;
  const ok = won >= 100_000 && won <= 5_000_000_000;

  async function send(value: number | null) {
    setBusy(true);
    try {
      const quote = value === null ? null : { quote: { kind: "consult", value, source: "직접 입력", checkedOn: new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" }) } };
      onSaved(await apiRetry<Analysis>(`/api/analyses/${analysisId}`, { method: "PUT", body: { inputs: { D: quote } } }));
      toast(value === null ? "예상 철거비로 다시 계산했어요" : "입력한 철거비로 다시 계산했어요");
      if (value === null) setMan("");
    } catch (e) {
      toast((e as Error).message, { tone: "bad" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="demo-mine" className="panel">
      <h2 id="demo-mine" className="text-[18px] font-bold">철거비</h2>
      <p className="num-in tabular mt-1 text-[24px] font-bold">
        {mine ? formatWon(mine) : estimate ? `${formatAbout(estimate.min)} ~ ${formatAbout(estimate.max)}` : "아직 몰라요"}
      </p>
      <p className="mt-1 text-[14px] text-muted">{mine ? "직접 입력한 철거비로 계산하고 있어요." : "건물 넓이와 구조로 잡은 예상 범위예요. 견적을 받았으면 넣어 주세요."}</p>
      <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (ok && !busy) void send(won); }}>
        <label className="flex h-12 min-w-0 flex-1 items-center rounded-[14px] bg-white px-3 ring-1 ring-line focus-within:ring-2 focus-within:ring-brand">
          <span className="sr-only">철거 견적(만 원)</span>
          <input inputMode="numeric" value={man} onChange={(e) => setMan(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))} placeholder="견적 금액"
            className="tabular min-w-0 flex-1 bg-transparent text-[17px] outline-none" />
          <span className="shrink-0 text-[15px] text-muted">만 원</span>
        </label>
        <button type="submit" disabled={!ok || busy} className="press h-12 shrink-0 rounded-[14px] fig-cta px-4 text-[15px] disabled:opacity-50">{busy ? "계산 중…" : "반영하기"}</button>
      </form>
      {man && !ok && <p role="alert" className="mt-2 text-[14px] text-bad">10만 원에서 50억 원 사이로 넣어 주세요.</p>}
      {mine && <button type="button" disabled={busy} onClick={() => void send(null)} className="press mt-2 min-h-11 text-[14px] font-bold text-subtle">입력 지우고 예상 철거비로</button>}
    </section>
  );
}

/** 결과에 저장된 직접 입력 철거비(원) */
export const myDemolition = (inputs: Record<string, unknown> | undefined) =>
  ((inputs?.D as { quote?: { value?: number } } | undefined)?.quote?.value) ?? null;
