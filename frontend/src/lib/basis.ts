// 결론의 조건을 한곳에서 관리(추천 카드·내 자산·계산 방법이 같은 말을 쓰게). 코드는 서버 analyses.basis 와 같다
export type Basis = { weak: boolean; notes: string[]; houseUsed: number; landUsed: number };

export const EXCLUDED = "세금, 대출, 짐 정리비, 보유비, 중개보수 부가세";
export const NET_LABEL = "세금 전 예상 금액";

/** 카드에 항상 보이는 짧은 조건 */
export function conditions(b: Basis): string[] {
  const has = (k: string) => b.notes.includes(k);
  return [
    has("house_few") ? `비교한 집 ${b.houseUsed}건${has("house_repeat") ? "(같은 집일 수 있음)" : ""}` : has("house_repeat") ? "같은 집일 수 있는 거래 포함" : null,
    has("land_few") ? `비교한 땅 ${b.landUsed}건` : null,
    has("state_unknown") ? "집 상태 미확인, 기본값 적용" : null,
    has("data_issue") ? "일부 자료 빠짐" : null,
    has("whole_property") ? "부동산 전체 기준, 내 몫 아님" : null,
    "세금·대출·정리비 제외",
  ].filter((x): x is string => !!x);
}

/** 펼쳤을 때의 설명 */
export function details(b: Basis): string[] {
  const t: Record<string, string> = {
    house_few: "크기와 지은 해가 비슷한 집 거래가 3건보다 적어요.",
    house_repeat: "가격·면적·지은 해·가려진 번지가 모두 같고 날짜만 다른 거래가 있어요. 같은 집인지 확인할 수 없어 합치거나 빼지 않았어요.",
    land_few: "비슷한 땅 거래가 3건보다 적어 공시지가 등을 함께 썼어요.",
    methods_apart: "거래·땅값·공시가격으로 각각 계산한 값의 차이가 커요.",
    data_issue: "기관 자료를 다 받지 못했어요.",
    state_unknown: "집 상태를 몰라 상태 보정 없이 계산했어요. 실제 상태가 나쁘면 집값이 낮아질 수 있어요.",
    sensitive: "집값·땅값·철거비가 10%씩 달라지는 경우를 계산해 보면 결론이 바뀔 수 있어요.",
    whole_property: "명의를 나눈 개인 몫은 계산하지 않았어요. 팔거나 철거하려면 소유자 모두의 동의를 확인하세요.",
  };
  return [...b.notes.map((n) => t[n]).filter(Boolean), "철거비는 건물 크기와 구조로 어림한 값이고 견적이 아니에요.", `${EXCLUDED}는 빠져 있어요. 중개보수는 법정 상한으로 계산했어요(주택과 토지는 상한이 달라요).`];
}
