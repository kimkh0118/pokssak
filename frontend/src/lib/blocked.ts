import type { Answers } from "./api";

/** 금액 비교를 막는 답과 이유(서버 eligibility.py·assets.LEGAL 과 같은 조건). 질문·답 수정·결과 화면이 같은 문구를 쓴다 */
export const BLOCK = {
  ownership: "팔거나 철거하려면 소유자 모두의 동의가 필요해서 비교할 수 없어요.",
  corporate: "법인은 세금과 비용이 개인과 달라서 비교할 수 없어요.",
  ownerMismatch: "건물과 땅의 주인이 달라서 비교할 수 없어요.",
  usage: "사는 사람의 이사·보증금 문제가 먼저라 비교할 수 없어요.",
};

export function blockedBy(a: Partial<Answers>): Partial<typeof BLOCK> {
  return {
    ...(a.ownership === "joint" && { ownership: BLOCK.ownership }),
    ...(a.corporate && { corporate: BLOCK.corporate }),
    ...(a.ownerMismatch && { ownerMismatch: BLOCK.ownerMismatch }),
    ...(a.usage === "occupied" && { usage: BLOCK.usage }),
  };
}
