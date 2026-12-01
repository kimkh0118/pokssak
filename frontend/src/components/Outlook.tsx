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
  const n = o ? { low: 1, mid: 2, high: 3 }[o.confidence] : 0;
  return (
    <section className="fig-card p-5" aria-labelledby="look">
      <h2 id="look" className="text-[18px] font-bold">1년 뒤 집값 전망</h2>
      {o ? (
        <>
          <div className="mt-4 grid grid-cols-5 gap-1.5" aria-hidden>{LEVELS.map(([k], i) => <span key={k} className={`h-2.5 rounded-full ${i === at ? bg : "bg-fill-strong"}`} />)}</div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <div className="rounded-[14px] bg-fill px-4 py-3.5"><p className="text-[14px] text-muted">전망</p><p className={`mt-0.5 text-[21px] font-bold ${fg}`}>{LEVELS[at]?.[1]}</p></div>
            <div className="rounded-[14px] bg-fill px-4 py-3.5"><p className="text-[14px] text-muted">확신도</p>
              <p className="mt-0.5 flex items-center justify-between gap-2 text-[21px] font-bold">{SURE[o.confidence]}<span aria-hidden className="flex items-end gap-1">{[1, 2, 3].map((x) => <span key={x} className={`w-2 rounded-sm ${x <= n ? "bg-ink" : "bg-fill-strong"}`} style={{ height: 6 + x * 5 }} />)}</span></p></div>
          </div>
          <ul className="mt-4 divide-y divide-line border-t border-line text-[16px]">{o.reasons.map((x) => <li key={x} className="py-3">{x}</li>)}</ul>
          {id && (next && next > new Date() ? <p className="rounded-[14px] bg-fill py-3 text-center text-[15px] text-muted">{next.toLocaleDateString("ko-KR", { month: "long", day: "numeric" })}부터 다시 볼 수 있어요</p>
            : <button type="button" disabled={busy} onClick={() => void load()} className="press min-h-12 w-full rounded-[14px] bg-fill text-[15px] font-bold disabled:opacity-60">{busy ? "보는 중…" : "다시 보기"}</button>)}
          <p className="mt-3 text-[14px] text-subtle">거래 흐름으로 본 AI 예상이라 틀릴 수 있어요</p>
        </>
      ) : (
        <button type="button" disabled={busy} onClick={() => void load()} className="press mt-3 min-h-12 w-full rounded-[14px] bg-fill text-[15px] font-bold disabled:opacity-60">{busy ? "AI가 보는 중…" : "AI 전망 보기"}</button>
      )}
    </section>
  );
}
