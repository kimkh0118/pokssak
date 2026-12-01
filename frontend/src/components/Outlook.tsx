"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { toast } from "@/lib/toast";

export type Look = { level: "big_up" | "up" | "flat" | "down" | "big_down"; confidence: "high" | "mid" | "low"; reasons: string[]; at: string };

const LEVELS = [["big_down", "대폭 하락"], ["down", "소폭 하락"], ["flat", "비슷"], ["up", "소폭 상승"], ["big_up", "대폭 상승"]] as const;
const SURE = { high: "높음", mid: "보통", low: "낮음" } as const;

/** 집값 전망(AI): 5단계와 근거. 사고팔라는 말은 하지 않는다 */
export function Outlook({ id, first }: { id?: string; first: Look | null }) {
  const [o, setO] = useState(first);
  const [busy, setBusy] = useState(false);
  async function load() {
    setBusy(true);
    try { setO(await api<Look>(`/api/assets/${id}/outlook`, { method: "POST" })); }
    catch (e) { toast((e as Error).message, { tone: "bad" }); } finally { setBusy(false); }
  }
  const next = o ? new Date(new Date(o.at).getTime() + 7 * 86400_000) : null;
  const at = o ? LEVELS.findIndex(([k]) => k === o.level) : -1;
  const tone = at > 2 ? "bg-bad text-bad" : at < 2 ? "bg-sign text-sign" : "bg-ink text-ink";
  const [bg, fg] = tone.split(" ");
  return (
    <section className="fig-card p-5" aria-labelledby="look">
      <div className="flex items-baseline justify-between gap-3"><h2 id="look" className="text-[18px] font-bold">향후 집값 전망</h2><span className="text-[13px] text-subtle">1년 뒤, AI 예상</span></div>
      {o ? (
        <>
          <p className={`mt-2 text-[24px] font-bold ${fg}`}>{at > 2 ? "▲ " : at < 2 ? "▼ " : ""}{LEVELS[at]?.[1]}</p>
          <div className="mt-3 grid grid-cols-5 gap-1" aria-hidden>{LEVELS.map(([k], i) => <span key={k} className={`h-2 rounded-full ${i === at ? bg : "bg-fill-strong"}`} />)}</div>
          <div className="mt-1.5 flex justify-between text-[12px] text-subtle" aria-hidden><span>하락</span><span>비슷</span><span>상승</span></div>
          <ul className="mt-4 space-y-1.5 text-[15px]">{o.reasons.map((x) => <li key={x} className="flex gap-2"><span aria-hidden className="text-subtle">·</span>{x}</li>)}</ul>
          <p className="mt-4 flex items-center justify-between gap-3 text-[13px] text-subtle"><span>확신 {SURE[o.confidence]}, {new Date(o.at).toLocaleDateString("ko-KR")} 기준</span>
            {id && (next && next > new Date() ? <span>{next.toLocaleDateString("ko-KR", { month: "long", day: "numeric" })}부터 다시 보기</span>
              : <button type="button" disabled={busy} onClick={() => void load()} className="press min-h-11 px-2 font-bold text-brand-strong disabled:opacity-60">{busy ? "보는 중…" : "다시 보기"}</button>)}</p>
          <p className="text-[13px] text-subtle">거래 흐름으로 본 예상이라 틀릴 수 있어요.</p>
        </>
      ) : (
        <button type="button" disabled={busy} onClick={() => void load()} className="press mt-3 min-h-12 w-full rounded-[14px] bg-fill text-[15px] font-bold disabled:opacity-60">{busy ? "AI가 보는 중…" : "AI 전망 보기"}</button>
      )}
    </section>
  );
}
