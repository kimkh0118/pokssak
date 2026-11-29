"use client";

import { Tip } from "./Tip";
import Link from "next/link";
import { toast } from "@/lib/toast";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, type Address, type Answers, type Fetched, type Lookup } from "@/lib/api";
import { CheckList } from "./CheckList";
import { AddressPlate, AddressSign, plateTitle } from "./AddressSign";
import { BottomBar, Button, Notice, Pill, ProviderErrorBox } from "./ui";
import { PublicInfo } from "./PublicInfo";

type Step = "address" | "target" | "intro" | "q1" | "q2" | "q3" | "q4" | "checks" | "notes";
const STEP_LABEL: Record<Step, string> = { address: "주소", target: "정보 제공", intro: "질문", q1: "질문 1", q2: "질문 2", q3: "질문 3", q4: "질문 4", checks: "집 상태", notes: "설명" };
const ORDER: Step[] = ["address", "target", "intro", "q1", "q2", "q3", "q4", "checks", "notes"];
const mode = "live";
const NOTE_HINTS = ["차가 못 들어가요", "짐이 많이 남아 있어요", "형제 공동명의예요"];

// 진행 표시는 사용자가 이해하는 세 덩어리로(주소 → 정보 확인 → 질문)
const GROUPS = [{ label: "주소", first: 0, last: 0 }, { label: "정보 확인", first: 1, last: 1 }, { label: "질문", first: 2, last: 8 }];
const LOOKUP_STEPS = ["주소·지번 확인", "건축물대장", "토지특성·공시지가", "토지이용계획", "주택 실거래(최근 2년)", "토지 실거래(최근 2년)"];

export function Flow({ initialQuery }: { initialQuery?: string }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("address");
  const [q, setQ] = useState(initialQuery ?? "");
  const [found, setFound] = useState<Fetched<Address[]> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [buildingKey, setBuildingKey] = useState<string | null>(null);
  const [costsSeparable, setCostsSeparable] = useState(false);
  const [a, setA] = useState<Partial<Answers>>({ corporate: false, ownerMismatch: false });
  const [watch, setWatch] = useState<"idle" | "saving" | "new" | "existing">("idle");

  // 첫 화면에서 주소를 넣고 넘어오면 바로 검색(예전에는 한 번 더 눌러야 했음)
  const autoRan = useRef(false);
  useEffect(() => {
    if (autoRan.current || !initialQuery || initialQuery.trim().length < 2) return;
    autoRan.current = true;
    void search(initialQuery);
  }, [initialQuery]); // eslint-disable-line react-hooks/exhaustive-deps

  async function search(text: string = q) {
    setError(null);
    setFound(null);
    if (text.trim().length < 2) return setError("주소를 두 글자 이상 입력해 주세요. 예: 해운대로 570, 우동 655-1");
    setBusy(true);
    try {
      const res = await fetch(`/api/address?mode=${mode}&q=${encodeURIComponent(text.trim())}`);
      const body = await res.json();
      if (typeof body.error === "string") setError(body.error);
      else setFound(body);
    } catch {
      setError("서버에 연결하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  async function choose(addr: Address) {
    setBusy(true);
    setError(null);
    try {
      const lk = await api<Lookup>("/api/lookup", { method: "POST", body: { mode, address: addr } });
      setLookup(lk);
      setBuildingKey(lk.mainBuildings.length === 1 ? lk.mainBuildings[0].mgmBldrgstPk : null);
      setCostsSeparable(lk.mainBuildings.length <= 1 && !lk.mainBuildings.some((b) => (b.bylotCnt ?? 0) > 0));
      setWatch("idle");
      setStep("target");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  // 정보 확인 단계에서 바로 내 자산으로 저장(질문은 나중에 결과 화면에서 답할 수 있음)
  async function saveWatch() {
    if (!lookup) return;
    setWatch("saving");
    setError(null);
    try {
      const out = await api<{ saved: { created: boolean } }>(`/api/lookups/${lookup.id}/watch`, {
        method: "POST", body: { buildingKey, costsSeparable },
      });
      setWatch(out.saved.created ? "new" : "existing");
      toast(out.saved.created ? "내 자산에 저장했어요" : "이미 내 자산에 있어요");
    } catch (e) {
      setError((e as Error).message);
      setWatch("idle");
    }
  }

  async function submit() {
    if (!lookup) return;
    setBusy(true);
    setError(null);
    try {
      const out = await api<{ id: string; saved: { created: boolean } | null; loggedIn: boolean }>("/api/analyses", {
        method: "POST",
        body: { lookupId: lookup.id, answers: a, scope: { buildingKey, costsSeparable } },
      });
      router.push(`/analyses/${out.id}${out.saved ? `?saved=${out.saved.created ? "new" : "existing"}` : ""}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  const idx = ORDER.indexOf(step);
  const set = <K extends keyof Answers>(k: K, v: Answers[K]) => setA((s) => ({ ...s, [k]: v }));
  const multi = (lookup?.mainBuildings.length ?? 0) > 1;
  // 부산 단독·다가구주택이 아니면 다음 단계·내 자산 저장을 막는다(서버도 같은 규칙)
  const notTarget = !!lookup?.checks.some((c) => (c.key === "type" || c.key === "busan") && c.status === "fail");

  return (
    <div className="mx-auto max-w-md">
      <ol className="mb-6 flex gap-1" aria-label={`진행 단계 ${idx + 1}/${ORDER.length}: ${STEP_LABEL[step]}`}>
        {GROUPS.map((g) => {
          const state = idx > g.last ? "done" : idx >= g.first ? "now" : "todo";
          return (
            <li key={g.label} className="flex-1">
              <span className={`block h-1.5 rounded-full ${state === "todo" ? "bg-line" : state === "now" ? "bg-sign" : "bg-sign/40"}`} />
              <span className={`mt-1.5 block text-[13px] font-bold ${state === "now" ? "text-sign" : "text-subtle"}`}>{g.label}</span>
            </li>
          );
        })}
      </ol>
      {error && <div className="mb-4"><Notice tone="bad">{error}</Notice></div>}

      {step === "address" && (
        <div className="space-y-5">
          <h1 className="text-[26px] font-extrabold leading-tight tracking-tight">빈집 주소를 알려주세요</h1>
          <AddressSign value={q} onChange={setQ} onSubmit={() => void search()} busy={busy} autoFocus={!initialQuery} cta="주소 검색하기" />
          {found && !found.ok && <ProviderErrorBox error={found.error} title="주소 검색" />}
          {found?.ok && (
            <section aria-label="주소 후보">
              {found.meta.note && <Notice tone="warn">{found.meta.note}</Notice>}
              {found.data.length === 0 && <Notice>검색 결과가 없어요. 도로명과 건물번호를 함께 입력해 보세요.</Notice>}
              {found.data.length > 0 && !busy && <p className="mb-2 text-[14px] text-subtle">{found.data.length}개의 검색 결과가 있어요</p>}
              {!busy && <ul className="space-y-2">
                {found.data.map((ad) => (
                  <li key={ad.id}>
                    <button type="button" disabled={busy} onClick={() => choose(ad)} className="press fig-pick flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left disabled:opacity-60">
                      <span>
                        <span className="block text-[13px] font-semibold">{ad.roadAddr}</span>
                        <span className="flex flex-wrap items-center gap-1.5 text-[17px] font-extrabold">
                          {plateTitle(ad.jibunAddr, ad.roadAddr)} {ad.bdKdcd === "1" && <Pill tone="red">공동주택</Pill>}
                        </span>
                      </span>
                      <span aria-hidden className="text-[22px] text-subtle">›</span>
                    </button>
                  </li>
                ))}
              </ul>}
              {busy && found?.ok && <LookupProgress />}
            </section>
          )}
        </div>
      )}

      {idx >= 1 && lookup && (
        <div className="space-y-6">
          <AddressPlate big title={plateTitle(lookup.address.jibunAddr, lookup.address.roadAddr)} sub={lookup.address.roadAddr} />
          <PublicInfo lookup={lookup} onWall />
          {multi && !notTarget && (
            <fieldset className="space-y-2 rounded-2xl bg-warn-soft p-5">
              <legend className="sr-only">분석 대상 건물</legend>
              <p className="text-[16px] font-extrabold">분석할 건물을 골라 주세요</p>
              {lookup.mainBuildings.map((b) => (
                <label key={b.mgmBldrgstPk} className={`flex cursor-pointer items-center justify-between rounded-xl bg-surface px-4 py-3 text-[15px] font-bold ${buildingKey === b.mgmBldrgstPk ? "ring-2 ring-brand" : ""}`}>
                  <span>{b.dongNm ?? b.mgmBldrgstPk} · {b.mainPurpsCdNm} · 연면적 {b.totArea}㎡</span>
                  <input type="radio" name="bldg" checked={buildingKey === b.mgmBldrgstPk} onChange={() => setBuildingKey(b.mgmBldrgstPk)} />
                </label>
              ))}
              <label className="flex items-start gap-2 pt-1 text-[14px]">
                <input type="checkbox" className="mt-1 h-4 w-4" checked={costsSeparable} onChange={(e) => setCostsSeparable(e.target.checked)} />
                선택한 건물·필지의 가격과 철거 비용을 다른 건물과 구분해 상담받을 수 있어요(구분할 수 없으면 금액 추천을 보류합니다)
              </label>
            </fieldset>
          )}
          {notTarget ? null : watch === "new" || watch === "existing" ? (
            <div className="flex items-center justify-between gap-3 fig-card p-4">
              <p className="text-[15px] font-bold">✓ {watch === "new" ? "내 자산에 저장했어요" : "이미 내 자산에 있어요"}</p>
              <Link href="/my" className="shrink-0 text-[14px] font-bold text-brand-strong">내 자산 보기 ›</Link>
            </div>
          ) : (
            <button type="button" onClick={() => void saveWatch()} disabled={watch === "saving" || (multi && !buildingKey)}
              className="press flex h-12 w-full items-center justify-center gap-2 fig-card text-[15px] font-bold disabled:opacity-50">
              <span aria-hidden className="text-brand">＋</span>{watch === "saving" ? "저장하는 중…" : "내 자산에 저장하기"}
            </button>
          )}
          {notTarget && (
            <Notice tone="bad">폭싹은 <b>부산의 단독·다가구주택</b>만 분석해요. 다른 주소를 찾아 주세요.</Notice>
          )}
          <BottomBar>
            {!notTarget && <Button variant="secondary" size="lg" className="w-28" onClick={() => setStep("address")}>다른 주소</Button>}
            {notTarget
              ? <Button size="lg" className="flex-1" onClick={() => setStep("address")}>다른 주소 찾기</Button>
              : <Button size="lg" className="flex-1" disabled={multi && !buildingKey} onClick={() => setStep("intro")}>맞아요, 다음</Button>}
          </BottomBar>
        </div>
      )}

      {step === "intro" && (
        <QCard title="잠깐, 질문이 있어요" sub="더 좋은 결과를 위해서 수집하는 정보예요" onClose={() => setStep("target")} small>
          <CardCta onClick={() => setStep("q1")}>다음</CardCta>
        </QCard>
      )}

      {step === "q1" && (
        <QCard n={1} title={"Q1. 해당 주택/토지는\n어떤 소유형태인가요?"} onClose={() => setStep("target")}>
          <Options name="ownership" value={a.ownership} onChange={(v) => set("ownership", v)}
            options={[["single", "단독 소유"], ["joint", "공동 소유"], ["other", "기타/잘 모르겠음"]]} />
          <details className="mx-auto mt-4 w-[84%] text-[14px]">
            <summary className="cursor-pointer text-center text-muted underline underline-offset-4">법인이거나 소유자가 다른가요?</summary>
            <label className="mt-3 flex min-h-10 items-center gap-2"><input type="checkbox" className="h-5 w-5" checked={!!a.corporate} onChange={(e) => set("corporate", e.target.checked)} />법인 명의예요</label>
            <label className="flex min-h-10 items-center gap-2"><input type="checkbox" className="h-5 w-5" checked={!!a.ownerMismatch} onChange={(e) => set("ownerMismatch", e.target.checked)} />건물과 토지의 소유자가 달라요</label>
          </details>
          <CardCta disabled={!a.ownership} onClick={() => setStep("q2")}>다음</CardCta>
        </QCard>
      )}

      {step === "q2" && (
        <QCard n={2} title={"Q2. 현재 집의 상태와 가장\n원하시는 매각 방향을 선택해주세요."} back={() => setStep("q1")} onClose={() => setStep("target")}>
          <Options name="usage" value={a.usage === "vacant" ? (a.direction === "fast" ? "vacant-fast" : a.direction ? "vacant" : undefined) : a.usage}
            onChange={(v) => setA((x) => ({ ...x, usage: v === "vacant-fast" ? "vacant" : v, direction: v === "vacant" ? "recovery" : v === "vacant-fast" ? "fast" : "undecided" }))}
            options={[["vacant", "완전 빈집/수익 우선"], ["vacant-fast", "완전 빈집/빠른 매각 우선"], ["storage", "짐/가구 보관 중"], ["occupied", "세입자/점유자 거주 중"]]} />
          {a.usage === "storage" && (
            <div className="mx-auto mt-4 w-[84%] space-y-3 text-[15px]">
              <YesNo label="짐 외에 집을 쓰는 사람이 없나요?" value={{ no: "yes", yes: "no", unknown: "unknown" }[a.storageFollowup?.inUse ?? ""]}
                onChange={(v) => set("storageFollowup", { ...a.storageFollowup, inUse: { yes: "no", no: "yes", unknown: "unknown" }[v] })} />
              <YesNo label="짐 정리 비용을 알고 있나요?" value={a.storageFollowup?.cleanupKnown}
                onChange={(v) => set("storageFollowup", { ...a.storageFollowup, cleanupKnown: v })} />
            </div>
          )}
          <Unknown on={a.usage === "unknown"} onClick={() => setA((x) => ({ ...x, usage: "unknown", direction: "undecided" }))} />
          <CardCta disabled={!a.usage || !a.direction} onClick={() => setStep("q3")}>다음</CardCta>
        </QCard>
      )}

      {step === "q3" && (
        <QCard n={3} title={"Q3. 건물의 현재\n실제 상태는 어떠한가요?"} back={() => setStep("q2")} onClose={() => setStep("target")}>
          <Options name="condition" value={a.condition} onChange={(v) => set("condition", v)}
            options={[["usable", "양호/수리 가능"], ["old", "노후/대공사 필요"], ["severe", "심각한 노후/폐가"]]} />
          <Unknown on={a.condition === "unknown"} onClick={() => set("condition", "unknown")} />
          <CardCta disabled={!a.condition} onClick={() => setStep("q4")}>다음</CardCta>
        </QCard>
      )}

      {step === "q4" && (
        <QCard n={4} title={"Q4. 집 앞까지 공사차량이\n들어올 수 있나요?"} back={() => setStep("q3")} onClose={() => setStep("target")}>
          <Options name="access" value={a.access} onChange={(v) => set("access", v)}
            options={[["good", "차량 진입 원활"], ["narrow", "진입은 가능하나 좁음"], ["none", "차량 진입 불가"]]} />
          <Unknown on={a.access === "unknown"} onClick={() => set("access", "unknown")} />
          <CardCta disabled={!a.access} onClick={() => setStep("checks")}>완료</CardCta>
        </QCard>
      )}

      {step === "checks" && (
        <QCard tag="선택" title={"집 상태를\n골라 주세요"} back={() => setStep("q4")} onClose={() => setStep("target")}>
          <CheckList value={a.checks} onChange={(v) => set("checks", v)} />
          <CardCta onClick={() => setStep("notes")}>다음</CardCta>
        </QCard>
      )}

      {step === "notes" && (
        <QCard tag="선택" title={"더 알려 줄\n내용이 있나요?"} back={() => setStep("checks")} onClose={() => setStep("target")}>
          <label className="block">
            <span className="sr-only">집 상태 설명</span>
            <textarea value={a.notes ?? ""} onChange={(e) => set("notes", e.target.value)} rows={5} maxLength={2000}
              placeholder="예: 15년 비어 있었고 차는 골목 입구까지만 들어와요."
              className="block w-full resize-none rounded-[9px] bg-white p-3.5 text-[16px] leading-relaxed shadow-[2px_2px_10px_rgba(0,0,0,.2)] outline-none focus:ring-2 focus:ring-brand" />
          </label>
          <div className="mt-3 flex flex-wrap justify-center gap-2" aria-label="예시 문장 넣기">
            {NOTE_HINTS.map((h) => (
              <button key={h} type="button" onClick={() => set("notes", `${a.notes ? `${a.notes.trim()} ` : ""}${h}`)}
                className="press min-h-10 rounded-[9px] bg-white px-3 text-[14px] font-semibold shadow-[2px_2px_8px_rgba(0,0,0,.18)]">{h}</button>
            ))}
          </div>
          <p className="mt-3 text-center text-[13px] text-subtle">이름·전화번호는 쓰지 마세요.<Tip title="적은 내용은 이렇게 써요"><p>집 상태 점수를 매기는 데만 써요. Google Gemini 또는 Anthropic Claude로 전송되거나, 서버 안에서 키워드로 처리돼요.</p></Tip></p>
          {error && <p role="alert" className="mt-2 text-center text-[14px] font-bold text-bad">{error}</p>}
          <CardCta disabled={busy} onClick={() => void submit()}>{busy ? "가격을 계산하고 있어요…" : "결과 보기"}</CardCta>
        </QCard>
      )}
    </div>
  );
}

/** 피그마 질문 카드: 집 정보 화면 위를 어둡게 하고 흰 카드 하나만 */
function QCard({ n, tag, title, sub, small, back, onClose, children }: {
  n?: number; tag?: string; title: string; sub?: string; small?: boolean; back?: () => void; onClose: () => void; children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(back ?? onClose);
  useEffect(() => { close.current = back ?? onClose; });
  useEffect(() => {
    ref.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector("dialog[open]")) close.current(); };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", key);
    return () => { document.body.style.overflow = ""; window.removeEventListener("keydown", key); };
  }, [title]);
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-black/35 p-5">
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal aria-label={title.replace("\n", " ")}
        className={`my-auto flex w-full max-w-[360px] flex-col rounded-[9px] bg-white px-4 pb-4 pt-4 shadow-[2px_2px_10px_rgba(0,0,0,.25)] outline-none ${small ? "" : "min-h-[400px]"}`}>
        {!small && (
          <div className="flex h-9 items-center justify-between">
            {back ? (
              <button type="button" onClick={back} aria-label="이전" className="press -ml-2 grid h-10 w-10 place-items-center">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6" /></svg>
              </button>
            ) : <span />}
            <span className="flex items-center gap-1 text-[14px] text-subtle">{n ? `${n}/4` : tag}
              <button type="button" onClick={onClose} aria-label="닫기" className="press -mr-2 grid h-10 w-10 place-items-center">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
              </button>
            </span>
          </div>
        )}
        <h2 className="whitespace-pre-line px-3 text-[21px] font-bold leading-snug text-black">{title}</h2>
        {sub && <p className="mb-4 mt-1 px-3 text-[14px]">{sub}</p>}
        <div className={`flex flex-1 flex-col ${small ? "" : "mt-5"}`}>{children}</div>
      </div>
    </div>
  );
}

function CardCta({ children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <div className="mt-auto pt-6"><button type="button" {...rest} className="press fig-cta h-[51px] w-full text-[16px] disabled:bg-none disabled:![background:#cdd9d8] disabled:!text-subtle">{children}</button></div>;
}

function Options<T extends string>({ name, value, options, onChange }: { name: string; value?: string | null; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" className="mx-auto w-[84%] space-y-3">
      {options.map(([v, label]) => {
        const on = value === v;
        return (
          <label key={v} className={`flex min-h-12 cursor-pointer items-center justify-center rounded-[9px] bg-white px-3 text-center text-[16px] font-medium shadow-[2px_2px_10px_rgba(0,0,0,.25)] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-sign ${on ? "font-bold text-brand-strong ring-2 ring-brand" : "text-black"}`}>
            <input type="radio" name={name} className="sr-only" checked={on} onChange={() => onChange(v)} />{label}
          </label>
        );
      })}
    </div>
  );
}

function Unknown({ on, onClick }: { on: boolean; onClick: () => void }) {
  return <button type="button" aria-pressed={on} onClick={onClick} className={`mx-auto mt-3 min-h-10 px-3 text-[14px] underline underline-offset-4 ${on ? "font-bold text-brand-strong" : "text-muted"}`}>잘 모르겠어요{on ? " ✓" : ""}</button>;
}

function YesNo({ label, value, onChange }: { label: string; value?: string; onChange: (v: string) => void }) {
  return (
    <div>
      <p className="font-semibold">{label}</p>
      <div className="mt-2 flex gap-2">
        {[["yes", "예"], ["no", "아니요"], ["unknown", "모름"]].map(([v, t]) => (
          <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}
            className={`rounded-full px-4 py-2 text-[14px] font-bold ${value === v ? "bg-brand-strong text-white" : "bg-fill-strong text-muted"}`}>{t}</button>
        ))}
      </div>
    </div>
  );
}

// 공공자료 6종 조회 중: 무엇을 확인하고 있는지 보여준다(보통 5~15초)
function LookupProgress() {
  const [n, setN] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setN((v) => Math.min(v + 1, LOOKUP_STEPS.length - 1)), 1600);
    return () => clearInterval(t);
  }, []);
  return (
    <div role="status" aria-live="polite" className="mt-4 fig-card p-5">
      <p className="text-[16px] font-extrabold">공공자료 6종을 확인하고 있어요</p>
      <p className="mt-0.5 text-[14px] text-subtle">기관 서버 상태에 따라 5~15초 걸려요.</p>
      <ul className="mt-3 space-y-1.5 text-[14px]">
        {LOOKUP_STEPS.map((label, i) => (
          <li key={label} className={`flex items-center gap-2 ${i > n ? "text-subtle" : "text-ink"}`}>
            <span aria-hidden className={`grid h-5 w-5 place-items-center rounded-full text-[12px] font-bold ${i < n ? "bg-sign text-white" : i === n ? "border-2 border-sign border-t-transparent animate-spin motion-reduce:animate-none" : "bg-fill"}`}>{i < n ? "✓" : ""}</span>
            {label}
          </li>
        ))}
      </ul>
    </div>
  );
}
