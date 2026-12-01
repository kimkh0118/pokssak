"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api, type User } from "@/lib/api";
import { Notice } from "./ui";
import { NotifyBanner } from "./NotifyPrime";

type Item = { id: string; event?: string; link?: string | null; watch_id?: string | null; title: string; body: string; created_at: string; read_at: string | null };

/** 서버 문구(pricewatch.py): "[주소] 그대로 팔 때 A → B (-13.4%) · … · 주변 거래 4건 기준" */
function parse(body: string) {
  const place = body.match(/^\[(.*?)\] /)?.[1];
  const rows = [...body.matchAll(/(그대로 팔 때|철거 후 땅|개별주택가격) (.+?) → (.+?) \(([+-][\d.]+)%\)/g)].map(([, label, from, to, p]) => ({ label: label === "개별주택가격" ? "공시가격" : label, from, to, pct: Number(p) }));
  return { place: place?.replace(/^부산광역시 /, "").replace(/ \(.*\)$/, ""), rows, basis: body.match(/주변 거래 \d+건/)?.[0] };
}

/** 오늘·어제·그 밖의 날짜로 묶는다 */
function dayOf(iso: string) {
  const key = (d: Date) => d.toLocaleDateString("ko-KR");
  const now = new Date(), d = new Date(iso);
  if (key(d) === key(now)) return "오늘";
  now.setDate(now.getDate() - 1);
  return key(d) === key(now) ? "어제" : d.toLocaleDateString("ko-KR", { month: "long", day: "numeric", ...(d.getFullYear() !== new Date().getFullYear() && { year: "numeric" }) });
}

function Card({ n }: { n: Item }) {
  const reply = n.event === "inquiry_reply", area = n.event === "area_trade";
  const { place, rows, basis } = reply || area ? { place: undefined, rows: [], basis: undefined } : parse(n.body);
  const up = rows[0] && rows[0].pct > 0, tone = "text-sign";
  return (
    <Link href={n.link ?? (reply ? "/inquiry" : n.watch_id ? `/my/${n.watch_id}` : "/my")} className={`press block fig-card p-4 ${n.read_at ? "" : "outline-2 outline-brand"}`}>
      <span className="flex items-start gap-3">
        <span aria-hidden className={`grid h-11 w-11 shrink-0 place-items-center rounded-full text-[20px] font-bold ${reply ? "bg-fill text-ink" : up ? "bg-bad-soft text-bad" : "bg-[#ecedfb] text-sign"}`}>
          {reply || !rows.length ? <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{area ? <path d="M4 11 12 4l8 7M6 10v10h12V10M10 20v-5h4v5" /> : reply ? <path d="M4 5h16v11H9l-5 4z" /> : <path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15ZM10 20.5a2 2 0 0 0 4 0" />}</svg> : up ? "▲" : "▼"}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <b className={`min-w-0 text-[16px] ${area ? "" : "truncate"}`}>{place ?? n.title}</b>
            <span className="shrink-0 text-[14px] text-subtle">{!n.read_at && <b className="mr-1.5 text-brand-strong">새 알림</b>}{new Date(n.created_at).toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" })}</span>
          </span>
          <span className="mt-0.5 line-clamp-2 text-[14px] text-muted">{place ? n.title : n.body}</span>
        </span>
      </span>
      {rows.map((r) => (
        <span key={r.label} className="mt-3 block rounded-[14px] bg-fill px-3.5 py-3">
          <span className="flex items-baseline justify-between gap-3"><span className="text-[14px] text-muted">{r.label}</span><b className={`tabular text-[14px] ${r.pct > 0 ? "text-bad" : tone}`}>{r.pct > 0 ? "▲" : "▼"} {Math.abs(r.pct)}%</b></span>
          <b className="tabular mt-0.5 block text-[20px]">{r.to}</b>
          <span className="tabular block text-[14px] text-subtle">이전 {r.from}</span>
        </span>
      ))}
      <span className="mt-3 flex items-center justify-between text-[14px]"><span className="text-[14px] text-subtle">{basis && `${basis} 기준`}</span><b className="text-brand-strong">{reply ? "답장 보기" : "내 자산에서 보기"} ›</b></span>
    </Link>
  );
}

// 내 자산의 예상 가격 변동 알림과 문의 답장 알림. 열면 모두 읽음으로 바꾼다.
export function Inbox() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ user: User | null }>("/api/auth/me").then(async (r) => {
      setUser(r.user);
      if (!r.user) return;
      setItems((await api<{ items: Item[] }>("/api/notifications")).items);
      await api("/api/notifications/read", { method: "POST" });
      window.dispatchEvent(new Event("notifications-read"));
    }).catch((e) => setError(e.message));
  }, []);

  if (user === undefined) return <div className="mx-auto h-24 max-w-md animate-pulse rounded-2xl bg-fill" />;
  if (!user) return (
    <div className="mx-auto max-w-md md:max-w-2xl fig-card p-6 text-center">
      <p className="text-[17px] font-bold">알림은 로그인한 뒤 볼 수 있어요</p>
      <Link className="mt-4 inline-flex h-11 items-center  fig-cta px-6" href="/login?next=/notifications">로그인</Link>
    </div>
  );

  const groups: [string, Item[]][] = [];
  for (const n of items ?? []) {
    const day = dayOf(n.created_at), last = groups[groups.length - 1];
    if (last?.[0] === day) last[1].push(n); else groups.push([day, [n]]);
  }

  return (
    <div className="mx-auto max-w-md md:max-w-2xl space-y-4">
      <h1 className="text-[24px] font-bold">알림</h1>
      <NotifyBanner from="/notifications" />
      {error && <Notice tone="bad">{error}</Notice>}
      {items?.length === 0 && (
        <div className="fig-card p-6 text-center">
          <p className="font-bold">아직 알림이 없어요</p>
          <p className="mt-1 text-[14px] text-subtle">내 자산 가격이 바뀌거나 동네 집이 팔리면 알려드려요.</p>
        </div>
      )}
      {groups.map(([day, list]) => (
        <section key={day} aria-label={day}>
          <h2 className="mb-2 text-[15px] font-bold">{day}</h2>
          <ul className="space-y-3">{list.map((n) => <li key={n.id}><Card n={n} /></li>)}</ul>
        </section>
      ))}
    </div>
  );
}
