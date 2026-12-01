"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { verdictOf, type Base } from "@/lib/compare";
import { PLAN_LABEL, STEPS, summary, type Plan, type Progress } from "@/lib/plans";
import { formatWon } from "@/lib/format";
import { toast } from "@/lib/toast";
import { AddressPlate, plateTitle } from "./AddressSign";
import { CompareBars, verdictText } from "./CompareBars";
import { Notice } from "./ui";

type Look = { level: "big_up" | "up" | "flat" | "down" | "big_down"; confidence: "high" | "mid" | "low"; reasons: string[]; at: string };
export type Detail = { id: string; analysisId: string; roadAddr: string; jibunAddr: string; draft: boolean; base: Base | null; blocked: boolean; demolitionKnown: boolean; progress: Progress; dong: string; outlook: Look | null; outlookPossible: boolean;
  areaTrades: { dealDate: string; umdNm: string; amountWon: number; landArea: number | null; buildYear: number | null }[] };

export function AssetDetail({ id }: { id: string }) {
  const router = useRouter();
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api<Detail>(`/api/assets/${id}`).then(setD).catch((e) => setError(e.message)); }, [id]);

  if (error) return <div className="mx-auto max-w-md space-y-3"><Notice tone="bad">{error}</Notice><Link href="/my" className="flex h-12 items-center justify-center fig-cta">내 자산으로</Link></div>;
  if (!d) return <div className="mx-auto max-w-md space-y-3" aria-busy="true"><span className="sr-only">불러오는 중</span>{[0, 1].map((i) => <div key={i} className="h-40 animate-pulse rounded-2xl bg-fill" />)}</div>;

  async function save(body: Record<string, unknown>) {
    try {
      const progress = await api<Progress>(`/api/assets/${id}/progress`, { method: "PUT", body });
      setD((x) => x && { ...x, progress });
      return true;
    } catch (e) { toast((e as Error).message, { tone: "bad" }); return false; }
  }

  async function remove() {
    if (!d) return;
    try {
      await api(`/api/assets/${d.id}`, { method: "DELETE" });
      router.replace("/my");
      toast("내 자산에서 뺐어요", { action: { label: "되돌리기", run: async () => { await api(`/api/analyses/${d.analysisId}/save`, { method: "POST" }); router.replace(`/my/${d.id}`); toast("다시 저장했어요"); } } });
    } catch (e) { toast((e as Error).message, { tone: "bad" }); }
  }

  return (
    <div className="mx-auto max-w-md space-y-4 pb-6">
      <h1 className="sr-only">{d.roadAddr}</h1>
      <AddressPlate big title={d.progress.nickname ?? plateTitle(d.jibunAddr, d.roadAddr)} sub={d.roadAddr} />
      <Home d={d} save={save} remove={() => void remove()} />
    </div>
  );
}

function NoCalc({ d }: { d: Detail }) {
  return (
    <section className="panel">
      <p className="text-[17px] font-bold">{d.blocked ? "권리·대상 문제를 먼저 정리해야 해요" : "아직 금액을 계산할 수 없어요"}</p>
      <p className="mt-1 text-[14px] text-muted">{d.blocked ? "결과 화면에서 이유를 확인해 주세요." : "비교할 주변 거래가 부족해요."}</p>
      <Link href={`/analyses/${d.analysisId}`} className="press mt-4 flex h-12 items-center justify-center fig-cta">결과 보기</Link>
    </section>
  );
}

function Home({ d, save, remove }: { d: Detail; save: (b: Record<string, unknown>) => Promise<boolean>; remove: () => void }) {
  const [busy, setBusy] = useState(false);
  const { base: b, progress: p } = d;
  const best = b && d.demolitionKnown ? verdictOf(b) : null;
  const run = async (body: Record<string, unknown>) => { if (busy) return; setBusy(true); await save(body); setBusy(false); };
  const s = summary(p);
  return (
    <div className="space-y-4">
      {b ? (
        <section className="fig-card space-y-4 p-5" aria-labelledby="v">
          <div>
            <p className="text-[14px] text-subtle">폭싹의 추천</p>
            <h2 id="v" className="mt-1 text-[21px] font-bold leading-snug">{d.demolitionKnown ? verdictText(b) : "철거비를 알아야 비교할 수 있어요"}</h2>
          </div>
          {d.demolitionKnown && <CompareBars b={b} />}
          {d.draft && <Link href={`/analyses/${d.analysisId}`} className="flex min-h-11 items-center justify-between rounded-[14px] bg-warn-soft px-3.5 text-[14px] font-bold text-warn">질문에 답하면 더 정확해져요<span aria-hidden>›</span></Link>}
            <Link href={`/analyses/${d.analysisId}`} className="press grid min-h-11 place-items-center rounded-[14px] bg-fill text-[15px] font-bold">전체 결과</Link>
        </section>
      ) : <NoCalc d={d} />}

      {(d.outlook || d.outlookPossible) && <Outlook id={d.id} first={d.outlook} />}

      <section className="fig-card p-5" aria-labelledby="plan">
        <h2 id="plan" className="text-[18px] font-bold">어떻게 처리할까요?</h2>
        <div role="radiogroup" aria-labelledby="plan" className="mt-3 grid grid-cols-2 gap-2">
          {(["house", "land"] as Plan[]).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={p.plan === k} disabled={busy} onClick={() => void run({ plan: k })}
              className={`press min-h-14 rounded-[14px] px-2 text-[16px] font-bold ${p.plan === k ? "bg-brand text-white" : "bg-fill"}`}>
              {PLAN_LABEL[k]}{best === k && <span className={`block text-[13px] font-medium ${p.plan === k ? "text-white/85" : "text-brand-strong"}`}>폭싹 추천</span>}
            </button>
          ))}
        </div>
        {p.plan && s ? (
          <div className="mt-5">
            <p className="flex items-baseline justify-between text-[15px]"><b>{s.next ? `다음: ${s.next.title}` : "모두 마쳤어요"}</b><span className="tabular text-subtle">{s.done} / {s.total}</span></p>
            <Bar done={s.done} total={s.total} />
            <ul className="mt-3 divide-y divide-line">
              {STEPS[p.plan].map((t) => {
                const on = p.done.includes(t.key);
                return (
                  <li key={t.key} className="flex items-center gap-2">
                    <label className="flex min-h-16 min-w-0 flex-1 cursor-pointer items-center gap-3 py-2">
                      <input type="checkbox" className="h-6 w-6 shrink-0 accent-[var(--brand)]" checked={on} disabled={busy} onChange={(e) => void run({ step: t.key, on: e.target.checked })} />
                      <span className={on ? "text-subtle line-through" : ""}><b className="block text-[15px]">{t.title}</b>{!on && <span className="text-[13px] text-subtle">{t.hint}</span>}</span>
                    </label>
                    {t.tab && !on && <Link href={`/analyses/${d.analysisId}?tab=${t.tab}`} className="press grid min-h-11 shrink-0 place-items-center rounded-[14px] bg-fill px-3 text-[14px] font-bold">알아보기</Link>}
                  </li>
                );
              })}
            </ul>
          </div>
        ) : <p className="mt-3 text-[14px] text-subtle">고르면 해야 할 일을 순서대로 알려드려요.</p>}
      </section>

      {d.areaTrades.length > 0 && (
        <section className="fig-card p-5" aria-labelledby="area">
          <h2 id="area" className="text-[18px] font-bold">{d.dong}에서 팔린 집</h2>
          <ul className="mt-1 divide-y divide-line">
            {d.areaTrades.map((t, i) => (
              <li key={i} className="flex items-baseline justify-between gap-3 py-3">
                <span><b className="tabular block text-[17px]">{formatWon(t.amountWon)}</b><span className="text-[13px] text-subtle">{[t.landArea && `땅 ${t.landArea}㎡`, t.buildYear && `${t.buildYear}년 지음`].filter(Boolean).join(", ")}</span></span>
                <span className="tabular shrink-0 text-[14px] text-muted">{t.dealDate.replaceAll("-", ".")}</span>
              </li>
            ))}
          </ul>
          <p className="text-[13px] text-subtle">새로 팔린 집이 있으면 알려드려요. 정확한 위치는 공개되지 않아요.</p>
        </section>
      )}

      <NameForm name={p.nickname} save={save} />
      <div className="flex justify-center gap-2">
        <Link href={`/notify?next=/my/${d.id}`} className="press grid min-h-11 place-items-center px-4 text-[14px] font-bold text-subtle">알림 설정</Link>
        <button type="button" onClick={remove} className="press min-h-11 px-4 text-[14px] font-bold text-subtle">내 자산에서 빼기</button>
      </div>
    </div>
  );
}

const LEVELS = [["big_down", "대폭 하락"], ["down", "소폭 하락"], ["flat", "비슷"], ["up", "소폭 상승"], ["big_up", "대폭 상승"]] as const;
const SURE = { high: "높음", mid: "보통", low: "낮음" } as const;

/** 집값 전망(AI): 5단계와 근거. 사고팔라는 말은 하지 않는다 */
function Outlook({ id, first }: { id: string; first: Look | null }) {
  const [o, setO] = useState(first);
  const [busy, setBusy] = useState(false);
  async function load() {
    setBusy(true);
    try { setO(await api<Look>(`/api/assets/${id}/outlook`, { method: "POST" })); }
    catch (e) { toast((e as Error).message, { tone: "bad" }); } finally { setBusy(false); }
  }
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
            <button type="button" disabled={busy} onClick={() => void load()} className="press min-h-11 px-2 font-bold text-brand-strong disabled:opacity-60">{busy ? "보는 중…" : "다시 보기"}</button></p>
          <p className="text-[13px] text-subtle">거래 흐름으로 본 예상이라 틀릴 수 있어요.</p>
        </>
      ) : (
        <button type="button" disabled={busy} onClick={() => void load()} className="press mt-3 min-h-12 w-full rounded-[14px] bg-fill text-[15px] font-bold disabled:opacity-60">{busy ? "AI가 보는 중…" : "AI 전망 보기"}</button>
      )}
    </section>
  );
}

export function Bar({ done, total }: { done: number; total: number }) {
  return <span role="img" aria-label={`${total}개 중 ${done}개 마침`} className="mt-2 block h-2.5 rounded-full bg-fill"><span className="block h-2.5 rounded-full bg-brand transition-[width] duration-200" style={{ width: `${(done / total) * 100}%` }} /></span>;
}

function NameForm({ name, save }: { name: string | null; save: (b: Record<string, unknown>) => Promise<boolean> }) {
  const [v, setV] = useState(name ?? "");
  const same = v.trim() === (name ?? "");
  return (
    <form className="fig-card p-4" onSubmit={async (e) => { e.preventDefault(); if (!same && await save({ nickname: v.trim() || null })) { (document.activeElement as HTMLElement | null)?.blur(); toast("집 이름을 저장했어요"); } }}>
      <label htmlFor="nick" className="text-[15px] font-bold">집 이름</label>
      <div className="mt-2 flex gap-2">
        <input id="nick" value={v} maxLength={20} onChange={(e) => setV(e.target.value)} placeholder="예: 할머니 집" className="h-11 min-w-0 flex-1 rounded-[14px] bg-fill px-3.5 text-[16px] outline-none focus-visible:outline-2 focus-visible:outline-brand" />
        <button type="submit" disabled={same} className="press min-h-11 shrink-0 rounded-[14px] bg-ink px-4 text-[15px] font-bold text-white disabled:bg-fill disabled:text-subtle">저장</button>
      </div>
    </form>
  );
}
