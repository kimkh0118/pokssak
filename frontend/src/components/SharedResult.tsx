"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { Base } from "@/lib/compare";
import { formatWon } from "@/lib/format";
import { AddressPlate } from "./AddressSign";
import { CompareBars, verdictText } from "./CompareBars";
import { Notice, SampleBanner } from "./ui";

type Shared = Base & { place: string; showAddress: boolean; adjusted?: boolean; demolitionKnown: boolean; draft: boolean; sample: boolean; dataIssue: string | null; calculatedAt: string; expiresAt: string };

export function SharedResult({ token }: { token: string }) {
  const [d, setD] = useState<Shared | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api<Shared>(`/api/shared/${encodeURIComponent(token)}`).then(setD).catch((e) => setError(e.message)); }, [token]);
  if (error) return <div className="mx-auto max-w-md py-10 text-center"><p className="text-[20px] font-extrabold">결과를 열 수 없어요</p><p className="mt-2 text-muted">{error}</p></div>;
  if (!d) return <div className="mx-auto h-64 max-w-md animate-pulse rounded-2xl bg-fill" aria-busy="true"><span className="sr-only">불러오는 중</span></div>;
  const rows: [string, string, string][] = [
    ["예상 판매가", formatWon(d.H), formatWon(d.L)],
    ["철거비", "—", d.demolitionKnown ? `− ${formatWon(d.D)}` : "미확인"],
    ["중개보수", `− ${formatWon(d.M_H)}`, `− ${formatWon(d.M_L)}`],
  ];
  return (
    <div className="mx-auto max-w-md space-y-4 pb-6">
      {d.sample && <SampleBanner />}
      <h1 className="sr-only">공유받은 빈집 비교 결과</h1>
      <AddressPlate big title={d.showAddress ? d.place : d.place.replace(/^부산 /, "")} sub={d.showAddress ? "공유받은 결과" : "부산광역시 (자세한 주소 비공개)"} />
      <section className="fig-card space-y-4 p-5">
        <h2 className="text-[21px] font-bold leading-snug">{d.demolitionKnown ? verdictText(d) : "철거비를 알아야 비교할 수 있어요"}</h2>
        {d.demolitionKnown && <CompareBars b={d} />}
        <table className="w-full text-right text-[14px]">
          <thead><tr className="text-subtle"><th /><th className="py-1 font-medium">그대로</th><th className="font-medium">철거 후</th></tr></thead>
          <tbody>{rows.map(([k, h, l]) => <tr key={k} className="border-t border-line"><th className="py-2.5 text-left font-medium text-muted">{k}</th><td className="tabular">{h}</td><td className="tabular">{l}</td></tr>)}</tbody>
        </table>
        <p className="text-[13px] text-subtle">{d.adjusted ? "보낸 사람이 직접 조정한 금액이에요. " : "공공자료로 계산한 예상값이에요. "}{d.draft && "질문에 답하기 전 값이에요. "}{d.dataIssue && "일부 거래 자료가 빠졌어요. "}세금은 빠져 있어요. {new Date(d.calculatedAt).toLocaleDateString("ko-KR")} 기준</p>
      </section>
      {!d.demolitionKnown && <Notice>철거비가 확인되지 않은 결과예요.</Notice>}
      <Link href="/" className="press flex h-14 items-center justify-center fig-cta text-[16px]">내 집도 비교해 보기</Link>
    </div>
  );
}
