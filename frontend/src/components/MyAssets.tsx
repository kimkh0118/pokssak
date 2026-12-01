"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, type User } from "@/lib/api";
import { PLAN_LABEL, summary, type Progress } from "@/lib/plans";
import { plateTitle } from "./AddressSign";
import { Bar, type Detail } from "./AssetDetail";
import { verdictText } from "./CompareBars";
import { Notice } from "./ui";
import { NotifyBanner } from "./NotifyPrime";

type Asset = { id: string; road_addr: string; jibun_addr: string; progress: Progress };

// 집마다 지금 어디까지 왔고 다음에 무엇을 하면 되는지 한 장으로
export function MyAssets() {
  const router = useRouter();
  const [assets, setAssets] = useState<Asset[] | null>(null);
  const [detail, setDetail] = useState<Record<string, Detail | "failed">>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    api<{ user: User | null }>("/api/auth/me").then(async (r) => {
      if (!r.user) { router.replace("/login?next=/my"); return; }
      const list = (await api<{ assets: Asset[] }>("/api/assets")).assets;
      if (!alive) return;
      setAssets(list);
      // 추천은 계산이 필요해서 목록을 먼저 보여주고 한 집씩 채운다
      for (const a of list) {
        if (!alive) return;
        const d = await api<Detail>(`/api/assets/${a.id}`).catch(() => "failed" as const);
        if (alive) setDetail((s) => ({ ...s, [a.id]: d }));
      }
    }).catch((e) => { if (alive) { setError(e.message); setAssets([]); } });
    return () => { alive = false; };
  }, [router]);

  if (!assets) return <div className="mx-auto h-40 max-w-md animate-pulse rounded-2xl bg-fill" aria-busy="true"><span className="sr-only">불러오는 중</span></div>;

  return (
    <div className="mx-auto max-w-md space-y-4 md:max-w-none pb-6">
      <div className="flex items-center justify-between">
        <h1 className="text-[24px] font-bold">내 자산 {assets.length > 0 && <span className="text-subtle">{assets.length}</span>}</h1>
        {assets.length > 0 && <Link href="/analyze" className="press grid min-h-11 place-items-center rounded-[14px] bg-white px-4 text-[14px] font-bold ring-1 ring-line">＋ 집 추가</Link>}
      </div>
      {error ? <Notice tone="bad">{error}</Notice> : assets.length === 0 && (
        <div className="fig-card p-6 text-center">
          <p className="text-[17px] font-bold">아직 저장한 집이 없어요</p>
          <p className="mt-1 text-[14px] text-subtle">집을 조회하면 자동으로 여기에 저장돼요.</p>
          <Link className="mt-4 inline-flex h-12 items-center fig-cta px-6" href="/analyze">집 조회하기</Link>
        </div>
      )}
      <ul className="stagger grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {assets.map((a) => {
          const d = detail[a.id], s = summary(a.progress);
          const blocked = d && d !== "failed" && d.blocked;
          return (
            <li key={a.id}>
              <Link href={blocked ? `/analyses/${d.analysisId}` : `/my/${a.id}`} className="press block fig-card p-5">
                <span className="flex items-start justify-between gap-3">
                  <span className="min-w-0"><b className="block truncate text-[19px]">{a.progress.nickname ?? plateTitle(a.jibun_addr, a.road_addr)}</b><span className="block truncate text-[14px] text-subtle">{a.road_addr.replace(/^부산광역시 /, "")}</span></span>
                  {a.progress.plan && <span className="shrink-0 rounded-full bg-brand-soft px-3 py-1 text-[14px] font-bold text-brand-strong">{PLAN_LABEL[a.progress.plan]}</span>}
                </span>
                {s && <span className="mt-4 block"><span className="flex items-baseline justify-between gap-3 text-[15px]"><b className="min-w-0 truncate">{s.next ? `다음: ${s.next.title}` : "모두 마쳤어요"}</b><span className="tabular shrink-0 text-[14px] text-subtle">{s.done} / {s.total}</span></span><Bar done={s.done} total={s.total} /></span>}
                {!d ? <span className="mt-3 block h-6 animate-pulse rounded bg-fill" /> : d === "failed" ? null : (
                  <span className={`mt-3 block text-[14px] ${s ? "text-muted" : "font-bold"}`}>{blocked ? "금액이 막혀 있어요. 이유 보고 고치기" : d.base && d.demolitionKnown ? verdictText(d.base, d.basis.weak) : "비교할 자료가 부족해요"}</span>
                )}
                {!s && !blocked && <span className="mt-3 flex min-h-11 items-center justify-center rounded-[14px] bg-fill text-[15px] font-bold">처리 방법 정하기</span>}
              </Link>
            </li>
          );
        })}
      </ul>
      {assets.length > 0 && <NotifyBanner from="/my" />}
    </div>
  );
}
