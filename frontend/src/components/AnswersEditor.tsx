"use client";

import { useState } from "react";
import { api, type Analysis, type Answers } from "@/lib/api";
import { QUESTIONS } from "@/lib/labels";
import { toast } from "@/lib/toast";
import { CheckList } from "./CheckList";
import { Button, Notice } from "./ui";

// 금액 계산을 막는 답(서버 eligibility.py 와 같은 조건) → 그 질문 바로 아래에 이유를 보여준다
function blockedBy(a: Answers): Partial<Record<"ownership" | "usage" | "corporate" | "ownerMismatch", string>> {
  return {
    ...(a.ownership !== "single" && { ownership: "누구 몫인지 나눌 수 없어 계산이 막혔어요" }),
    ...(a.usage === "occupied" && { usage: "사는 사람이 있으면 계산할 수 없어요" }),
    ...(a.corporate && { corporate: "법인은 세금이 달라 계산할 수 없어요" }),
    ...(a.ownerMismatch && { ownerMismatch: "누가 받을 돈인지 정할 수 없어요" }),
  };
}
const Why = ({ text }: { text?: string }) => (text ? <span role="alert" className="mt-1.5 block text-[14px] font-bold text-bad">{text}</span> : null);

// 결과 화면에서 네 질문 답을 고치고 다시 계산
export function AnswersEditor({ data, onSaved }: { data: Analysis; onSaved: (a: Analysis) => void }) {
  const [a, setA] = useState<Answers>(() => ({ ...data.answers }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof Answers>(k: K, v: Answers[K]) => setA((s) => ({ ...s, [k]: v }));

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const { scope, ...answers } = a; // eslint-disable-line @typescript-eslint/no-unused-vars
      onSaved(await api<Analysis>(`/api/analyses/${data.id}`, { method: "PUT", body: { answers } }));
      toast("다시 계산했어요");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const block = blockedBy(a);
  const select = <K extends "ownership" | "usage" | "direction" | "condition" | "access">(k: K, label: string) => (
    <label className="block text-[15px] font-bold">
      <span className="flex items-center justify-between gap-2">{label}{block[k as "usage"] && <span className="shrink-0 rounded-full bg-bad px-2.5 py-0.5 text-[12px] text-white">수정 필요</span>}</span>
      <select value={a[k] as string} onChange={(e) => { set(k, e.target.value as Answers[K]); if (k === "access") set("accessFrom", null); }}
        className={`mt-1.5 block h-12 w-full rounded-[9px] border-r-12 border-transparent bg-white bg-clip-padding pl-3 text-[16px] font-normal ring-1 ${block[k as "usage"] ? "!ring-2 ring-bad" : "ring-line"}`}>
        {Object.entries(QUESTIONS[k].options).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
      <Why text={block[k as "usage"]} />
    </label>
  );

  return (
    <div id="answers" className="space-y-4">
      <div className="grid gap-4">
        {select("ownership", "누구 명의인가요?")}
        {select("usage", "집이 비어 있나요?")}
        {select("condition", "건물 상태는 어떤가요?")}
        {select("access", "집 앞까지 공사차가 들어오나요?")}
        {select("direction", "어떻게 팔고 싶으세요?")}
        <label className="block text-[15px] font-bold">비어 있던 기간(개월, 선택)
          <input type="number" min={0} value={a.vacancyMonths ?? ""} onChange={(e) => set("vacancyMonths", e.target.value === "" ? null : Number(e.target.value))}
            className="mt-1.5 block h-12 w-full rounded-[9px] bg-white px-3 text-[16px] font-normal ring-1 ring-line" />
        </label>
        <CheckList value={a.checks} onChange={(v) => set("checks", v)} />
        <label className="block text-[15px] font-bold">더 알려 줄 내용(선택)
          <textarea value={a.notes ?? ""} onChange={(e) => set("notes", e.target.value)} rows={4} maxLength={2000}
            placeholder="예: 비 오면 안방에 물이 새요. 작년에 보일러를 새로 바꿨어요."
            className="mt-1 block w-full resize-none rounded-[9px] bg-white p-3.5 text-[16px] ring-1 ring-line font-normal leading-relaxed" />
        </label>
      </div>
      <div className="space-y-2 rounded-xl bg-fill p-3 text-[14px]">
        <label className="flex min-h-11 items-center gap-3"><input type="checkbox" className="h-5 w-5 accent-[#ac4838]" checked={!!a.corporate} onChange={(e) => set("corporate", e.target.checked)} />법인 명의예요</label>
        <Why text={block.corporate} />
        <label className="flex min-h-11 items-center gap-3"><input type="checkbox" className="h-5 w-5 accent-[#ac4838]" checked={!!a.ownerMismatch} onChange={(e) => set("ownerMismatch", e.target.checked)} />건물과 땅의 주인이 달라요</label>
        <Why text={block.ownerMismatch} />
      </div>
      {a.usage === "storage" && (
        <div className="space-y-2 rounded-xl ring-1 ring-line p-3 text-[14px]">
          <p className="font-bold">짐 보관 추가 확인</p>
          <label className="flex flex-wrap items-center gap-2">짐 외에 집을 쓰는 사람이 있나요?
            <select value={a.storageFollowup?.inUse ?? ""} onChange={(e) => set("storageFollowup", { ...a.storageFollowup, inUse: e.target.value })} className="h-11 rounded-[9px] bg-white px-3 ring-1 ring-line">
              <option value="">선택</option><option value="no">없어요</option><option value="yes">있어요</option><option value="unknown">모름</option>
            </select>
          </label>
          <label className="flex flex-wrap items-center gap-2">짐 정리 비용을 알고 있나요?
            <select value={a.storageFollowup?.cleanupKnown ?? ""} onChange={(e) => set("storageFollowup", { ...a.storageFollowup, cleanupKnown: e.target.value })} className="h-11 rounded-[9px] bg-white px-3 ring-1 ring-line">
              <option value="">선택</option><option value="yes">예</option><option value="no">아니요</option>
            </select>
          </label>
        </div>
      )}
      {error && <Notice tone="bad">{error}</Notice>}
      <Button className="w-full" onClick={save} disabled={busy}>{busy ? "다시 계산하는 중…" : "답 저장하고 다시 계산"}</Button>
    </div>
  );
}
