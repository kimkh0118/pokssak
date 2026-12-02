// 두 방법 비교
export type Base = { H: number; L: number; D: number; M_H: number; M_L: number; C_H: number; C_L: number; G: number; N_H: number; N_L: number; delta: number };

/** 화면 어디서나 같은 추천: 철거비를 알고, 근거가 충분하고(참고용이 아님), 차이가 3% 넘을 때만 한쪽을 권한다 */
export function recommend(b: Pick<Base, "N_H" | "N_L" | "delta"> | null | undefined, opts: { weak: boolean; demolitionKnown: boolean }): "house" | "land" | null {
  if (!b || opts.weak || !opts.demolitionKnown) return null;
  const v = verdictOf(b);
  return v === "close" ? null : v;
}

/** 3% 안이면 한쪽을 권하지 않는다(결과 화면과 같은 기준) */
export function verdictOf(b: Pick<Base, "N_H" | "N_L" | "delta">): "house" | "land" | "close" {
  if (Math.abs(b.delta) < 0.03 * Math.max(Math.abs(b.N_H), Math.abs(b.N_L), 1)) return "close";
  return b.delta > 0 ? "land" : "house";
}
