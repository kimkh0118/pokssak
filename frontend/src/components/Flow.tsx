"use client";

import Link from "next/link";
import { toast } from "@/lib/toast";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, type Address, type Answers, type Fetched, type Lookup } from "@/lib/api";
import { CheckList } from "./CheckList";
import { AddressPlate, AddressSign, EXAMPLES, plateTitle } from "./AddressSign";
import { BottomBar, Button, Notice, Pill, ProviderErrorBox } from "./ui";
import { PublicInfo } from "./PublicInfo";

type Step = "address" | "target" | "intro" | "q1" | "q2" | "q3" | "q4" | "q5" | "checks" | "notes";
const STEP_LABEL: Record<Step, string> = { address: "주소", target: "정보 확인", intro: "질문 안내", q1: "명의", q2: "사용", q3: "건물 상태", q4: "차량 진입", q5: "판매 방향", checks: "집 상태(선택)", notes: "더 알려 줄 내용(선택)" };
const ORDER: Step[] = ["address", "target", "intro", "q1", "q2", "q3", "q4", "q5", "checks", "notes"];
const mode = "live";

// 진행 표시는 사용자가 이해하는 세 덩어리로(주소 → 정보 확인 → 질문)
const GROUPS: { label: string; steps: Step[] }[] = [{ label: "주소", steps: ["address"] }, { label: "정보 확인", steps: ["target"] }, { label: "질문", steps: ["intro", "q1", "q2", "q3", "q4", "q5", "checks", "notes"] }];
const LOOKUP_STEPS = ["주소·지번 확인", "건축물대장", "토지특성·공시지가", "토지이용계획", "주택 실거래(최근 2년)", "토지 실거래(최근 2년)"];

/** 앞 도로 자료 → 공사차 진입(서버 analyses.road_access 와 같은 규칙). 모르면 직접 묻는다 */
function roadAccess(lk: Lookup): Answers["access"] | null {
  const v = (lk.land.ok && lk.land.data.roadSideCodeNm) || "";
  if (/^(광대|중로|소로)/.test(v)) return "good";
  if (v.startsWith("세로")) return v.includes("불") ? "none" : "narrow";
  return v.includes("맹지") ? "none" : null;
}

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
  const [limit, setLimit] = useState<"guest" | "member" | null>(null);
  const [watchId, setWatchId] = useState<string | null>(null);
  const [watch, setWatch] = useState<"idle" | "saving" | "new" | "existing">("idle");

  // 결과를 본 뒤 휴대폰 뒤로 가기로 끝난 질문에 되돌아오면 홈으로 보낸다
  useEffect(() => {
    const home = () => {
      try { if (sessionStorage.getItem("flow-done") && window.history.state?.flow) router.replace("/"); } catch {}
    };
    home();
    window.addEventListener("pageshow", home);
    return () => window.removeEventListener("pageshow", home);
  }, [router]);

  // 횟수를 다 썼으면 주소를 찾기 전에 알린다(실제 제한은 서버가 다시 확인)
  useEffect(() => {
    let alive = true;
    fetch("/api/quota", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d) => { if (alive && d?.blocked) setLimit(d.blocked); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  // 첫 화면에서 주소를 넣고 넘어오면 바로 검색(예전에는 한 번 더 눌러야 했음)
  const autoRan = useRef(false);
  useEffect(() => {
    if (autoRan.current || !initialQuery || initialQuery.trim().length < 2) return;
    autoRan.current = true;
    void search(initialQuery);
  }, [initialQuery]); // eslint-disable-line react-hooks/exhaustive-deps

  // 휴대폰·브라우저 뒤로 가기가 질문을 한 장씩 되돌리게 한다(예전에는 답을 잃고 나가 버렸음)
  const ready = useRef(false);
  const leaving = useRef<(() => void) | null>(null);
  useEffect(() => {
    const on = (e: PopStateEvent) => {
      if (leaving.current) { const go = leaving.current; leaving.current = null; go(); return; }
      const s = e.state?.flow as Step | undefined;
      setError(null);
      setStep(s && ready.current ? s : "address");
    };
    window.addEventListener("popstate", on);
    return () => window.removeEventListener("popstate", on);
  }, []);
  function goStep(s: Step) {
    ready.current = true;
    window.history.pushState({ ...window.history.state, flow: s, flowDepth: (window.history.state?.flowDepth ?? 0) + 1 }, "");
    setStep(s);
    window.scrollTo(0, 0);
  }
  const back = () => window.history.back();

  async function search(text: string = q) {
    setError(null);
    setFound(null);
    if (text.trim().length < 2) return setError("주소를 두 글자 이상 입력해 주세요. 예: 수영구 장대골로31번길 19");
    (document.activeElement as HTMLElement | null)?.blur(); // 휴대폰 자판이 결과를 가리지 않게
    setBusy(true);
    try {
      const res = await fetch(`/api/address?mode=${mode}&q=${encodeURIComponent(text.trim())}`);
      const body = await res.json();
      if (typeof body.error === "string") setError(body.error);
      else {
        setFound(body);
        // 예시는 누르면 그 집까지 바로 조회한다(다음 화면에서 맞는지 확인)
        const hit = EXAMPLES.includes(text.trim()) && body.ok ? (body.data as Address[]).find((x) => x.roadAddr.split(" (")[0].endsWith(text.trim())) : null;
        if (hit) { await choose(hit); return; }
      }
    } catch {
      setError("서버에 연결하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  async function choose(addr: Address, retry = false) {
    setBusy(true);
    setError(null);
    try {
      const lk = await api<Lookup>("/api/lookup", { method: "POST", body: { mode, address: addr } });
      try { sessionStorage.removeItem("flow-done"); } catch {}
      setLookup(lk);
      const road = roadAccess(lk);
      setA((s) => ({ ...s, access: road ?? undefined, accessFrom: road ? "road" : null }));
      setBuildingKey(lk.mainBuildings.length === 1 ? lk.mainBuildings[0].mgmBldrgstPk : null);
      setCostsSeparable(lk.mainBuildings.length <= 1 && !lk.mainBuildings.some((b) => (b.bylotCnt ?? 0) > 0));
      setWatch("idle");
      setWatchId(null);
      // 이미 내 자산에 있는 집이면 저장 버튼 대신 바로 알려준다(로그인한 경우만)
      if (lk.mainBuildings.length <= 1) void fetch("/api/assets").then((r) => (r.ok ? r.json() : null)).then((d) => {
        const own = (d?.assets as { id: string; pnu: string }[] | undefined)?.find((x) => x.pnu === lk.pnu);
        if (own) { setWatchId(own.id); setWatch("existing"); }
      }).catch(() => {});
      if (!retry) goStep("target");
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
      const out = await api<{ saved: { id: string; created: boolean } }>(`/api/lookups/${lookup.id}/watch`, {
        method: "POST", body: { buildingKey, costsSeparable },
      });
      setWatchId(out.saved.id);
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
      const to = `/analyses/${out.id}${out.saved ? `?saved=${out.saved.created ? "new" : "existing"}` : ""}`;
      // 쌓인 질문 기록을 걷어 내고 이동: 결과에서 뒤로 가면 주소 화면 한 번이면 된다
      try { sessionStorage.setItem("flow-done", "1"); } catch {}
      const depth = window.history.state?.flowDepth ?? 0;
      if (depth > 0) {
        let moved = false;
        const move = () => { if (!moved) { moved = true; leaving.current = null; router.replace(to); } };
        leaving.current = move;
        window.history.go(-depth);
        setTimeout(move, 700); // 브라우저가 뒤로 가기를 처리하지 않아도 결과로 넘어간다(‘계산하고 있어요’에 멈추지 않게)
      } else router.replace(to);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  const set = <K extends keyof Answers>(k: K, v: Answers[K]) => setA((s) => ({ ...s, [k]: v }));
  const auto = a.accessFrom === "road"; // 앞 도로 자료로 채웠으면 차량 진입 질문을 건너뛴다
  const total = auto ? 4 : 5;
  // 실제로 보이는 화면만 센다(앞 도로 자료가 있으면 차량 진입 질문이 없다)
  const shown = ORDER.filter((x) => x !== "intro" && !(x === "q4" && auto));
  const idx = shown.indexOf(step === "intro" ? "target" : step);
  const multi = (lookup?.mainBuildings.length ?? 0) > 1;
  // 부산 단독·다가구주택이 아니면 다음 단계·내 자산 저장을 막는다(서버도 같은 규칙)
  const noRegister = !!lookup && !lookup.buildings.ok && lookup.buildings.error.kind === "no_result"; // 건축물대장에 없는 집은 계산할 수 없다
  const wrongType = !!lookup?.checks.some((c) => (c.key === "type" || c.key === "busan") && c.status === "fail");

  const notTarget = wrongType || noRegister;

  return (
    <div className="mx-auto max-w-md md:max-w-2xl">
      <ol className="mb-6 flex gap-1" aria-label={`진행 단계 ${idx + 1}/${shown.length}: ${STEP_LABEL[step]}`}>
        {GROUPS.map((g) => {
          const own = g.steps.filter((x) => shown.includes(x)), first = shown.indexOf(own[0]), last = shown.indexOf(own[own.length - 1]);
          const state = idx > last ? "done" : idx >= first ? "now" : "todo";
          return (
            <li key={g.label} className="flex-1">
              <span className={`block h-1.5 overflow-hidden rounded-full ${state === "done" ? "bg-sign" : "bg-line"}`}>
                {state === "now" && <span className="block h-full rounded-full bg-sign" style={{ width: `${Math.round(((idx - first + 1) / (last - first + 1)) * 100)}%` }} />}
              </span>
              <span className={`mt-1.5 block text-[14px] font-bold ${state === "now" ? "text-sign" : "text-subtle"}`}>{g.label}</span>
            </li>
          );
        })}
      </ol>
      {error && <div className="mb-4"><Notice tone="bad">{error}</Notice></div>}

      {step === "address" && (
        <div className="space-y-5">
          <h1 className="text-[26px] font-bold leading-tight tracking-tight">빈집 주소를 알려주세요</h1>
          {limit && (
            <div role="alert" className="fig-card p-5">
              <p className="text-[17px] font-bold">{limit === "guest" ? "무료 1번을 다 썼어요" : "오늘 볼 수 있는 10번을 다 썼어요"}</p>
              <p className="mt-1 text-[15px] text-muted">{limit === "guest" ? "로그인하면 하루 10번까지 볼 수 있어요." : "내일 다시 조회할 수 있어요. 본 결과는 내 자산에 있어요."}</p>
              <Link href={limit === "guest" ? "/login?error=guest_limit&next=/analyze" : "/my"} className="press mt-4 flex h-12 items-center justify-center fig-cta">{limit === "guest" ? "로그인" : "내 자산 보기"}</Link>
            </div>
          )}
          {!limit && <AddressSign value={q} onChange={setQ} onSubmit={(t) => void search(t)} busy={busy} autoFocus={!initialQuery} cta="주소 검색하기" example={!found && !busy} />}
          {found && !found.ok && <ProviderErrorBox error={found.error} title="주소 검색" />}
          {!limit && found?.ok && (
            <section aria-label="주소 후보">
              {found.meta.note && <Notice tone="warn">{found.meta.note}</Notice>}
              {found.data.length === 0 && <Notice>검색 결과가 없어요. 동네 이름과 번호를 함께 적어 보세요. 예: 수영구 장대골로31번길 19</Notice>}
              {found.data.length > 0 && !busy && <p className="mb-2 text-[14px] text-subtle">{found.data.length >= 20 ? "결과가 많아요. 건물번호까지 적으면 바로 찾아요" : `${found.data.length}개의 검색 결과가 있어요`}</p>}
              {!busy && <ul className="space-y-2">
                {found.data.map((ad) => (
                  <li key={ad.id}>
                    <button type="button" disabled={busy} onClick={() => choose(ad)} className="press fig-pick flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left disabled:opacity-60">
                      <span>
                        <span className="block text-[14px] font-semibold">{ad.roadAddr}</span>
                        <span className="flex flex-wrap items-center gap-1.5 text-[17px] font-bold">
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

      {(step === "target" || step === "intro") && lookup && (
        <div className="space-y-6">
          <AddressPlate big title={plateTitle(lookup.address.jibunAddr, lookup.address.roadAddr)} sub={lookup.address.roadAddr} />
          <PublicInfo lookup={lookup} onWall busy={busy} onRetry={() => void choose(lookup.address, true)} />
          {multi && !notTarget && (
            <fieldset className="space-y-2 rounded-2xl bg-warn-soft p-5">
              <legend className="sr-only">분석 대상 건물</legend>
              <p className="text-[16px] font-bold">분석할 건물을 골라 주세요</p>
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
          {notTarget || (lookup.mainBuildings.length <= 1 && !costsSeparable) ? null : watch === "new" || watch === "existing" ? (
            <div className="flex items-center justify-between gap-3 fig-card p-4">
              <p className="text-[15px] font-bold">✓ {watch === "new" ? "내 자산에 저장했어요" : "이미 내 자산에 있어요"}</p>
              <Link href={watchId ? `/my/${watchId}` : "/my"} className="grid min-h-11 shrink-0 place-items-center text-[14px] font-bold text-brand-strong">내 자산 보기 ›</Link>
            </div>
          ) : (
            <button type="button" onClick={() => void saveWatch()} disabled={watch === "saving" || (multi && !buildingKey)}
              className="press flex h-12 w-full items-center justify-center gap-2 fig-card text-[15px] font-bold disabled:opacity-50">
              <span aria-hidden className="text-brand">＋</span>{watch === "saving" ? "저장하는 중…" : "내 자산에 저장하기"}
            </button>
          )}
          {wrongType && (
            <Notice tone="bad">폭싹은 <b>부산의 단독·다가구주택</b>만 분석해요. 다른 주소를 찾아 주세요.</Notice>
          )}
          <BottomBar>
            {!notTarget && <Button variant="secondary" size="lg" className="w-28" onClick={back}>다른 주소</Button>}
            {notTarget
              ? <Button size="lg" className="flex-1" onClick={back}>다른 주소 찾기</Button>
              : <Button size="lg" className="flex-1" disabled={multi && !buildingKey} onClick={() => setStep("intro")}>맞아요, 다음</Button>}
          </BottomBar>
        </div>
      )}

      {step === "intro" && (
        <IntroCard total={total} onNext={() => goStep("q1")} onClose={() => setStep("target")} />
      )}

      {step === "q1" && (
        <QPage key="q1" total={total} n={1} title="누구 명의인가요?" back={back} next={() => goStep("q2")} disabled={!a.ownership || a.ownership === "joint"}>
          <Options name="ownership" value={a.ownership} onChange={(v) => set("ownership", v)}
            options={[["single", "단독 소유", "상속받았어도 혼자 명의면 여기"], ["joint", "공동 소유", "가족·형제와 함께 명의"], ["other", "기타·잘 모르겠어요"]]} />
          {a.ownership === "joint" && <Tell bad>팔거나 철거하려면 소유자 모두의 동의가 필요해서 금액 비교를 할 수 없어요.</Tell>}
          {a.ownership === "other" && <Tell>부동산 전체로 비교해 드려요. 나눠 가진 내 몫은 계산하지 않아요.</Tell>}
          {(a.corporate || a.ownerMismatch) && <Tell bad>{a.corporate ? "법인 명의는 세금과 비용이 달라" : "건물과 땅 주인이 다르면 받을 사람이 달라"} 금액 비교를 할 수 없어요.</Tell>}
          <fieldset className="mt-4 rounded-[14px] bg-fill px-4 py-2 text-[15px]">
            <legend className="sr-only">해당하면 선택</legend>
            <label className="flex min-h-11 items-center gap-3"><input type="checkbox" className="h-5 w-5 accent-[#ac4838]" checked={!!a.corporate} onChange={(e) => set("corporate", e.target.checked)} />법인 명의예요</label>
            <label className="flex min-h-11 items-center gap-3"><input type="checkbox" className="h-5 w-5 accent-[#ac4838]" checked={!!a.ownerMismatch} onChange={(e) => set("ownerMismatch", e.target.checked)} />건물과 땅의 주인이 달라요</label>
          </fieldset>
        </QPage>
      )}

      {step === "q2" && (
        <QPage key="q2" total={total} n={2} title="집이 비어 있나요?" back={back} next={() => goStep("q3")} disabled={!a.usage}>
          <Options name="usage" value={a.usage} onChange={(v) => set("usage", v)}
            options={[["vacant", "비어 있어요", "짐만 남은 집도 여기"], ["occupied", "사람이 살고 있어요", "세입자나 다른 사람"], ["unknown", "잘 모르겠어요"]]} />
          {a.usage === "occupied" && <Tell bad>사는 사람의 이사·보증금 문제가 먼저라 금액 비교를 할 수 없어요.</Tell>}
        </QPage>
      )}

      {step === "q3" && (
        <QPage key="q3" total={total} n={3} title="건물 상태는 어떤가요?" back={back} next={() => goStep(auto ? "q5" : "q4")} disabled={!a.condition}>
          <Options name="condition" value={a.condition} onChange={(v) => set("condition", v)}
            options={[["usable", "괜찮아요", "그대로 쓰거나 조금만 고치면 돼요"], ["old", "낡았어요", "큰 공사가 필요해요"], ["severe", "아주 심해요", "폐가에 가까워요"], ["unknown", "잘 모르겠어요"]]} />
          {a.condition === "unknown" && <Tell>상태 보정 없이 기본값으로 계산해요.</Tell>}
        </QPage>
      )}

      {step === "q4" && (
        <QPage key="q4" total={total} n={4} title="집 앞까지 공사차가 들어오나요?" back={back} next={() => goStep("q5")} disabled={!a.access}>
          <Options name="access" value={a.access} onChange={(v) => set("access", v)}
            options={[["good", "잘 들어와요"], ["narrow", "들어오지만 좁아요"], ["none", "못 들어와요"], ["unknown", "잘 모르겠어요"]]} />
        </QPage>
      )}

      {step === "q5" && (
        <QPage key="q5" total={total} n={auto ? 4 : 5} title="어떻게 팔고 싶으세요?" back={back} next={() => goStep("checks")} disabled={!a.direction}>
          <Options name="direction" value={a.direction} onChange={(v) => set("direction", v)}
            options={[["recovery", "늦어도 더 받고 싶어요"], ["fast", "빨리 팔고 싶어요"], ["undecided", "아직 모르겠어요"]]} />
        </QPage>
      )}

      {step === "checks" && (
        <QPage key="checks" extra={1} title="아는 것만 골라 주세요" back={back} next={() => goStep("notes")} label={Object.values(a.checks ?? {}).some(Boolean) ? "다음" : "건너뛰기"}>
          <CheckList value={a.checks} onChange={(v) => set("checks", v)} />
        </QPage>
      )}

      {step === "notes" && (
        <QPage key="notes" extra={2} title="더 알려 줄 내용이 있나요?" back={back} next={() => void submit()} disabled={busy} label={busy ? "계산하고 있어요…" : a.notes?.trim() ? "결과 보기" : "건너뛰고 결과 보기"}>
          <label htmlFor="notes" className="-mt-3 mb-3 block text-[15px] text-muted">집 상태에서 걱정되는 점이나 고친 곳을 적어 주세요. 없으면 비워 두세요.</label>
          <textarea id="notes" value={a.notes ?? ""} onChange={(e) => set("notes", e.target.value)} rows={6} maxLength={2000} aria-describedby="notes-privacy"
            placeholder="예: 비 오면 안방에 물이 새고, 차는 골목 입구까지만 들어와요."
            className="block w-full resize-none rounded-[14px] bg-white p-4 text-[17px] leading-relaxed ring-1 ring-line outline-none focus:ring-2 focus:ring-brand" />
          <p id="notes-privacy" className="mt-3 text-[14px] leading-relaxed text-subtle">이름·전화번호는 쓰지 마세요. AI(Gemini·Claude)가 읽고 점수를 매겨요.</p>
        </QPage>
      )}
    </div>
  );
}

/** 답을 고른 바로 그 자리에서 결과가 어떻게 달라지는지 알린다 */
const Tell = ({ bad, children }: { bad?: boolean; children: React.ReactNode }) => <p role="status" className={`mt-4 rounded-[14px] px-4 py-3.5 text-[15px] ${bad ? "bg-bad-soft text-bad" : "bg-warn-soft text-warn"}`}>{children}</p>;

/** 질문 전 안내 창(피그마): 집 정보 화면을 어둡게 하고 흰 카드 하나 */
function IntroCard({ total, onNext, onClose }: { total: number; onNext: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); }, []);
  return (
    <dialog ref={ref} aria-labelledby="intro-title" onCancel={onClose} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="m-auto w-[calc(100%-40px)] max-w-[360px] rounded-[14px] bg-white p-0 text-ink backdrop:bg-black/35">
      <div className="p-4">
        <h2 id="intro-title" className="px-3 pt-1 text-[21px] font-bold text-ink">잠깐, 질문이 있어요</h2>
        <p className="mb-6 mt-1 px-3 text-[14px]">질문 {total}개와 건너뛸 수 있는 화면 2개예요</p>
        <button type="button" onClick={onNext} className="press fig-cta h-[51px] w-full text-[16px]">질문 시작하기</button>
      </div>
    </dialog>
  );
}

/** 질문 한 장: 한 화면에 질문 하나, 아래에 이전·다음 */
function QPage({ n, extra, total = 5, title, back, next, disabled, label = "다음", children }: {
  n?: number; extra?: number; total?: number; title: string; back: () => void; next: () => void; disabled?: boolean; label?: string; children: React.ReactNode;
}) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => { window.scrollTo(0, 0); ref.current?.focus({ preventScroll: true }); }, []);
  return (
    <section className="fig-card p-5">
      <p className="text-[14px] font-bold text-subtle">{n ? `질문 ${n} / ${total}` : `선택 ${extra} / 2 (건너뛸 수 있어요)`}</p>
      <h2 ref={ref} tabIndex={-1} className="mb-5 mt-1 text-[23px] font-bold leading-snug tracking-tight outline-none">{title}</h2>
      {children}
      <BottomBar>
        <Button variant="secondary" size="lg" className="w-28" onClick={back}>이전</Button>
        <Button size="lg" className="flex-1" onClick={next} disabled={disabled}>{label}</Button>
      </BottomBar>
    </section>
  );
}

function Options<T extends string>({ name, value, options, onChange }: { name: string; value?: string | null; options: [T, string, string?][]; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" className="space-y-2.5">
      {options.map(([v, label, desc]) => {
        const on = value === v;
        return (
          <label key={v} className={`press flex min-h-14 cursor-pointer items-center gap-3 rounded-[14px] px-4 py-2.5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-sign ${on ? "bg-brand-soft ring-2 ring-brand" : "bg-white ring-1 ring-line"}`}>
            <input type="radio" name={name} className="sr-only" checked={on} onChange={() => onChange(v)} />
            <span className="flex-1"><span className="block text-[17px] font-bold">{label}</span>{desc && <span className="block text-[14px] text-muted">{desc}</span>}</span>
            <span aria-hidden className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[14px] font-bold text-white ${on ? "bg-brand" : "ring-2 ring-line"}`}>{on ? "✓" : ""}</span>
          </label>
        );
      })}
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
      <p className="text-[16px] font-bold">공공자료 6종을 확인하고 있어요</p>
      <p className="mt-0.5 text-[14px] text-subtle">기관 서버 상태에 따라 5~15초 걸려요.</p>
      <ul className="mt-3 space-y-1.5 text-[14px]">
        {LOOKUP_STEPS.map((label, i) => (
          <li key={label} className={`flex items-center gap-2 ${i > n ? "text-subtle" : "text-ink"}`}>
            <span aria-hidden className={`grid h-5 w-5 place-items-center rounded-full text-[14px] font-bold ${i < n ? "bg-sign text-white" : i === n ? "border-2 border-sign border-t-transparent animate-spin motion-reduce:animate-none" : "bg-fill"}`}>{i < n ? "✓" : ""}</span>
            {label}
          </li>
        ))}
      </ul>
    </div>
  );
}
