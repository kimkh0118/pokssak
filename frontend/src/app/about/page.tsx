import type { Metadata } from "next";
import Link from "next/link";
import { PageHead, Section } from "@/components/Prose";

export const metadata: Metadata = { title: "계산 방법", description: "예상 회수액, 추가비용 기준, 철거비 손익분기점, 추천 규칙" };

export default function AboutPage() {
  return (
    <article className="mx-auto max-w-md">
      <PageHead eyebrow="계산 방법" title={<>이렇게<br />비교해요</>} lead="AI는 적어 준 글에서 집 상태만 골라내요." />
      <Section title="무엇을 비교하나요">
        <ul>
          <li><strong>그대로 팔기</strong> 예상 집값에서 중개보수를 빼요</li>
          <li><strong>철거 후 팔기</strong> 예상 땅값에서 철거비와 중개보수를 빼요</li>
        </ul>
        <p>세금, 관리비, 대출 정산은 빠져 있어요.</p>
      </Section>
      <Section title="참고하는 거래">
        <ul>
          <li>같은 동, 최근 12개월</li>
          <li>크기와 지은 해가 비슷한 집</li>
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
