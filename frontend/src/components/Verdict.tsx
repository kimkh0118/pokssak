"use client";

import Link from "next/link";
import type { Analysis } from "@/lib/api";
import { CompareBars, verdictText } from "./CompareBars";
import { conditions, details, NET_LABEL } from "@/lib/basis";
import { formatAbout } from "@/lib/format";
import { OPTION_LABEL, STATUS_LABEL } from "@/lib/labels";

// 결과 첫 카드: 추천이 나오면 추천을, 보류면 '왜 안 나오는지'를 쉬운 말로 + 지금 알 수 있는 참고 숫자를 먼저 보여준다.
// 숫자를 감추는 경우는 소유·점유·대상 범위 같은 권리·대상 문제로 막힌 경우뿐이다.

// 금액을 낼 수 없는 경우: 권리(법인·소유자 불일치), 점유자 거주, 대상 아님(부산 외·공동주택·용도), 건물·필지 범위 불명확
export const LEGAL_KEYS = ["공동소유", "법인", "소유자가 다름", "임차인", "공동주택", "집합", "부산광역시", "주용도", "범위와 비용을 구분", "건축물대장에 등록", "건축물대장을 불러오지"];

/** 금액을 막은 이유: 내가 고른 답(또는 공공자료)과 짧은 설명 */
const BLOCK_TEXT: [string, string, string][] = [
  ["공동소유", "공동 소유예요", "팔거나 철거하려면 소유자 모두의 동의가 필요해서, 혼자 정하는 비교는 할 수 없어요."],
  ["법인", "법인 명의예요", "세금과 비용이 개인과 달라요."],
  ["소유자가 다름", "건물과 땅의 주인이 달라요", "누가 받을 돈인지 정할 수 없어요."],
  ["임차인", "집이 비어 있나요? — 사람이 살고 있어요", "이사·보증금 문제를 먼저 풀어야 해요."],
  ["건축물대장에 등록", "건축물대장에 등록된 건물이 없어요", "건물 넓이와 지은 해를 몰라 계산할 수 없어요. 구청 건축과에서 확인해 주세요."],
  ["건축물대장을 불러오지", "건축물대장을 불러오지 못했어요", "기관 서버가 응답하지 않았어요. 잠시 뒤 다시 조회해 주세요."],
  ["범위와 비용을 구분", "건물이나 땅이 여러 개로 잡혀 있어요", "한 건물의 값과 철거비만 따로 나눌 수 없어요. 건물이 여러 채면 주소를 다시 조회해서 골라 주세요."],
];
const ANSWER_KEYS = ["공동소유", "법인", "소유자가 다름", "임차인"];

export function Verdict({ data }: { data: Analysis }) {
  const r = data.result;
  const elig = data.eligibility;
  const legal = elig.holdReasons.filter((h) => LEGAL_KEYS.some((k) => h.includes(k)));
  const b = r.calc?.withoutSupport.base;

  if (r.status !== "hold") {
    return (
      <section className={`fig-card p-5`} aria-labelledby="status">
        <p className="text-[14px] font-bold"><span className="rounded-full bg-fill px-2.5 py-1">{STATUS_LABEL[r.status]}</span></p>
        <h2 id="status" className="mt-3 text-[24px] font-bold leading-snug">
          {r.status === "conditional" ? `${OPTION_LABEL[r.executionRecommendation!]} 쪽이 더 높아요` : "두 방법의 차이가 작아서 아직 한쪽을 고르기 어려워요"}
        </h2>
        {b && <Numbers b={b} demolitionKnown={!!r.calc?.demolitionKnown} />}
        <Conditions data={data} />
      </section>
    );
  }

  // 권리·대상 문제: 숫자로 판단할 수 없는 경우
  if (legal.length > 0) {
    return (
      <section className="fig-card p-5" aria-labelledby="status">
        <p className="text-[14px] font-bold"><span className="rounded-full bg-fill px-2.5 py-1">금액 비교 불가</span></p>
        <h2 id="status" className="mt-3 text-[24px] font-bold leading-snug">아래 이유 때문에 금액을 계산하지 못했어요</h2>
        <ul className="mt-4 space-y-2">
          {legal.map((h) => {
            const t = BLOCK_TEXT.find(([k]) => h.includes(k));
            return <li key={h} className="rounded-[14px] bg-bad-soft px-4 py-3"><b className="block text-[15px] text-bad">{t?.[1] ?? h}</b>{t && <span className="text-[14px] text-muted">{t[2]}</span>}</li>;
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

  const known = !!r.calc?.demolitionKnown, weak = data.basis?.weak ?? true;
  return (
    <section className="fig-card p-5" aria-labelledby="status">
      {b ? (
        <>
          {weak && <p className="mb-2 text-[15px] font-bold text-warn">참고용 비교</p>}
          <h2 id="status" className="text-[22px] font-bold leading-snug">
            {known ? verdictText(b, weak) : `철거비가 ${formatAbout(Math.max(0, b.D_star))}보다 적으면 철거 후 판매가 더 높아요`}
          </h2>
          <Numbers b={b} demolitionKnown={known} />
          <Conditions data={data} />
        </>
      ) : (
        <h2 id="status" className="mt-1 text-[21px] font-bold leading-snug">주변 거래가 없어서 아직 금액을 계산할 수 없어요</h2>
      )}
    </section>
  );
}

/** 결론의 조건: 핵심은 항상 보이고 자세한 말만 접는다 */
function Conditions({ data }: { data: Analysis }) {
  const b = data.basis;
  if (!b) return null;
  return (
    <div className="mt-5 border-t border-line pt-4">
      <ul className="flex flex-wrap gap-2" aria-label="이 결과의 조건">
        {conditions(b).map((t, i, all) => <li key={t} className={`rounded-full px-3 py-1.5 text-[14px] font-semibold ${i < all.length - 1 ? "bg-warn-soft text-warn" : "bg-fill text-muted"}`}>{t}</li>)}
      </ul>
      <details className="group mt-1">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 text-[15px] font-bold text-muted">조건 자세히<span aria-hidden className="transition-transform group-open:rotate-90">›</span></summary>
        <ul className="list-disc space-y-1.5 pl-5 text-[15px] text-muted">{details(b).map((t) => <li key={t}>{t}</li>)}</ul>
      </details>
    </div>
  );
}

function Numbers({ b, demolitionKnown }: { b: NonNullable<Analysis["result"]["calc"]>["withoutSupport"]["base"]; demolitionKnown: boolean }) {
  if (demolitionKnown) {
    return (
      <div className="mt-5">
        <p className="mb-3 text-[15px] text-muted">{NET_LABEL}</p>
        <CompareBars b={b} />
      </div>
    );
  }
  return (
    <div className="mt-4 grid grid-cols-2 gap-2">
      <div className="rounded-[14px] bg-fill p-3.5">
        <p className="text-[14px] text-subtle">그대로 팔면</p>
        <p className="num-in tabular mt-1 text-[18px] font-bold leading-tight">{formatAbout(b.N_H)}</p>
      </div>
      <div className="rounded-[14px] bg-fill p-3.5">
        <p className="text-[14px] text-subtle">철거 후 팔면</p>
        <p className="num-in tabular mt-1 text-[18px] font-bold leading-tight">{formatAbout(b.L - b.M_L - b.C_L + b.G)} − 철거비</p>
        <p className="text-[14px] text-subtle">건물 면적을 몰라요</p>
      </div>
    </div>
  );
}
