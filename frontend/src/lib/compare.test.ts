import { test } from "node:test";
import assert from "node:assert/strict";
import { recommend, verdictOf } from "./compare.ts";

const b = (N_H: number, N_L: number) => ({ N_H, N_L, delta: N_L - N_H });
const sure = { weak: false, demolitionKnown: true };

test("철거비를 바꾸면 추천이 차이 3%를 기준으로 바뀐다", () => {
  assert.equal(recommend(b(6.47e8, 8.88e8), sure), "land");
  assert.equal(recommend(b(6.47e8, 6.57e8), sure), null); // 1.5% 차이: 비슷
  assert.equal(recommend(b(6.47e8, 5.95e8), sure), "house");
});

test("참고용이거나 철거비를 모르면 어느 화면에서도 추천하지 않는다", () => {
  assert.equal(recommend(b(6.47e8, 8.88e8), { weak: true, demolitionKnown: true }), null);
  assert.equal(recommend(b(6.47e8, 8.88e8), { weak: false, demolitionKnown: false }), null);
  assert.equal(verdictOf(b(6.47e8, 8.88e8)), "land"); // 문장은 '지금 자료로는'으로 그대로 보여 준다
});
