"use client";

import type { Checks } from "@/lib/api";

const ITEMS: { key: keyof Checks; label: string; options: [string, string][] }[] = [
  { key: "leak", label: "누수·균열", options: [["none", "없음"], ["minor", "조금"], ["severe", "심함"]] },
  { key: "roof", label: "지붕", options: [["normal", "괜찮음"], ["old", "낡음"], ["slate", "슬레이트"]] },
  { key: "repair", label: "수리", options: [["none", "안 함"], ["partial", "일부"], ["full", "전체"]] },
  { key: "environment", label: "주변 환경", options: [["good", "좋음"], ["normal", "보통"], ["bad", "나쁨"]] },
];

/** 집 상태 체크(선택): 고른 항목은 글보다 우선해 바로 점수가 된다. 다시 누르면 해제 */
export function CheckList({ value, onChange }: { value?: Checks | null; onChange: (v: Checks) => void }) {
  return (
    <div className="space-y-4">
      {ITEMS.map((it) => (
        <div key={it.key} role="group" aria-label={it.label}>
          <span className="mb-1.5 block text-[15px] font-bold">{it.label}</span>
          <div className="grid grid-cols-3 gap-2">
            {it.options.map(([v, t]) => {
              const on = value?.[it.key] === v;
              return (
                <button key={v} type="button" aria-pressed={on} onClick={() => onChange({ ...value, [it.key]: on ? null : v })}
                  className={`press h-11 rounded-[9px] text-[14px] font-semibold ${on ? "bg-white text-brand-strong ring-2 ring-brand shadow-[2px_2px_8px_rgba(0,0,0,.18)]" : "bg-white text-black shadow-[2px_2px_8px_rgba(0,0,0,.18)]"}`}>{t}</button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
