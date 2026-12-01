"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Notice } from "./ui";
import { LogoMark } from "./Logo";
import { enterAsGuest, isMemberPath, isPublicPath } from "@/lib/consent";

const ERRORS: Record<string, string> = {
  guest_limit: "무료 1번을 다 썼어요. 로그인하면 하루 10번까지 볼 수 있어요.",
  google_not_configured: "구글 로그인이 아직 설정되지 않았어요(서버의 GOOGLE_CLIENT_ID·GOOGLE_CLIENT_SECRET 필요).",
  google_cancelled: "구글 로그인을 취소했어요.",
  google_failed: "구글 로그인 확인에 실패했어요. 다시 시도해 주세요.",
};

// 왜 로그인이 필요한지: 누른 기능(why) → 가려던 화면(next) 순으로 알려준다
const WHY: Record<string, string> = {
  save: "집을 내 자산에 저장하려면 로그인해야 해요.",
  broker: "동네 중개사 연결은 로그인한 뒤 쓸 수 있어요.",
};
const WHY_PATH: [string, string][] = [
  ["/my", "내 자산은 내 계정에 저장돼서 로그인해야 볼 수 있어요."],
  ["/notifications", "알림은 내 자산의 가격 소식이라 로그인해야 볼 수 있어요."],
  ["/notify", "휴대폰 알림을 받으려면 로그인해야 해요."],
  ["/inquiry", "답변을 받을 계정이 필요해서 로그인한 뒤 문의할 수 있어요."],
  ["/admin", "관리자 계정으로 로그인해야 볼 수 있어요."],
];
function reasonOf(why: string | null, next: string) {
  const own = (why && WHY[why]) || null;
  return own ?? WHY_PATH.find(([p]) => next.split(/[?#]/)[0] === p || next.startsWith(p + "/") || next.startsWith(p + "?"))?.[1] ?? null;
}

function safeNext(v: string | null) {
  return v && v.startsWith("/") && !v.startsWith("//") ? v : "/welcome/done";
}

function safeInner(v: string) {
  const x = new URLSearchParams(v.split("?")[1] ?? "").get("next");
  return x && x.startsWith("/") && !x.startsWith("//") ? x : "/";
}

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const [google, setGoogle] = useState<boolean | null>(null);
  const [error] = useState<string | null>(() => ERRORS[params.get("error") ?? ""] ?? null);

  const [entering, start] = useTransition();
  const [stuck, setStuck] = useState(false);
  // 화면 이동이 끝나기 전까지 진행 중임을 보이고, 오래 걸리면 다시 시도할 길을 준다
  useEffect(() => {
    if (!entering) return;
    const t = setTimeout(() => setStuck(true), 6000);
    return () => clearTimeout(t);
  }, [entering]);
  const why = error ? null : reasonOf(params.get("why"), next);

  // 게스트로 들어갈 곳: 회원 전용·가입 절차 화면이면 홈으로
  // 소개를 거쳐 왔으면(next=/welcome/done?next=…) 원래 열려던 화면으로
  const inner = next.startsWith("/welcome") ? safeInner(next) : next;
  const guestNext = params.get("error") === "guest_limit" || isPublicPath(inner.split(/[?#]/)[0]) || isMemberPath(inner.split(/[?#]/)[0]) ? "/" : inner;

  useEffect(() => {
    fetch("/api/auth/config").then((r) => r.json()).then((d) => setGoogle(!!d.google)).catch(() => setGoogle(false));
  }, []);

  return (
    <div className="fixed inset-0 z-40 flex flex-col overflow-y-auto brick-wall pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]">
      <div className="flex h-14 shrink-0 items-center px-2">
        <button type="button" onClick={() => (window.history.length > 1 ? router.back() : router.replace("/welcome"))} aria-label="뒤로"
          className="press grid h-11 w-11 place-items-center rounded-full">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6" /></svg>
        </button>
      </div>
      <div className="page-in mx-auto flex w-full max-w-sm flex-1 md:max-w-md flex-col px-5 pb-6">
      <div className="mt-6 flex flex-1 flex-col justify-center space-y-6">
      <div>
        <span className="grid h-16 w-16 place-items-center rounded-[22px] bg-surface shadow-sm ring-1 ring-line"><LogoMark size={34} /></span>
        <h1 className="mt-5 text-[28px] font-bold leading-tight tracking-tight">{why ? "로그인이 필요해요" : <>로그인하고<br />시작해요</>}</h1>
        <p className="mt-2 text-[16px] leading-snug text-muted">{why ?? "내 자산을 저장하고 가격이 바뀌면 알림을 받을 수 있어요."}</p>
      </div>

      {error && <Notice tone={params.get("error") === "guest_limit" ? "info" : "bad"}>{error}</Notice>}

      <a
        href={google ? `/api/auth/google/start?next=${encodeURIComponent(next)}` : undefined}
        aria-disabled={!google}
        className={`press flex h-14 w-full items-center justify-center gap-3 fig-card text-[16px] font-bold text-ink transition ${google ? "hover:bg-fill" : "pointer-events-none opacity-50"}`}
      >
        <svg aria-hidden width="20" height="20" viewBox="0 0 48 48">
          <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
          <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
          <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
          <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
        </svg>
        Google로 계속하기
      </a>
      {google === false && <p className="text-[14px] text-subtle">구글 로그인은 서버 설정 후 사용할 수 있어요.</p>}

      <div className="!mt-3">
        <button type="button" disabled={entering} aria-busy={entering} onClick={() => { enterAsGuest(); setStuck(false); start(() => router.replace(guestNext)); }}
          className="press h-14 w-full rounded-[14px] text-[16px] font-bold text-ink ring-1 ring-ink/25">{entering ? "들어가는 중…" : "게스트로 둘러보기"}</button>
        {entering && stuck && <p role="alert" className="mt-3 text-center text-[15px] text-muted">오래 걸리고 있어요. <a href={guestNext} className="font-bold text-brand-strong underline">바로 열기</a></p>}
        <p className="mt-3 text-center text-[14px] text-muted">게스트는 결과를 1번 볼 수 있어요.</p>
      </div>

      </div>
      </div>
    </div>
  );
}
