import type { Metadata } from "next";
import Link from "next/link";
import { Formula, PageHead, Section } from "@/components/Prose";

export const metadata: Metadata = { title: "계산 방법", description: "예상 회수액, 추가비용 기준, 철거비 손익분기점, 추천 규칙" };

export default function AboutPage() {
  return (
    <article className="mx-auto max-w-md">
      <PageHead eyebrow="계산 방법" title={<>정해진 규칙으로<br />계산해요</>} lead="AI는 적어 준 글에서 집 상태만 골라내요." />
      <Section title="남는 돈">
        <Formula>그대로 = 집값 − 중개보수</Formula>
        <Formula>철거 후 = 땅값 − 철거비 − 중개보수</Formula>
        <p>세금, 관리비, 대출 정산은 빠져 있어요.</p>
      </Section>
      <Section title="철거비 손익 기준">
        <Formula>(땅값 − 땅 중개보수) − (집값 − 집 중개보수)</Formula>
        <p>실제 철거비가 이보다 적으면 철거가 이득이에요.</p>
      </Section>
      <Section title="참고하는 거래">
        <ul>
          <li>같은 동, 최근 12개월</li>
          <li>면적 70~130%, 건축연도 10년 이내</li>
          <li>㎡당 가격의 가운데 값을 써요</li>
          <li>거래가 적으면 공시가격 등을 함께 써요</li>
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
