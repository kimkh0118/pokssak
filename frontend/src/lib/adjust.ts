// 금액 조정 즉시 계산. 서버 engine.scenario·brokerage_cap 과 같은 식이며, 저장하면 서버가 다시 계산한다.
export type Base = { H: number; L: number; D: number; M_H: number; M_L: number; C_H: number; C_L: number; G: number; N_H: number; N_L: number; delta: number };
export type Adjust = { house: number; land: number; demolition: number };

const HOUSING: [number, number, number | null][] = [[5e7, 0.006, 250_000], [2e8, 0.005, 800_000], [9e8, 0.004, null], [12e8, 0.005, null], [15e8, 0.006, null], [Infinity, 0.007, null]];

function houseFee(price: number) {
  const [, rate, cap] = HOUSING.find(([below]) => price < below) ?? HOUSING[5];
  return cap === null ? price * rate : Math.min(price * rate, cap);
}

export function recalc(b: Base, a: Adjust): Base {
  const M_H = houseFee(a.house), M_L = a.land * 0.009;
  const N_H = a.house - M_H - b.C_H, N_L = a.land - a.demolition - M_L - b.C_L + b.G;
  return { ...b, H: a.house, L: a.land, D: a.demolition, M_H, M_L, N_H, N_L, delta: N_L - N_H };
}

/** 3% 안이면 한쪽을 권하지 않는다(결과 화면과 같은 기준) */
export function verdictOf(b: Pick<Base, "N_H" | "N_L" | "delta">): "house" | "land" | "close" {
  if (Math.abs(b.delta) < 0.03 * Math.max(Math.abs(b.N_H), Math.abs(b.N_L), 1)) return "close";
  return b.delta > 0 ? "land" : "house";
}
