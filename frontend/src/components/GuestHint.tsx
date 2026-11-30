"use client";

import { useEffect, useState } from "react";

/** 비회원에게만: 무료 횟수 안내 */
export function GuestHint() {
  const [guest, setGuest] = useState(false);
  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" }).then((r) => r.json()).then((d) => setGuest(!d.user)).catch(() => {});
  }, []);
  return <p className="mt-4 min-h-5 text-center text-[14px] text-subtle">{guest && "로그인 없이 1번 무료 · 로그인하면 하루 10번"}</p>;
}
