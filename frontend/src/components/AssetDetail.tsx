"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { Base } from "@/lib/compare";
import { toast } from "@/lib/toast";
import { AddressPlate, plateTitle } from "./AddressSign";
import { CompareBars, verdictText } from "./CompareBars";
import { SharePanel } from "./SharePanel";
import { Notice } from "./ui";

export type Detail = { id: string; analysisId: string; roadAddr: string; jibunAddr: string; draft: boolean; base: Base | null; blocked: boolean; demolitionKnown: boolean };
const short = (v: number) => (Math.abs(v) >= 1e8 ? `${(v / 1e8).toFixed(1)}억` : `${Math.round(v / 1e4).toLocaleString("ko-KR")}만`);

export function AssetDetail({ id }: { id: string }) {
  const router = useRouter();
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api<Detail>(`/api/assets/${id}`).then(setD).catch((e) => setError(e.message)); }, [id]);

  if (error) return <div className="mx-auto max-w-md space-y-3"><Notice tone="bad">{error}</Notice><Link href="/my" className="flex h-12 items-center justify-center fig-cta">내 자산으로</Link></div>;
  if (!d) return <div className="mx-auto max-w-md space-y-3" aria-busy="true"><span className="sr-only">불러오는 중</span>{[0, 1].map((i) => <div key={i} className="h-40 animate-pulse rounded-2xl bg-fill" />)}</div>;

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
      <Home d={d} remove={() => void remove()} />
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

function Home({ d, remove }: { d: Detail; remove: () => void }) {
  const [open, setOpen] = useState(useSearchParams().get("tab") === "share");
  const b = d.base, known = d.demolitionKnown;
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
            <p className="text-[14px] text-subtle">폭싹의 추천</p>
            <h2 id="v" className="mt-1 text-[21px] font-bold leading-snug">{known ? verdictText(b) : "철거비를 알아야 비교할 수 있어요"}</h2>
          </div>
          {known && <CompareBars b={b} />}
          <dl className="grid grid-cols-3 gap-2 text-center">
            {([["집값", b.H], ["땅값", b.L], ["철거비", known ? b.D : null]] as const).map(([k, v]) => (
              <div key={k} className="rounded-[9px] bg-fill px-1 py-3"><dt className="text-[13px] text-subtle">{k}</dt><dd className="tabular mt-0.5 text-[16px] font-extrabold">{v == null ? "미확인" : short(v)}</dd></div>
            ))}
          </dl>
        </section>
      ) : <NoCalc d={d} />}
      {b && <div className="grid grid-cols-2 gap-2">
        <Link href={`/analyses/${d.analysisId}`} className="press grid h-12 place-items-center fig-cta text-[16px]">전체 결과</Link>
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={`press h-12 fig-card text-[16px] font-bold ${open ? "outline-2 outline-ink" : ""}`}>공유</button>
      </div>}
      {b && open && <section className="panel"><h2 className="mb-2 text-[18px] font-extrabold">결과 공유</h2><SharePanel analysisId={d.analysisId} /></section>}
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
