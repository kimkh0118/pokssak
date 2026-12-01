import type { Metadata } from "next";
import Link from "next/link";
import { EXCLUDED } from "@/lib/basis";
import { PageHead, Section } from "@/components/Prose";

export const metadata: Metadata = { title: "계산 방법", description: "비교하는 금액, 거래 선정, 빠진 비용, AI가 하는 일" };

export default function AboutPage() {
  return (
    <article className="mx-auto max-w-md md:max-w-2xl">
      <PageHead eyebrow="계산 방법" title={<>이렇게<br />비교해요</>} lead="금액은 공공자료와 정해진 규칙으로 계산해요." />
      <Section title="무엇을 비교하나요">
        <ul>
          <li><strong>그대로 팔기</strong> 예상 집값에서 중개보수를 빼요</li>
          <li><strong>철거 후 팔기</strong> 예상 땅값에서 철거비와 중개보수를 빼요</li>
        </ul>
        <p>{EXCLUDED}는 빠져 있어요. 그래서 실제로 받는 돈이 아니라 세금 전 예상 금액이에요.</p>
        <p>중개보수는 법정 상한으로 계산해요. 주택은 금액에 따라 0.4~0.7%, 토지는 0.9%라서 같은 값이면 토지 쪽이 더 커요.</p>
      </Section>
      <Section title="참고하는 거래">
        <ul>
          <li>같은 동, 최근 12개월</li>
          <li>크기(땅 면적 70~130%)와 지은 해(10년 안)가 비슷한 집</li>
          <li>취소된 거래, 지분 거래, 같은 신고가 겹친 거래는 빼요</li>
          <li>날짜만 다른 같은 조건의 거래는 같은 집인지 알 수 없어 그대로 두고 표시해요</li>
          <li>거래가 적으면 공시가격 등을 함께 써요</li>
        </ul>
      </Section>
      <Section title="집 상태 점수">
        <p>50점에서 시작해 답과 적은 글에 따라 바뀌어요. 상태를 모르면 보정하지 않고 “상태 미확인”으로 표시해요. 점수는 오차 범위가 아니에요.</p>
      </Section>
      <Section title="AI가 하는 일">
        <ul>
          <li><strong>글 분류</strong> 적어 준 글을 정해진 항목으로 나눠요. 점수와 금액은 규칙이 정해요.</li>
          <li><strong>1년 뒤 전망</strong> 서버가 계산한 거래 흐름을 보고 다섯 단계 중 하나를 골라요. 비교 금액에는 쓰지 않고, 맞는지 검증되지 않았어요.</li>
        </ul>
      </Section>
      <Section title="꼭 확인하세요">
        <ul>
          <li>감정평가나 철거 견적이 아니에요.</li>
          <li>팔기 전에 중개사와 철거업체에 확인하세요.</li>
        </ul>
      </Section>
      <div className="border-t border-line pt-8"><Link href="/analyze?mode=live" className="inline-flex h-14 items-center  fig-cta px-6 text-[17px]">내 집 조회하기</Link></div>
    </article>
  );
}
