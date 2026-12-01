import { HomeSign } from "@/components/HomeSign";
import { GuestHint } from "@/components/GuestHint";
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
  ["M4 11 12 4l8 7M6 10v9h12v-9M9 14h6M9 16.5h6", "집값·땅값", "주변 거래로 예상해요"],
  ["M4 17h9a2 2 0 0 1 0 4H4a2 2 0 0 1 0-4ZM3.5 17v-6H8l3 3v3M9 12l4.5-8.5L20 8M20 8l1.8 4.2c-1.2 1.8-3.2 2-4.8 1L20 8Z", "철거비", "건물 크기와 구조로 예상해요"],
  ["M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5h4", "동네 알림", "근처 집이 팔리거나 가격이 바뀌면 알려드려요"],
];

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

      <section aria-label="폭싹이 알려주는 것">
        <ul className="fig-card divide-y divide-line px-5">
          {FEATURES.map(([icon, t, d]) => (
            <li key={t} className="flex min-h-[72px] items-center gap-4">
              <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-fill"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#b3462f" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={icon} /></svg></span>
              <span><b className="block text-[16px]">{t}</b><span className="text-[14px] text-subtle">{d}</span></span>
            </li>
          ))}
        </ul>
        <GuestHint />
      </section>
    </div>
  );
}
