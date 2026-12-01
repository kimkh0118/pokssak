"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { toast } from "@/lib/toast";
import { Button } from "./ui";

type Share = { token: string; place: string; adjusted: boolean; expiresAt: string };

async function send(token: string) {
  const url = `${window.location.origin}/s/${token}`;
  try {
    if (navigator.share) { await navigator.share({ title: "폭싹 빈집 비교 결과", url }); return; }
    await navigator.clipboard.writeText(url);
    toast("링크를 복사했어요");
  } catch (e) {
    if ((e as Error).name === "AbortError") return; // 공유 창을 그냥 닫음
    try { await navigator.clipboard.writeText(url); toast("링크를 복사했어요"); }
    catch { toast("복사하지 못했어요. 아래 목록의 ‘보내기’를 눌러 주세요.", { tone: "bad" }); }
  }
}

/** 공유 링크 만들기·보내기·지우기. 기본은 동 이름만 공개 */
export function SharePanel({ analysisId, canAdjusted = false }: { analysisId: string; canAdjusted?: boolean }) {
  const [list, setList] = useState<Share[] | null>(null);
  const [address, setAddress] = useState(false);
  const [adjusted, setAdjusted] = useState(canAdjusted);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api<{ shares: Share[] }>(`/api/analyses/${analysisId}/share`).then((r) => setList(r.shares)).catch(() => setList([])); }, [analysisId]);

  async function create() {
    setBusy(true);
    try {
      const s = await api<Share>(`/api/analyses/${analysisId}/share`, { method: "POST", body: { showAddress: address, useAdjusted: canAdjusted && adjusted } });
      setList((l) => [s, ...(l ?? [])]);
      await send(s.token);
    } catch (e) { toast((e as Error).message, { tone: "bad" }); } finally { setBusy(false); }
  }
  async function remove(token: string) {
    try { await api(`/api/shares/${token}`, { method: "DELETE" }); setList((l) => l?.filter((x) => x.token !== token) ?? null); toast("공유를 멈췄어요"); }
    catch (e) { toast((e as Error).message, { tone: "bad" }); }
  }
  const check = (on: boolean, set: (v: boolean) => void, label: string) => (
    <label className="flex min-h-11 items-center justify-between gap-3 text-[15px]">{label}
      <input type="checkbox" className="h-5 w-5 accent-[var(--brand)]" checked={on} onChange={(e) => set(e.target.checked)} /></label>
  );
  return (
    <div>
      <p className="text-[14px] text-muted">링크를 받은 사람은 로그인 없이 금액 요약을 볼 수 있어요. 질문 답과 적은 글은 보이지 않아요.</p>
      <div className="mt-2 divide-y divide-line">
        {check(address, setAddress, "전체 주소도 보여주기")}
        {canAdjusted && check(adjusted, setAdjusted, "내가 조정한 금액으로 보내기")}
      </div>
      <Button className="mt-3 w-full" size="lg" disabled={busy} onClick={() => void create()}>{busy ? "만드는 중…" : "링크 만들어 보내기"}</Button>
      {!!list?.length && (
        <ul className="mt-4 divide-y divide-line">
          {list.map((s) => (
            <li key={s.token} className="flex items-center gap-1 py-1">
              <span className="min-w-0 flex-1"><b className="block truncate text-[14px]">{s.place}</b>
                <span className="text-[13px] text-subtle">{new Date(s.expiresAt).toLocaleDateString("ko-KR")}까지{s.adjusted && ", 조정 금액"}</span></span>
              <button type="button" onClick={() => void send(s.token)} className="press min-h-11 px-3 text-[14px] font-bold text-brand-strong">보내기</button>
              <button type="button" onClick={() => void remove(s.token)} className="press min-h-11 px-3 text-[14px] font-bold text-subtle">멈추기</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
