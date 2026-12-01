import { verdictOf, type Base } from "@/lib/compare";
import { formatWon } from "@/lib/format";

export function verdictText(b: Pick<Base, "N_H" | "N_L" | "delta">) {
  const v = verdictOf(b);
  return v === "close" ? "두 방법이 비슷해요" : `${v === "land" ? "철거 후 판매" : "그대로 판매"}가 약 ${formatWon(Math.abs(b.delta))} 더 남아요`;
}

/** 두 방법으로 손에 남는 돈을 같은 자로 나란히 */
export function CompareBars({ b, notes }: { b: Pick<Base, "N_H" | "N_L" | "delta">; notes?: [string, string] }) {
  const max = Math.max(b.N_H, b.N_L, 1), v = verdictOf(b);
  return (
    <span className="block space-y-3">
      {([["그대로 팔면", b.N_H, "house", "bg-sign"], ["철거 후 팔면", b.N_L, "land", "bg-brand"]] as const).map(([label, n, k, c], i) => (
        <span key={k} className="block">
          <span className="flex items-baseline justify-between gap-3 text-[14px]">
            <span className={v === k ? "font-bold" : "text-muted"}>{label}</span><b className="tabular text-[16px]">{formatWon(n)}</b>
          </span>
          <span aria-hidden className="mt-1 block h-3 rounded-full bg-fill"><span className={`block h-3 rounded-full transition-[width] duration-200 ${c} ${v !== k && v !== "close" ? "opacity-40" : ""}`} style={{ width: `${Math.max(0, (n / max) * 100)}%` }} /></span>
          {notes && <span className="tabular mt-1 block text-[13px] text-subtle">{notes[i]}</span>}
        </span>
      ))}
    </span>
  );
}
