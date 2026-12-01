import { HomeSign } from "@/components/HomeSign";
import { GuestHint } from "@/components/GuestHint";
import { TrustStory } from "@/components/TrustStory";
import { HomeWatchlist } from "@/components/HomeWatchlist";

export const dynamic = "force-dynamic";
const BACKEND_URL = process.env.BACKEND_URL || "http://localhost:8000";

async function backendUp(): Promise<boolean> {
  try {
    return (await fetch(`${BACKEND_URL}/api/status`, { cache: "no-store" })).ok;
  } catch {
    return false;
  }
}

export default async function Home() {
  const up = await backendUp();
  return (
    <div className="mx-auto max-w-md space-y-7">
      <section className="pt-2">
        <h1 className="mt-1 text-[30px] font-bold leading-[1.3] tracking-tight text-ink">
          그대로 팔까,<br />철거하고 팔까?
        </h1>
        <p className="mt-2 text-[15px] text-muted">주소만 넣으면 어느 쪽이 더 남는지 알려드려요.</p>
        <div className="mt-5"><HomeSign /></div>
        {!up && <p className="mt-2 text-[14px] font-bold text-bad">서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.</p>}
      </section>

      <HomeWatchlist />

      <section>
        <TrustStory />
        <GuestHint />
      </section>
    </div>
  );
}
