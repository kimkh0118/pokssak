import { HomeSign } from "@/components/HomeSign";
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

// 폭싹이 알려주는 것(순서가 아니라 기능 목록)
const FEATURES = [
  ["M4 11 12 4l8 7M6 10v9h12v-9M9 14h6M9 16.5h6", "집값·땅값"],
  ["M4 17h9a2 2 0 0 1 0 4H4a2 2 0 0 1 0-4ZM3.5 17v-6H8l3 3v3M9 12l4.5-8.5L20 8M20 8l1.8 4.2c-1.2 1.8-3.2 2-4.8 1L20 8Z", "철거비"],
  ["M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5h4", "가격 알림"],
];

export default async function Home() {
  const up = await backendUp();
  return (
    <div className="mx-auto max-w-md space-y-7">
      <section className="pt-2">
        <h1 className="mt-1 text-[34px] font-semibold leading-[1.2] text-black">
          그대로 팔까,<br />철거하고 팔까?
        </h1>
        <p className="mt-2 text-[15px] text-muted">주소만 넣으면 어느 쪽이 더 남는지 알려드려요.</p>
        <div className="mt-5"><HomeSign /></div>
        {!up && <p className="mt-2 text-[14px] font-bold text-bad">서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.</p>}
      </section>

      <HomeWatchlist />

      <section aria-label="폭싹이 알려주는 것">
        <ul className="grid grid-cols-3 gap-2">
          {FEATURES.map(([icon, t]) => (
            <li key={t} className="fig-card flex flex-col items-center gap-2 px-1 py-4 text-center">
              <svg aria-hidden width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#8b2d2b" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={icon} /></svg>
              <b className="text-[15px]">{t}</b>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-center text-[14px] text-subtle">로그인 없이 1번 무료 · 로그인하면 하루 10번</p>
      </section>
    </div>
  );
}
