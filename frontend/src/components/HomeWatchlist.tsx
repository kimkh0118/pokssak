"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatWon } from "@/lib/format";
import { plateTitle } from "./AddressSign";

type Snap = { house_value: number | null; checked_at: string } | null;
type Asset = { id: string; analysis_id: string; road_addr: string; jibun_addr: string; price: Snap; history: { house: number | null }[]; progress: { nickname: string | null } };

// 홈: 로그인했으면 내 자산 최대 3곳을 바로 보여준다
export function HomeWatchlist() {
  const [assets, setAssets] = useState<Asset[] | null>(null);
  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" }).then((r) => r.json()).then((m) => (m.user ? fetch("/api/assets", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)) : null))
      .then((d) => setAssets(d?.assets ?? null)).catch(() => {});
  }, []);
  if (!assets?.length) return null;
  return (
    <section aria-labelledby="watch">
      <div className="flex items-baseline justify-between">
        <h2 id="watch" className="text-[17px] font-extrabold">내 자산</h2>
        <Link href="/my" className="text-[14px] font-bold text-subtle">전체 보기 ›</Link>
      </div>
      <ul className="mt-3 space-y-2">
        {assets.slice(0, 3).map((a) => {
          const cur = a.price?.house_value, prev = a.history.find((p) => p.house)?.house; // 저장한 뒤 변동(내 자산 화면과 같은 기준)
          const pct = cur && prev ? (cur / prev - 1) * 100 : null;
          return (
            <li key={a.id}>
              <Link href={`/my/${a.id}`} className="flex items-center justify-between gap-3 fig-card p-4 active:scale-[0.99]">
                <span className="min-w-0"><b className="block truncate text-[15px]">{a.progress.nickname ?? plateTitle(a.jibun_addr, a.road_addr)}</b>
                  <span className="block truncate text-[13px] text-subtle">{a.road_addr.replace(/^부산광역시 /, "")}</span></span>
                {cur && (
                  <span className="shrink-0 text-right">
                    <b className="tabular block text-[15px]">{formatWon(cur)}</b>
                    {pct != null && Math.abs(pct) >= 0.05 && <span className={`text-[13px] font-bold ${pct > 0 ? "text-bad" : "text-sign"}`}>{pct > 0 ? "▲" : "▼"} {Math.abs(pct).toFixed(1)}%</span>}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
