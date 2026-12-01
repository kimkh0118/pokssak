"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { recalc, type Adjust, type Base } from "@/lib/adjust";
import { formatWon } from "@/lib/format";
import { toast } from "@/lib/toast";
import { AddressPlate, plateTitle } from "./AddressSign";
import { CompareBars, verdictText } from "./CompareBars";
import { LineChart } from "./LineChart";
import { SharePanel } from "./SharePanel";
import { Button, Notice } from "./ui";

type Point = { date: string; house: number | null; land: number | null };
export type Detail = {
  id: string; analysisId: string; createdAt: string; roadAddr: string; jibunAddr: string; draft: boolean; base: Base | null; blocked: boolean; demolitionKnown: boolean;
  adjust: (Adjust & { updated_at: string }) | null; adjusted: Base | null; score: number | null; dataIssue: string | null;
  official: { year: number; house: number | null; land: number | null }[]; history: Point[]; updatedAt: string;
};
const TABS = [["home", "한눈에"], ["adjust", "금액 조정"], ["history", "가격 기록"], ["share", "공유"]] as const;
type Tab = (typeof TABS)[number][0];
const short = (v: number) => (Math.abs(v) >= 1e8 ? `${(v / 1e8).toFixed(1)}억` : `${Math.round(v / 1e4).toLocaleString("ko-KR")}만`);

export function AssetDetail({ id }: { id: string }) {
  const params = useSearchParams(), router = useRouter();
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>(() => TABS.find(([k]) => k === params.get("tab"))?.[0] ?? "home");
  useEffect(() => { api<Detail>(`/api/assets/${id}`).then(setD).catch((e) => setError(e.message)); }, [id]);

  if (error) return <div className="mx-auto max-w-md space-y-3"><Notice tone="bad">{error}</Notice><Link href="/my" className="flex h-12 items-center justify-center fig-cta">내 자산으로</Link></div>;
  if (!d) return <div className="mx-auto max-w-md space-y-3" aria-busy="true"><span className="sr-only">불러오는 중</span>{[0, 1].map((i) => <div key={i} className="h-40 animate-pulse rounded-2xl bg-fill" />)}</div>;

  function pick(k: Tab) {
    setTab(k);
    window.history.replaceState(window.history.state, "", `/my/${id}${k === "home" ? "" : `?tab=${k}`}`); // 뒤로 가기·새로고침에도 보던 탭 유지
    window.scrollTo({ top: 0 });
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
      <AddressPlate big title={plateTitle(d.jibunAddr, d.roadAddr)} sub={d.roadAddr} />
      <div role="tablist" aria-label="내 자산 보기" className="grid grid-cols-4 rounded-xl bg-fill-strong p-1">
        {TABS.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => pick(k)}
            className={`h-11 rounded-lg text-[14px] font-bold transition ${tab === k ? "bg-surface text-ink shadow-sm" : "text-muted"}`}>{label}</button>
        ))}
      </div>
      {tab === "home" && <Home d={d} go={pick} remove={() => void remove()} />}
      {tab === "adjust" && (d.base ? <Adjuster key={d.adjust?.updated_at ?? "none"} d={d} base={d.base} onSaved={setD} /> : <NoCalc d={d} />)}
      {tab === "history" && <History d={d} />}
      {tab === "share" && (d.base ? <section className="panel"><h2 className="mb-2 text-[18px] font-extrabold">결과 공유</h2><SharePanel analysisId={d.analysisId} canAdjusted={!!d.adjust} /></section> : <NoCalc d={d} />)}
    </div>
  );
}

function NoCalc({ d }: { d: Detail }) {
  return (
    <section className="panel">
      <p className="text-[17px] font-extrabold">{d.blocked ? "권리·대상 문제를 먼저 정리해야 해요" : "아직 금액을 계산할 수 없어요"}</p>
      <p className="mt-1 text-[14px] text-muted">{d.blocked ? "결과 화면에서 이유를 확인해 주세요." : "비교할 주변 거래가 부족해요."}</p>
      <Link href={`/analyses/${d.analysisId}`} className="press mt-4 flex h-12 items-center justify-center fig-cta">결과 보기</Link>
    </section>
  );
}

function Home({ d, go, remove }: { d: Detail; go: (t: Tab) => void; remove: () => void }) {
  const b = d.adjusted ?? d.base, known = d.demolitionKnown || !!d.adjusted;
  const todo: [string, string, string][] = [
    ...(d.draft ? [["질문에 답하기", "집 상태를 알려주면 더 정확해져요", `/analyses/${d.analysisId}`] as [string, string, string]] : []),
    ["철거 견적 알아보기", "예상 철거비와 지원금", `/analyses/${d.analysisId}?tab=demolish`],
    ["동네 중개사 찾기", "매물을 내놓을 수 있는 곳", `/analyses/${d.analysisId}?tab=broker`],
    ["가격 알림 받기", "예상 가격이 3% 넘게 바뀌면 알려드려요", `/notify?next=/my/${d.id}`],
  ];
  return (
    <div className="space-y-4">
      {b ? (
        <section className="fig-card space-y-4 p-5" aria-labelledby="v">
          <div>
            <p className="text-[14px] text-subtle">{d.adjusted ? "내가 조정한 금액 기준" : "폭싹의 추천"}</p>
            <h2 id="v" className="mt-1 text-[21px] font-bold leading-snug">{known ? verdictText(b) : "철거비를 알아야 비교할 수 있어요"}</h2>
          </div>
          {known && <CompareBars b={b} />}
          <dl className="grid grid-cols-3 gap-2 text-center">
            {([["집값", b.H], ["땅값", b.L], ["철거비", known ? b.D : null]] as const).map(([k, v]) => (
              <div key={k} className="rounded-[9px] bg-fill px-1 py-3"><dt className="text-[13px] text-subtle">{k}</dt><dd className="tabular mt-0.5 text-[16px] font-extrabold">{v == null ? "미확인" : short(v)}</dd></div>
            ))}
          </dl>
          <button type="button" onClick={() => go("adjust")} className="press h-12 w-full fig-cta text-[16px]">금액 바꿔 보기</button>
        </section>
      ) : <NoCalc d={d} />}
      <Link href={`/analyses/${d.analysisId}`} className="press flex min-h-14 items-center justify-between fig-card px-4 text-[15px] font-bold">전체 결과 보기<span aria-hidden className="text-subtle">›</span></Link>
      <section className="panel" aria-labelledby="todo">
        <h2 id="todo" className="text-[18px] font-extrabold">다음에 할 일</h2>
        <ul className="mt-1 divide-y divide-line">
          {todo.map(([t, s, href]) => (
            <li key={t}><Link href={href} className="flex min-h-14 items-center justify-between gap-3 py-2"><span><b className="block text-[15px]">{t}</b><span className="text-[13px] text-subtle">{s}</span></span><span aria-hidden className="text-subtle">›</span></Link></li>
          ))}
        </ul>
      </section>
      <button type="button" onClick={remove} className="press mx-auto block min-h-11 px-4 text-[14px] font-bold text-subtle">내 자산에서 빼기</button>
    </div>
  );
}

const FIELDS: [keyof Adjust, string, string][] = [["house", "그대로 팔 때 가격", "H"], ["land", "철거 후 땅 가격", "L"], ["demolition", "철거비", "D"]];

function Adjuster({ d, base, onSaved }: { d: Detail; base: Base; onSaved: (d: Detail) => void }) {
  const origin: Adjust = { house: base.H, land: base.L, demolition: base.D };
  const [v, setV] = useState<Adjust>(d.adjust ? { house: d.adjust.house, land: d.adjust.land, demolition: d.adjust.demolition } : origin);
  const [busy, setBusy] = useState(false);
  const b = recalc(base, v);
  const same = FIELDS.every(([k]) => Math.round(v[k]) === Math.round((d.adjust ?? origin)[k]));
  const valid = v.house > 0 && v.land > 0 && v.demolition >= 0;
  async function run(reset: boolean) {
    setBusy(true);
    try {
      onSaved(await api<Detail>(`/api/assets/${d.id}/adjust`, reset ? { method: "DELETE" } : { method: "PUT", body: v }));
      toast(reset ? "처음 계산으로 되돌렸어요" : "조정한 금액을 저장했어요");
    } catch (e) { toast((e as Error).message, { tone: "bad" }); } finally { setBusy(false); }
  }
  // 이 금액이면 결론이 바뀐다: 두 방법이 같아지는 철거비
  const even = v.demolition + b.delta;
  return (
    <section className="panel space-y-5" aria-labelledby="adj">
      <div className="space-y-4" aria-live="polite">
        <h2 id="adj" className="text-[20px] font-bold leading-snug">{valid ? verdictText(b) : "금액을 입력해 주세요"}</h2>
        {valid && <CompareBars b={b} />}
        {valid && even > 0 && <p className="rounded-[9px] bg-fill px-3.5 py-2.5 text-[14px]">철거비가 <b>{formatWon(even)}</b>보다 적으면 철거가 더 남아요</p>}
      </div>
      <div className="space-y-5 border-t border-line pt-5">
        {FIELDS.map(([k, label]) => {
          const max = Math.max(origin[k] * 2, k === "demolition" ? 1e8 : 1e7, v[k]);
          return (
            <div key={k}>
              <div className="flex items-center justify-between gap-3">
                <label htmlFor={`adj-${k}`} className="text-[15px] font-bold">{label}</label>
                <span className="flex items-center gap-1.5"><input id={`adj-${k}`} inputMode="numeric" value={Math.round(v[k] / 1e4).toLocaleString("ko-KR")}
                  onChange={(e) => setV({ ...v, [k]: Math.min(1e7, Number(e.target.value.replace(/\D/g, ""))) * 1e4 })}
                  className="tabular h-11 w-28 rounded-[9px] bg-fill px-3 text-right text-[16px] font-bold outline-none focus-visible:outline-2 focus-visible:outline-brand" /><span className="text-[14px] text-muted">만 원</span></span>
              </div>
              <input type="range" aria-label={`${label} 움직이기`} min={0} max={max} step={1e5} value={v[k]} onChange={(e) => setV({ ...v, [k]: Number(e.target.value) })} className="mt-1 h-11 w-full accent-[var(--brand)]" />
              <p className="text-[13px] text-subtle">처음 계산 {k === "demolition" && !d.demolitionKnown ? "미확인" : formatWon(origin[k])}</p>
            </div>
          );
        })}
      </div>
      <div className="flex gap-2">
        <Button variant="secondary" size="lg" className="shrink-0" disabled={busy || (!d.adjust && same)} onClick={() => (d.adjust ? void run(true) : setV(origin))}>처음으로</Button>
        <Button size="lg" className="flex-1" disabled={busy || same || !valid} onClick={() => void run(false)}>{busy ? "저장하는 중…" : "이 금액으로 저장"}</Button>
      </div>
      <p className="text-[13px] text-subtle">받은 견적이나 희망 가격을 넣어 보세요. 가격 알림은 처음 계산 기준으로 보내요.</p>
    </section>
  );
}

function History({ d }: { d: Detail }) {
  const pts = d.history.filter((p) => p.house || p.land);
  const first = pts.find((p) => p.house), last = [...pts].reverse().find((p) => p.house);
  const diff = first && last && first !== last ? last.house! - first.house! : null;
  const off = d.official;
  return (
    <div className="space-y-4">
      <section className="panel" aria-labelledby="hist">
        <h2 id="hist" className="text-[18px] font-extrabold">저장한 뒤 예상 가격</h2>
        {last && <p className="mt-1 text-[15px]">집값 <b className="tabular">{formatWon(last.house)}</b> {diff != null && <span className={`font-bold ${diff > 0 ? "text-bad" : diff < 0 ? "text-sign" : "text-subtle"}`}>{diff === 0 ? "변동 없음" : `${diff > 0 ? "▲" : "▼"} ${formatWon(Math.abs(diff))}`}</span>}</p>}
        {pts.length >= 2 ? <div className="mt-4"><LineChart title="날짜별 예상 가격" labels={pts.map((p) => p.date.slice(5).replace("-", "."))}
          series={[{ key: "house", label: "집", color: "var(--sign)", values: pts.map((p) => p.house) }, { key: "land", label: "땅", color: "var(--brand)", values: pts.map((p) => p.land) }]} format={formatWon} formatShort={short} /></div>
          : <p className="mt-2 text-[14px] text-muted">매일 확인한 가격이 쌓이면 여기에 그래프로 보여요.</p>}
      </section>
      {off.length > 1 && <section className="panel"><h2 className="mb-4 text-[18px] font-extrabold">정부가 정한 가격</h2>
        <LineChart title="연도별 공시가격" labels={off.map((p) => String(p.year))} series={[
          ...(off.some((p) => p.house) ? [{ key: "house", label: "집", color: "var(--sign)", values: off.map((p) => p.house) }] : []),
          ...(off.some((p) => p.land) ? [{ key: "land", label: "땅", color: "var(--brand)", values: off.map((p) => p.land) }] : []),
        ]} format={formatWon} formatShort={short} /></section>}
    </div>
  );
}
