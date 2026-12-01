"use client";

import type { Checks } from "@/lib/api";

const ITEMS: { key: keyof Checks; label: string; options: [string, string][] }[] = [
  { key: "leak", label: "누수·균열", options: [["none", "없음"], ["minor", "조금"], ["severe", "심함"]] },
  { key: "roof", label: "지붕", options: [["normal", "괜찮음"], ["old", "낡음"], ["slate", "슬레이트"]] },
  { key: "repair", label: "수리", options: [["none", "안 함"], ["partial", "일부"], ["full", "전체"]] },
  { key: "environment", label: "주변 환경", options: [["good", "좋음"], ["normal", "보통"], ["bad", "나쁨"]] },
];

/** 네 항목을 모두 골랐는지. null 은 "모름"을 고른 것, 값이 없으면 아직 안 고른 것 */
export const checksDone = (c?: Checks | null) => ITEMS.every((it) => c?.[it.key] !== undefined);

/** 집 상태 체크: 고른 항목은 글보다 우선해 바로 점수가 된다. 모름은 점수에 넣지 않는다 */
export function CheckList({ value, onChange }: { value?: Checks | null; onChange: (v: Checks) => void }) {
  return (
    <div className="space-y-4">
      {ITEMS.map((it) => (
        <div key={it.key} role="group" aria-label={it.label}>
          <span className="mb-1.5 block text-[15px] font-bold">{it.label}</span>
          <div className="grid grid-cols-4 gap-2">
            {[...it.options, [null, "모름"] as [null, string]].map(([v, t]) => {
              const on = value?.[it.key] === v;
              return (
                <button key={t} type="button" aria-pressed={on} onClick={() => onChange({ ...value, [it.key]: v })}
                  className={`press h-11 rounded-[14px] text-[14px] font-semibold ${on ? "bg-brand-soft text-brand-strong ring-2 ring-brand" : "bg-white text-ink ring-1 ring-line"}`}>{t}</button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
