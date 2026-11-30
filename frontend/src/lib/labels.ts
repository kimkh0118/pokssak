// 화면 표시용 한국어 이름
export const KIND_LABEL: Record<string, string> = {
  consult: "상담·견적 입력",
  public: "공공자료",
  assumption: "사용자 가정",
  unknown: "미확인",
  none: "적용 없음 확인",
  rule: "공식 요율",
  public_api: "공공자료",
  sample: "예시 데이터",
};
export const STATUS_LABEL = { conditional: "조건부 추천", uncertain: "우열 불확실", hold: "추천 보류" } as const;
export const OPTION_LABEL: Record<string, string> = { sell_as_is: "현 상태 판매", demolish: "철거 후 토지 판매", tie: "동률", mixed: "점검마다 다름" };
export const ERROR_LABEL: Record<string, string> = {
  not_configured: "인증키 미설정", auth: "인증 오류", rate_limit: "호출 제한 초과", no_result: "조회 결과 없음",
  invalid_request: "요청값 오류", upstream: "기관 서버 일시 오류", network: "네트워크 오류", parse: "응답 해석 오류",
};
export const COST_PARTS = { tax: "세금", holding: "보유·관리비", finance: "금융비", cleanup: "정리비", other: "기타" } as const;
export const QUOTE_ITEMS = {
  demolition: "철거 공사", waste: "폐기물 처리", equipment: "장비·운반", asbestos: "석면 관련",
  admin: "부대 업무(멸실신고 등)", vat: "부가세", cleanup: "별도 정리 비용",
} as const;

export const QUESTIONS = {
  ownership: {
    title: "해당 주택과 토지는 어떤 소유 형태인가요?",
    hint: "건물과 땅 모두요.",
    options: { single: "단독 소유", joint: "공동 소유", other: "기타·잘 모르겠어요" },
  },
  usage: { title: "현재 집의 사용 상태", options: { vacant: "완전히 비어 있어요", storage: "짐·가구가 있어요", occupied: "사람이 살고 있어요", unknown: "잘 모르겠어요" } },
  direction: { title: "우선하는 방향", options: { recovery: "늦어도 더 받고 싶어요", fast: "빨리 팔고 싶어요", undecided: "아직 모르겠어요" } },
  condition: { title: "건물의 실제 상태는 어떤가요?", options: { usable: "괜찮아요", old: "낡았어요", severe: "아주 심해요", unknown: "잘 모르겠어요" } },
  access: { title: "집 앞까지 공사차량이 진입할 수 있나요?", options: { good: "잘 들어와요", narrow: "들어오지만 좁아요", none: "못 들어와요", unknown: "잘 모르겠어요" } },
} as const;
