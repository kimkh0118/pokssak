"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api, type User } from "@/lib/api";
import { formatWon } from "@/lib/format";
import { plateTitle } from "./AddressSign";
import type { Detail } from "./AssetDetail";
import { CompareBars, verdictText } from "./CompareBars";
import { Notice } from "./ui";
import { NotifyBanner } from "./NotifyPrime";

type Point = { date: string; house: number | null };
type Asset = { id: string; road_addr: string; jibun_addr: string; price: { house_value: number | null; checked_at: string } | null; history: Point[] };
const SORTS = [["new", "최근 저장"], ["price", "집값 높은 순"], ["change", "변동 큰 순"]] as const;

/** 저장한 뒤 변동(같은 계산 기준끼리만) */
function change(a: Asset) {
  const h = a.history.filter((p) => p.house);
  return h.length < 2 ? null : (h[h.length - 1].house! / h[0].house! - 1) * 100;
}

function Change({ pct }: { pct: number | null }) {
  if (pct == null) return null;
  if (Math.abs(pct) < 0.05) return <span className="text-[13px] font-bold text-subtle">변동 없음</span>;
  return <span className={`text-[13px] font-bold ${pct > 0 ? "text-bad" : "text-sign"}`}>{pct > 0 ? "▲" : "▼"} {Math.abs(pct).toFixed(1)}%</span>;
}

export function MyAssets() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [assets, setAssets] = useState<Asset[] | null>(null);
  const [detail, setDetail] = useState<Record<string, Detail>>({});
  const [sort, setSort] = useState<(typeof SORTS)[number][0]>("new");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    api<{ user: User | null }>("/api/auth/me").then(async (r) => {
      if (!r.user) { router.replace("/login?next=/my"); return; }
      const list = (await api<{ assets: Asset[] }>("/api/assets")).assets;
      if (!alive) return;
      setAssets(list); setReady(true);
      // 추천은 계산이 필요해서 목록을 먼저 보여주고 한 집씩 채운다
      for (const a of list) {
        if (!alive) return;
        try { const d = await api<Detail>(`/api/assets/${a.id}`); if (alive) setDetail((s) => ({ ...s, [a.id]: d })); } catch {}
      }
    }).catch((e) => { if (alive) { setError(e.message); setReady(true); } });
    return () => { alive = false; };
  }, [router]);

  if (!ready) return <div className="mx-auto h-24 max-w-md animate-pulse rounded-2xl bg-fill" aria-busy="true"><span className="sr-only">불러오는 중</span></div>;

  const list = [...(assets ?? [])];
  if (sort === "price") list.sort((a, b) => (b.price?.house_value ?? 0) - (a.price?.house_value ?? 0));
  if (sort === "change") list.sort((a, b) => Math.abs(change(b) ?? 0) - Math.abs(change(a) ?? 0));
  const total = list.reduce((s, a) => s + (a.price?.house_value ?? 0), 0);

  return (
    <div className="mx-auto max-w-md space-y-4 pb-6">
      <div className="flex items-center justify-between"><h1 className="text-[24px] font-extrabold">내 자산</h1>
        {list.length > 0 && <Link href="/analyze" className="press grid min-h-11 place-items-center rounded-[9px] bg-white px-4 text-[14px] font-bold ring-1 ring-line">＋ 집 추가</Link>}</div>
      {error && <Notice tone="bad">{error}</Notice>}
      {list.length > 0 && (
        <section className="rounded-[9px] bg-sign p-5 text-white" aria-label="내 자산 요약">
          <p className="text-[14px]">{list.length === 1 ? "내 집 예상 가격" : `집 ${list.length}곳 예상 가격 합계`}</p>
          <p className="tabular mt-1 text-[26px] font-extrabold leading-tight">{total ? formatWon(total) : "계산 전"}</p>
          <p className="mt-1 text-[13px] text-white/85">그대로 팔 때 기준</p>
        </section>
      )}
      <NotifyBanner from="/my" />
      {assets?.length === 0 && (
        <div className="fig-card p-6 text-center">
          <p className="text-[17px] font-bold">아직 저장한 집이 없어요</p>
          <p className="mt-1 text-[14px] text-subtle">집을 조회하면 자동으로 여기에 저장돼요.</p>
          <Link className="mt-4 inline-flex h-12 items-center fig-cta px-6" href="/analyze">집 조회하기</Link>
        </div>
      )}
      {list.length > 1 && (
        <div role="group" aria-label="정렬" className="flex gap-2 overflow-x-auto no-scrollbar">
          {SORTS.map(([k, label]) => <button key={k} type="button" aria-pressed={sort === k} onClick={() => setSort(k)}
            className={`min-h-11 shrink-0 rounded-full px-4 text-[14px] font-bold ${sort === k ? "bg-ink text-white" : "bg-white text-muted ring-1 ring-line"}`}>{label}</button>)}
        </div>
      )}
      <ul className="stagger space-y-3">
        {list.map((a) => {
          const d = detail[a.id], b = d && (d.adjusted ?? d.base), known = d && (d.demolitionKnown || !!d.adjusted);
          return (
            <li key={a.id} className="fig-card overflow-hidden">
              <Link href={`/my/${a.id}`} className="block p-4 active:opacity-70">
                <span className="flex items-start justify-between gap-3">
                  <span className="min-w-0"><b className="block truncate text-[18px]">{plateTitle(a.jibun_addr, a.road_addr)}</b><span className="block truncate text-[13px] text-subtle">{a.road_addr.replace(/^부산광역시 /, "")}</span></span>
                  <span className="shrink-0 text-right"><b className="tabular block text-[16px]">{a.price?.house_value ? formatWon(a.price.house_value) : "계산 전"}</b><Change pct={change(a)} /></span>
                </span>
                {!d ? <span className="mt-4 block h-16 animate-pulse rounded-[9px] bg-fill" /> : b && known ? (
                  <span className="mt-4 block"><b className="mb-2 block text-[15px] text-brand-strong">{verdictText(b)}</b><CompareBars b={b} />{d.adjusted && <span className="mt-2 block text-[13px] text-subtle">내가 조정한 금액 기준</span>}</span>
                ) : <span className="mt-3 block text-[14px] text-muted">{d.blocked ? "권리·대상 문제를 먼저 정리해야 해요" : "비교할 자료가 부족해요"}</span>}
                {d?.draft && <span className="mt-3 block text-[14px] font-bold text-warn">질문에 답하면 더 정확해져요</span>}
              </Link>
              {d && !b ? (
                <Link href={`/analyses/${d.analysisId}`} className="grid min-h-12 place-items-center border-t border-line text-[14px] font-bold active:bg-fill">이유 보고 고치기</Link>
              ) : <div className="grid grid-cols-3 divide-x divide-line border-t border-line text-center text-[14px] font-bold">
                <Link href={`/my/${a.id}?tab=adjust`} className="grid min-h-12 place-items-center active:bg-fill">금액 조정</Link>
                <Link href={`/my/${a.id}?tab=history`} className="grid min-h-12 place-items-center active:bg-fill">가격 기록</Link>
                <Link href={`/my/${a.id}?tab=share`} className="grid min-h-12 place-items-center active:bg-fill">공유</Link>
              </div>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
