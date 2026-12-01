import type { Metadata } from "next";
import Link from "next/link";
import { PageHead } from "@/components/Prose";

export const metadata: Metadata = { title: "자주 묻는 질문", description: "지원 대상, 데이터 출처, 세금, 개인정보 등 자주 묻는 질문" };

const QA: { q: string; a: React.ReactNode }[] = [
  { q: "어떤 집을 분석할 수 있나요?", a: "부산의 단독·다가구주택이에요. 혼자 소유하고 비어 있는 집이면 금액까지 비교해요. 공동·법인 소유나 사람이 사는 집은 공개 정보만 보여드려요." },
  { q: "집값은 어떻게 계산하나요?", a: "주변 거래, 땅값+건물값, 공시가격을 함께 봐요. 감정평가는 아니에요." },
  { q: "철거비는 어떻게 정하나요?", a: "건물 면적·구조와 차량 진입 여부로 계산해요. 실제 견적은 2~3곳에서 받아 비교하세요." },
  { q: "철거 지원은 어디서 신청하나요?", a: "빈집애(www.binzibe.kr)나 구·군청에서 신청해요. 금액과 조건은 구·군마다 달라요." },
  { q: "내 정보가 업체에 전달되나요?", a: "아니요. 업체에 보내지 않고, 제휴 업체도 없어요." },
];

export default function FaqPage() {
  return (
    <div className="mx-auto max-w-md md:max-w-2xl">
      <PageHead eyebrow="자주 묻는 질문" title="궁금한 점을 모았어요" />
      <div className="fig-card divide-y divide-line px-5">
        {QA.map(({ q, a }) => (
          <details key={q} className="group py-1">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-[17px] font-bold">
              {q}
              <span aria-hidden className="text-[20px] text-subtle transition group-open:rotate-90">›</span>
            </summary>
            <p className="pb-5 text-[15px] leading-relaxed text-muted">{a}</p>
          </details>
        ))}
      </div>
      <p className="mt-8 text-[15px] text-muted">
        계산 방식이 궁금하다면 <Link href="/about" className="font-bold text-brand-strong hover:underline">계산 방법</Link>을 확인해 주세요.
      </p>
    </div>
  );
}
