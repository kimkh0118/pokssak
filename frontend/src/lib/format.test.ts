import assert from "node:assert/strict";
import test from "node:test";
import { formatAbout, formatWon, manwonToWon, roundWon } from "./format.ts";

test("어림은 표시만 바꾸고 단위를 지킨다", () => {
  assert.equal(formatAbout(474_190_000), "약 4억 7,000만 원");
  assert.equal(formatAbout(21_610_000), "약 2,200만 원");
  assert.equal(formatAbout(9_373_456), "약 940만 원");
  assert.equal(formatAbout(99_960_000), "약 1억 원");
  assert.equal(formatAbout(-21_610_000), "약 -2,200만 원");
  assert.equal(formatAbout(0), "약 0원");
  assert.equal(formatAbout(null), "산정 불가");
  assert.equal(roundWon(1_190_000_000), 1_190_000_000);
});
test("만 원과 억 경계", () => {
  assert.equal(formatWon(99_995_000), "1억 원");
  assert.equal(formatWon(199_996_000), "2억 원");
  assert.equal(formatWon(100_000_000), "1억 원");
  assert.equal(manwonToWon(1.5), 15_000);
});
