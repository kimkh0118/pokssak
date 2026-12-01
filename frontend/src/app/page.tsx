import Link from "next/link";
import { HomeSign } from "@/components/HomeSign";
import { GuestHint } from "@/components/GuestHint";
import { TrustStory } from "@/components/TrustStory";
import { HomeWatchlist } from "@/components/HomeWatchlist";

export const dynamic = "force-dynamic";
const BACKEND_URL = process.env.BACKEND_URL || "http://localhost:8000";

async function backendUp(): Promise<boolean> {
  try {
    return (await fetch(`${BACKEND_URL}/api/status`, { cache: "no-store", signal: AbortSignal.timeout(2500) })).ok;
  } catch (e) {
    return (e as Error).name === "TimeoutError"; // 느린 것과 끊긴 것을 구분하고, 느린 서버 때문에 홈이 늦게 열리지 않게
  }
}

export default async function Home() {
  const up = await backendUp();
  return (
    <div className="mx-auto max-w-md space-y-7 md:max-w-2xl lg:grid lg:max-w-none lg:grid-cols-2 lg:items-start lg:gap-x-12 lg:gap-y-8 lg:space-y-0 lg:pt-6">
      <div className="space-y-7">
      <section className="pt-2">
        <h1 className="mt-1 text-[30px] font-bold leading-[1.3] tracking-tight text-ink">
          그대로 팔까,<br />철거하고 팔까?
        </h1>
        <p className="mt-2 text-[15px] text-muted">주소만 넣으면 어느 쪽이 더 높은지 알려드려요.</p>
        <div className="mt-5"><HomeSign /></div>
        {!up && <p className="mt-2 text-[14px] font-bold text-bad">서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.</p>}
      </section>

      <HomeWatchlist />
      </div>

      <section>
        <TrustStory />
        <Link href="/about" className="press mt-3 flex min-h-12 items-center justify-center text-[15px] font-bold text-muted">계산 기준 보기 ›</Link>
        <GuestHint />
      </section>
    </div>
  );
}
