// 처리 방법별 할 일(서버 assets.STEPS 와 같은 키·순서)
export type Plan = "house" | "land";
export type Progress = { nickname: string | null; plan: Plan | null; done: string[] };
type Step = { key: string; title: string; hint: string; tab?: "broker" | "demolish" };

export const PLAN_LABEL: Record<Plan, string> = { house: "그대로 팔기", land: "철거 후 팔기" };
export const STEPS: Record<Plan, Step[]> = {
  house: [
    { key: "registry", title: "등기부등본 확인", hint: "건물과 땅 주인, 빚이 있는지 봐요" },
    { key: "tidy", title: "짐 정리", hint: "남은 짐과 공과금을 정리해요" },
    { key: "broker", title: "중개사에 내놓기", hint: "동네 공인중개사를 찾아봐요", tab: "broker" },
    { key: "contract", title: "계약하고 잔금 받기", hint: "세금은 세무서나 세무사에게 확인해요" },
  ],
  land: [
    { key: "registry", title: "등기부등본 확인", hint: "건물과 땅 주인, 빚이 있는지 봐요" },
    { key: "support", title: "철거 지원금 확인", hint: "공사 전에 구청에 먼저 물어봐요", tab: "demolish" },
    { key: "quote", title: "철거 견적 받기", hint: "두 곳 이상 비교해 보세요", tab: "demolish" },
    { key: "work", title: "철거 허가·공사", hint: "구청 절차를 확인하고 진행해요" },
    { key: "report", title: "멸실 신고와 등기", hint: "건물이 없어진 것을 신고해요" },
    { key: "broker", title: "땅 내놓기", hint: "동네 공인중개사를 찾아봐요", tab: "broker" },
  ],
};

export function summary(p: Progress) {
  if (!p.plan) return null;
  const steps = STEPS[p.plan], done = steps.filter((s) => p.done.includes(s.key)).length;
  return { done, total: steps.length, next: steps.find((s) => !p.done.includes(s.key)) ?? null };
}
