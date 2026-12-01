import { verdictOf, type Base } from "@/lib/compare";
import { formatAbout } from "@/lib/format";

/** 근거가 약하면 단정하지 않는다 */
export function verdictText(b: Pick<Base, "N_H" | "N_L" | "delta">, weak = false) {
  const v = verdictOf(b);
  if (v === "close") return "두 방법이 비슷해요";
  const who = v === "land" ? "철거 후 판매" : "그대로 판매", d = formatAbout(Math.abs(b.delta));
  return weak ? `지금 자료로는 ${who}가 ${d} 높게 나왔어요` : `${who}가 ${d} 더 높아요`;
}

/** 두 방법의 세금 전 예상 금액을 같은 자로 나란히 */
export function CompareBars({ b }: { b: Pick<Base, "N_H" | "N_L" | "delta"> }) {
  const max = Math.max(b.N_H, b.N_L, 1), v = verdictOf(b);
  return (
    <span className="block space-y-3">
      {([["그대로 팔면", b.N_H, "house", "bg-sign"], ["철거 후 팔면", b.N_L, "land", "bg-brand"]] as const).map(([label, n, k, c]) => (
        <span key={k} className="block">
          <span className="flex items-baseline justify-between gap-3 text-[15px]">
            <span className={v === k ? "font-bold" : "text-muted"}>{label}</span><b className="tabular text-[17px]">{formatAbout(n)}</b>
          </span>
          <span aria-hidden className="mt-1 block h-3 rounded-full bg-fill"><span className={`block h-3 rounded-full transition-[width] duration-200 ${c} ${v !== k && v !== "close" ? "opacity-40" : ""}`} style={{ width: `${Math.max(0, (n / max) * 100)}%` }} /></span>
        </span>
      ))}
    </span>
  );
}
