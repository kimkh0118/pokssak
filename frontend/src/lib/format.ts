// 금액·면적·기간 표시. 계산은 백엔드에서 원·㎡ 단위로 한다.

export const WON_PER_MANWON = 10_000;
export const SQM_PER_PYEONG = 400 / 121; // 1평 = 400/121 ㎡ ≈ 3.305785㎡

export const manwonToWon = (manwon: number): number => Math.round(manwon * WON_PER_MANWON);
export const wonToManwon = (won: number): number => won / WON_PER_MANWON;
export const pyeongToSqm = (pyeong: number): number => pyeong * SQM_PER_PYEONG;
export const sqmToPyeong = (sqm: number): number => sqm / SQM_PER_PYEONG;
/** ㎡당 단가 → 평당 단가 */
export const perSqmToPerPyeong = (wonPerSqm: number): number => wonPerSqm * SQM_PER_PYEONG;
export const perPyeongToPerSqm = (wonPerPyeong: number): number => wonPerPyeong / SQM_PER_PYEONG;

/** 금액을 "3억 4,000만 원" 형태로 표시 */
export function formatWon(won: number | null | undefined, opts: { signed?: boolean } = {}): string {
  if (won === null || won === undefined || !Number.isFinite(won)) return "산정 불가";
  const sign = won < 0 ? "-" : opts.signed && won > 0 ? "+" : "";
  const raw = Math.abs(Math.round(won));
  const abs = raw >= 10_000 ? Math.round(raw / 10_000) * 10_000 : raw; // 만 원으로 먼저 맞춰 "10,000만 원"이 생기지 않게
  const eok = Math.floor(abs / 100_000_000);
  const man = Math.round((abs % 100_000_000) / 10_000);
  if (eok === 0 && man === 0) return abs === 0 ? "0원" : `${sign}${abs.toLocaleString("ko-KR")}원`;
  const parts: string[] = [];
  if (eok > 0) parts.push(`${eok.toLocaleString("ko-KR")}억`);
  if (man > 0) parts.push(`${man.toLocaleString("ko-KR")}만`);
  return `${sign}${parts.join(" ")} 원`;
}

/** 예상값 표시용: 계산값은 그대로 두고 화면에서만 어림한다(1억 이상 1,000만 단위, 1,000만 이상 100만 단위, 그 아래 10만 단위) */
export function roundWon(won: number): number {
  const a = Math.abs(won), unit = a >= 1e8 ? 1e7 : a >= 1e7 ? 1e6 : 1e5;
  return Math.round(won / unit) * unit;
}
export function formatAbout(won: number | null | undefined): string {
  if (won === null || won === undefined || !Number.isFinite(won)) return formatWon(won);
  return `약 ${formatWon(roundWon(won))}`;
}

export function formatArea(sqm: number | null | undefined): string {
  if (sqm === null || sqm === undefined || !Number.isFinite(sqm)) return "정보 없음";
  return `${sqm.toLocaleString("ko-KR", { maximumFractionDigits: 2 })}㎡ (약 ${sqmToPyeong(sqm).toLocaleString("ko-KR", { maximumFractionDigits: 1 })}평)`;
}

export function formatMonths(m: number | null | undefined): string {
  if (m === null || m === undefined || !Number.isFinite(m)) return "산정 불가";
  if (m < 12) return `약 ${m}개월`;
  const y = Math.floor(m / 12);
  const r = m % 12;
  return r === 0 ? `약 ${y}년` : `약 ${y}년 ${r}개월`;
}
