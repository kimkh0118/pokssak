"use client";

import Link from "next/link";
import { Tip } from "./Tip";
import type { Analysis, Compare } from "@/lib/api";
import { formatWon } from "@/lib/format";
import { OPTION_LABEL, STATUS_LABEL } from "@/lib/labels";

// 결과 첫 카드: 추천이 나오면 추천을, 보류면 '왜 안 나오는지'를 쉬운 말로 + 지금 알 수 있는 참고 숫자를 먼저 보여준다.
// 숫자를 감추는 경우는 소유·점유·대상 범위 같은 권리·대상 문제로 막힌 경우뿐이다.

// 금액을 낼 수 없는 경우: 권리(공동·법인·소유자 불일치), 점유자 거주, 대상 아님(부산 외·공동주택·용도), 건물·필지 범위 불명확
export const LEGAL_KEYS = ["소유 형태", "법인", "소유자가 다름", "임차인", "공동주택", "집합", "부산광역시", "주용도", "범위와 비용을 구분"];

/** 추천 이유 한 줄: 실제 계산에 쓰인 값과 점수 항목에서만 고른다 */
function reasonOf(data: Analysis, close: boolean): string {
  const c = data.result.calc!, b = c.withoutSupport.base;
  if (!c.demolitionKnown) return "철거비를 아직 몰라서 철거비가 얼마인지에 따라 달라져요.";
  if (close) return "차이가 작아서 철거비나 판매가가 조금만 달라져도 바뀔 수 있어요.";
  const items = data.reference.house.condition?.items ?? [];
  if (b.delta > 0) {
    const worst = items.find((i) => i.key === "demand") ?? items.filter((i) => i.pct < 0).sort((x, y) => x.pct - y.pct)[0];
    const why = worst?.key === "demand" ? `주변 집 거래가 ${worst.score === -3 ? "없고" : "적고"}(${worst.evidence}), ` : worst ? `${worst.label} 때문에 집값이 낮아졌고, ` : "";
    return `${why}철거비 ${formatWon(b.D)}을 빼도 땅으로 팔 때 더 남아요.`;
  }
  return b.L <= b.H ? "땅값이 집값보다 높지 않은데 철거비까지 들어요." : `땅값이 ${formatWon(b.L - b.H)} 더 높지만 철거비가 ${formatWon(b.D)} 들어요.`;
}

/** 금액을 막은 이유: 내가 고른 답(또는 공공자료)과 짧은 설명 */
const BLOCK_TEXT: [string, string, string][] = [
  ["소유 형태", "누구 명의인가요? — 공동·기타 소유", "누구 몫이 얼마인지 정해지지 않았어요."],
  ["법인", "법인 명의예요", "세금과 비용이 개인과 달라요."],
  ["소유자가 다름", "건물과 땅의 주인이 달라요", "누가 받을 돈인지 정할 수 없어요."],
  ["임차인", "집이 비어 있나요? — 사람이 살고 있어요", "이사·보증금 문제를 먼저 풀어야 해요."],
  ["범위와 비용을 구분", "건물이나 땅이 여러 개로 잡혀 있어요", "한 건물의 값과 철거비만 따로 나눌 수 없어요. 건물이 여러 채면 주소를 다시 조회해서 골라 주세요."],
];
const ANSWER_KEYS = ["소유 형태", "법인", "소유자가 다름", "임차인"];

export function Verdict({ data }: { data: Analysis }) {
  const r = data.result;
  const elig = data.eligibility;
  const legal = elig.holdReasons.filter((h) => LEGAL_KEYS.some((k) => h.includes(k)));
  const b = r.calc?.withoutSupport.base;

  if (r.status !== "hold") {
    return (
      <section className={`fig-card p-5`} aria-labelledby="status">
        <p className="text-[14px] font-bold"><span className="rounded-full bg-fill px-2.5 py-1">{STATUS_LABEL[r.status]}</span></p>
        <h2 id="status" className="mt-3 text-[24px] font-extrabold leading-snug">
          {r.status === "conditional" ? `${OPTION_LABEL[r.executionRecommendation!]}이 더 남아요` : "두 방법의 차이가 작아서 아직 한쪽을 고르기 어려워요"}
        </h2>
        {b && <p className="mt-2 text-[15px] leading-snug text-muted">{reasonOf(data, r.status !== "conditional")}</p>}
        {b && <FastNote data={data} delta={b.delta} />}
        {b && <Numbers b={b} ranges={r.calc!.withoutSupport.ranges} demolitionKnown={!!r.calc?.demolitionKnown} />}
        <p className="mt-4 text-[13px] text-subtle">예상값이에요. 실제 금액과 다를 수 있어요.</p>
      </section>
    );
  }

  // 권리·대상 문제: 숫자로 판단할 수 없는 경우
  if (legal.length > 0) {
    return (
      <section className="fig-card p-5" aria-labelledby="status">
        <p className="text-[14px] font-bold"><span className="rounded-full bg-fill px-2.5 py-1">금액 비교 불가</span></p>
        <h2 id="status" className="mt-3 text-[24px] font-extrabold leading-snug">아래 이유 때문에 금액을 계산하지 못했어요</h2>
        <ul className="mt-4 space-y-2">
          {legal.map((h) => {
            const t = BLOCK_TEXT.find(([k]) => h.includes(k));
            return <li key={h} className="rounded-[9px] bg-bad-soft px-4 py-3"><b className="block text-[15px] text-bad">{t?.[1] ?? h}</b>{t && <span className="text-[14px] text-muted">{t[2]}</span>}</li>;
          })}
        </ul>
        {legal.some((h) => ANSWER_KEYS.some((k) => h.includes(k))) && <p className="mt-3 text-[14px] text-muted">잘못 골랐다면 답을 바꾸면 바로 계산돼요.</p>}
        <div className="mt-4">
          {legal.some((h) => ANSWER_KEYS.some((k) => h.includes(k)))
            ? <a href="#answers-box" onClick={() => document.getElementById("answers-box")?.setAttribute("open", "")} className="press flex h-12 items-center justify-center fig-cta">질문 답 수정</a>
            : <Link href="/analyze" className="press flex h-12 items-center justify-center fig-cta">주소 다시 조회</Link>}
        </div>
      </section>
    );
  }

  // 예상 가격(중개사 방식) · 예상 철거비로 계산한 결과
  const better = b ? (b.delta > 0 ? "demolish" : b.delta < 0 ? "sell_as_is" : "tie") : null;
  const close = !!b && Math.abs(b.delta) < 0.03 * Math.max(Math.abs(b.N_H), Math.abs(b.N_L), 1); // 3% 안이면 한쪽을 권하지 않는다
  return (
    <section className="fig-card p-5" aria-labelledby="status">
      <p className="text-[14px] font-medium text-subtle">폭싹의 추천</p>
      {b ? (
        <>
          <h2 id="status" className="mt-1 text-[21px] font-bold leading-snug">
            {!r.calc?.demolitionKnown
              ? `철거비가 ${formatWon(Math.max(0, b.D_star))}보다 적게 나오면 철거 후 판매가 더 남아요`
              : close ? <>두 방법이 비슷해요<span className="mt-1 block text-[15px] font-medium text-muted">차이 약 <span className="whitespace-nowrap">{formatWon(Math.abs(b.delta))}</span></span></>
              : <>{better === "demolish" ? "철거 후 판매" : "그대로 판매"}가 <span className="whitespace-nowrap">약 {formatWon(Math.abs(b.delta))}</span> 더 남아요</>}
          </h2>
          <p className="mt-2 text-[15px] leading-snug text-muted">{reasonOf(data, close)}</p>
          <FastNote data={data} delta={b.delta} />
          <Numbers b={b} ranges={r.calc!.withoutSupport.ranges} demolitionKnown={!!r.calc?.demolitionKnown} />
          {r.calc?.demolitionKnown && <Gauge label="수익" left="그대로" right="철거" pos={50 + 50 * Math.max(-1, Math.min(1, b.delta / Math.max(Math.abs(b.N_H), Math.abs(b.N_L), 1)))} />}

        </>
      ) : (
        <h2 id="status" className="mt-1 text-[21px] font-bold leading-snug">주변 거래가 없어서 아직 금액을 계산할 수 없어요</h2>
      )}
      <p className="mt-4 text-[13px] leading-relaxed text-subtle">중개보수를 뺀 예상값이에요(세금 별도)<Tip title="예상값이에요"><p>실제 금액은 공인중개사 상담과 철거 견적으로 확인하세요.</p><p>판매가격·거래 성사·지원금을 보장하지 않아요.</p></Tip></p>
    </section>
  );
}

/** '빨리 팔고 싶어요'를 골랐을 때만: 금액은 바꾸지 않고 철거에 걸리는 시간만 알려준다 */
function FastNote({ data, delta }: { data: Analysis; delta: number }) {
  if (data.answers.direction !== "fast") return null;
  return <p className="mt-2 rounded-[9px] bg-fill px-3.5 py-2.5 text-[14px]"><b>빨리 팔고 싶다면</b> {delta > 0 ? "철거하는 기간만큼 늦어질 수 있어요." : "그대로 팔면 철거를 기다리지 않아도 돼요."}</p>;
}

const rangeText = (p: Compare["ranges"]["N_H"]) => (p && p[0] !== p[1] ? `예상 범위 ${formatWon(p[0])} ~ ${formatWon(p[1])}` : null);

function Numbers({ b, ranges, demolitionKnown }: { ranges: Compare["ranges"]; b: NonNullable<Analysis["result"]["calc"]>["withoutSupport"]["base"]; demolitionKnown: boolean }) {
  const both = demolitionKnown && rangeText(ranges.N_H) && rangeText(ranges.N_L); // 한쪽만 범위가 있으면 비교가 어긋나 보여서 뺀다
  const beforeDemolition = b.L - b.M_L - b.C_L + b.G;
  return (
    <div className="mt-4 grid grid-cols-2 gap-2">
      <div className="rounded-[9px] bg-fill p-3.5">
        <p className="text-[14px] text-subtle">그대로 팔면</p>
        <p className="num-in tabular mt-1 text-[18px] font-extrabold leading-tight">{formatWon(b.N_H)}</p>
        <p className="tabular text-[13px] text-subtle">{both && rangeText(ranges.N_H)}</p>
      </div>
      <div className="rounded-[9px] bg-fill p-3.5">
        <p className="text-[14px] text-subtle">철거 후 팔면</p>
        {demolitionKnown ? (
          <><p className="num-in tabular mt-1 text-[18px] font-extrabold leading-tight">{formatWon(b.N_L)}</p>
          <p className="tabular text-[13px] text-subtle">{both && rangeText(ranges.N_L)}</p></>
        ) : (
          <>
            <p className="num-in tabular mt-1 text-[18px] font-extrabold leading-tight">{formatWon(beforeDemolition)} − 철거비</p>
            <p className="text-[13px] text-subtle">건물 면적을 몰라요</p>
          </>
        )}
      </div>
    </div>
  );
}

// 피그마 '폭싹의 추천' 막대: 실제 계산값(수익)과 질문 답(우선순위)만 그린다
function Gauge({ label, left, right, pos }: { label: string; left: string; right: string; pos: number }) {
  return (
    <div className="mt-2.5 flex items-center gap-2 text-[13px]">
      <span className="w-14 shrink-0 font-medium">{label}:</span>
      <span className="w-9 shrink-0 text-right text-subtle">{left}</span>
      <span className="relative h-2.5 flex-1 rounded-full bg-[#d9d9d9]" role="img" aria-label={`${label} ${left}에서 ${right} 쪽으로 ${Math.round(pos)}%`}>
        <span className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand" style={{ left: `${Math.max(3, Math.min(97, pos))}%` }} />
      </span>
      <span className="w-9 shrink-0 text-subtle">{right}</span>
    </div>
  );
}
