"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { TABS } from "@/lib/site";
import { LogoMark, Wordmark } from "./Logo";

// 상단 바: 로고와 로그인 상태만. 넓은 화면에서는 탭 메뉴도 여기에.
export function SiteHeader() {
  const path = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<{ email: string } | null | undefined>(undefined);
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    let alive = true;
    // 알림 수는 회원만(비회원이면 부르지 않음)
    const loadUnread = () => fetch("/api/notifications/unread", { cache: "no-store" }).then((r) => (r.ok ? r.json() : { count: 0 })).then((d) => alive && setUnread(d.count ?? 0)).catch(() => {});
    fetch("/api/auth/me", { cache: "no-store" }).then((r) => r.json()).then((d) => {
      if (!alive) return;
      setUser(d.user ?? null);
      if (d.user) loadUnread();
    }).catch(() => alive && setUser(null));
    window.addEventListener("notifications-read", loadUnread);
    return () => { alive = false; window.removeEventListener("notifications-read", loadUnread); };
  }, [path]);
  useEffect(() => { window.dispatchEvent(new CustomEvent("unread-count", { detail: unread })); }, [unread]);

  if (path.startsWith("/welcome") || path.startsWith("/login")) return null;
  // 탭 첫 화면이 아니면(계산 방법·약관·분석 결과 등) 휴대폰에서 뒤로 가기 버튼을 보여준다
  // 결과 화면에는 두지 않는다(끝난 질문 화면으로 되돌아가지 않게)
  const sub = !TABS.some((t) => t.href === path) && !path.startsWith("/analyses/");
  function back() {
    if (window.history.length > 1) router.back();
    else router.replace("/");
  }

  return (
    <header className="sticky top-[-22px] z-30 bg-[#f4f5f7]/90 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div className="brick-strip" aria-hidden />
      <div className="mx-auto flex h-12 max-w-3xl lg:max-w-6xl md:px-6 items-center justify-between gap-3 px-4">
        {sub && (
          <button type="button" onClick={back} aria-label="뒤로" className="press -ml-2 grid h-10 w-10 shrink-0 place-items-center rounded-full">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6" /></svg>
          </button>
        )}
        <Link href="/" className="flex min-h-11 shrink-0 items-center gap-2 text-[18px] font-bold tracking-tight mr-auto">
          <LogoMark />
          <Wordmark />
        </Link>
        <nav aria-label="주 메뉴" className="hidden items-center gap-1 lg:flex">
          {TABS.slice(1).map((t) => (
            <Link key={t.href} href={t.href} aria-current={t.match(path) ? "page" : undefined}
              className={`relative grid min-h-11 place-items-center rounded-lg px-4 text-[16px] font-bold ${t.match(path) ? "text-ink" : "text-muted hover:text-ink"}`}>
              {t.label}
              {t.href === "/notifications" && unread > 0 && <span className="ml-1 rounded-full bg-brand px-1.5 text-[12px] text-white">{unread}</span>}
            </Link>
          ))}
        </nav>
        {user === undefined ? <span className="h-8 w-16" aria-hidden /> : user ? (
          <Link href="/more" className="grid h-11 w-11 place-items-center rounded-full bg-sign text-[14px] font-bold text-white" aria-label={`내 계정 ${user.email}`}>
            {user.email[0]?.toUpperCase()}
          </Link>
        ) : (
          <Link href="/login" className="press grid h-11 place-items-center rounded-full bg-brand px-5 text-[14px] font-bold text-white">로그인</Link>
        )}
      </div>
    </header>
  );
}
