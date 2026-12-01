"use client";

import { Tip } from "./Tip";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { ConditionAssessment } from "@/lib/api";
import { api, type Analysis, type Compare, type Reference, type User } from "@/lib/api";
import { formatWon } from "@/lib/format";
import { toast } from "@/lib/toast";
import { AnswersEditor } from "./AnswersEditor";
import { LEGAL_KEYS, Verdict } from "./Verdict";
import { LineChart } from "./LineChart";
import { AddressPlate, plateTitle } from "./AddressSign";
import { SharePanel } from "./SharePanel";
import { PublicInfo } from "./PublicInfo";
import { Button, Notice, SampleBanner } from "./ui";

const w = (v: number | null | undefined) => (v == null ? "미확인" : formatWon(v));
const pair = (p: [number, number] | null | undefined) => (!p ? "미확인" : p[0] === p[1] ? w(p[0]) : `${w(p[0])} ~ ${w(p[1])}`);

export function ResultView({ id }: { id: string }) {
  const params = useSearchParams();
  const [data, setData] = useState<Analysis | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<string | null>(params.get("saved"));
  const [tab, setTabState] = useState<Tab>(() => TAB_LIST.find(([k]) => k === params.get("tab"))?.[0] ?? "summary");

  function setTab(t: Tab) {
    setTabState(t);
    window.history.replaceState(window.history.state, "", `/analyses/${id}${t === "summary" ? "" : `?tab=${t}`}`); // 뒤로 가기·새로고침에도 보던 탭 유지
  }

  useEffect(() => {
    api<Analysis>(`/api/analyses/${id}`).then(setData).catch((e) => setError(e.message));
    api<{ user: User | null }>("/api/auth/me").then((r) => setUser(r.user)).catch(() => {});
  }, [id]);

  if (error) return <div className="mx-auto max-w-xl py-10 text-center"><p className="text-[20px] font-extrabold">결과를 열 수 없어요</p><p className="mt-2 text-muted">{error}</p></div>;
  if (!data) return <div className="mx-auto max-w-3xl space-y-3" aria-busy="true"><span className="sr-only">불러오는 중</span>{[0, 1, 2].map((i) => <div key={i} className="h-40 animate-pulse rounded-2xl bg-fill" />)}</div>;

  const r = data.result;
  const cmp: Compare | null = r.calc ? r.calc.withoutSupport : null;
  const blocked = data.eligibility.holdReasons.some((h) => LEGAL_KEYS.some((k) => h.includes(k)));

  return (
    <div className="mx-auto max-w-xl space-y-4 pb-6">
      {data.mode === "sample" && <SampleBanner />}

      <header className="space-y-2">
        <h1 className="sr-only">{data.address.roadAddr}</h1>
        <AddressPlate big title={plateTitle(data.address.jibunAddr, data.address.roadAddr)} sub={data.address.roadAddr} />
      </header>

      <DataIssue data={data} onDone={setData} />
      <Verdict data={data} />
      <WatchCta share={!!cmp && !blocked} data={data} user={user} saved={saveState} onSaved={() => setSaveState("new")} />

      <div id="result-tabs" />
      <ResultTabs tab={tab} setTab={setTab} blocked={blocked} />

      {tab === "summary" && (
        <div className="space-y-4">
          {!blocked && <section aria-labelledby="cmp" className="panel">
            <h2 id="cmp" className="text-[18px] font-extrabold">남는 돈은 이렇게 계산했어요</h2>
            {cmp ? <CompareTable data={data} cmp={cmp} /> : <Notice>주변 거래 자료가 없어 비교할 수 없어요.</Notice>}
          </section>}
          {!blocked && cmp && <Breakeven cmp={cmp} known={!!r.calc?.demolitionKnown} costsComplete={!!r.calc?.costsComplete} />}
          {!blocked && <Heard data={data} onDone={setData} />}
          {!blocked && <Evidence data={data} />}
          {!blocked && <NextSteps go={setTab} better={cmp && r.calc?.demolitionKnown && Math.abs(cmp.base.delta) >= 0.03 * Math.max(Math.abs(cmp.base.N_H), Math.abs(cmp.base.N_L), 1) ? (cmp.base.delta > 0 ? "demolish" : cmp.base.delta < 0 ? "broker" : null) : null} />}
          <details id="answers-box" className="panel group" open={(data.answers as { draft?: boolean }).draft || blocked || undefined}>
            <summary className="flex cursor-pointer list-none items-center justify-between text-[16px] font-extrabold">
              질문 답 바꾸기<span aria-hidden className="text-subtle transition group-open:rotate-90">›</span>
            </summary>
            <div className="mt-3"><AnswersEditor key={`a-${data.updatedAt}`} data={data} onSaved={setData} /></div>
          </details>
        </div>
      )}

      {tab === "price" && (
        <div className="space-y-4">
          <section aria-labelledby="ref" className="panel">
            <h2 id="ref" className="text-[18px] font-extrabold">예상 집값·땅값<Tip title="예상 집값·땅값"><p>주변 거래 비교, 땅값 + 남은 건물값, 공시가격 비율의 세 방법을 함께 계산해요.</p><p>공인중개사가 쓰는 방법과 비슷하지만 감정평가는 아니에요.</p></Tip></h2>
            <div className="mt-2 divide-y divide-line">
              <RefCard r={data.reference.house} title="그대로 팔 때 예상가" />
              <RefCard r={data.reference.land} title="철거 후 땅 예상가" />
            </div>
          </section>
          <PriceTrend data={data} />
        </div>
      )}

      {tab === "demolish" && (
        <div className="space-y-4">
          {blocked ? <Notice>권리·대상 문제를 먼저 정리해야 해서 철거비를 계산하지 않았어요.</Notice> : <DemolitionEstimate data={data} />}
          <Programs />
        </div>
      )}

      {tab === "broker" && <BrokerConnect data={data} user={user} />}

      {tab === "info" && (
        <section className="panel space-y-5">
          <PublicInfo compact lookup={{ ...data.public, address: data.address, pnu: data.pnu, checks: data.checks, mode: data.mode,
            houseTrades: data.tradeStatus.houseTrades, landTrades: data.tradeStatus.landTrades } as never} />
          <div>
            <h3 className="font-bold">팔기 전에 확인할 것</h3>
            <ul className="mt-1 list-disc pl-5 text-[14px] text-muted">{data.eligibility.confirmations.map((c) => <li key={c}>{c.replace(/\(.*?\)/g, "").replace(/ — .*$/, "")}</li>)}</ul>
            <p className="mt-2 text-[13px] text-subtle">{new Date(data.updatedAt).toLocaleDateString("ko-KR")} 기준으로 계산했어요.</p>
          </div>
        </section>
      )}
    </div>
  );
}

const TAB_LIST = [["summary", "요약"], ["price", "가격"], ["demolish", "철거"], ["broker", "중개사"], ["info", "집 정보"]] as const;
/** 탭을 바꾸면 새 내용의 처음이 보이게, 이미 탭 아래로 내려온 경우에만 올린다 */
function toTabs() {
  const el = document.getElementById("result-tabs");
  if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ behavior: "smooth" });
}
type Tab = (typeof TAB_LIST)[number][0];

// 결과 화면 탭(위에 붙어 따라옴). 한 번에 한 구역만 보여 화면을 가볍게.
function ResultTabs({ tab, setTab, blocked }: { tab: Tab; setTab: (t: Tab) => void; blocked: boolean }) {
  const list = blocked ? TAB_LIST.filter(([k]) => k !== "price") : TAB_LIST;
  return (
    <div role="tablist" aria-label="결과 보기" className="sticky top-[calc(48px+env(safe-area-inset-top))] z-20 -mx-4 bg-[#ecf4f5]/95 px-4 py-2 backdrop-blur">
      <div className="grid rounded-xl bg-fill-strong p-1" style={{ gridTemplateColumns: `repeat(${list.length}, minmax(0, 1fr))` }}>
        {list.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => { setTab(k); toTabs(); }}
            className={`h-11 rounded-lg text-[14px] font-bold transition ${tab === k ? "bg-surface text-ink shadow-sm" : "text-muted"}`}>{label}</button>
        ))}
      </div>
    </div>
  );
}

// 계산에 쓴 자료: 무엇을 몇 건 썼고 무엇이 빠졌는지 그대로 보여준다(없는 자료를 좋게 꾸미지 않는다)
function Evidence({ data }: { data: Analysis }) {
  const trade = (k: "houseTrades" | "landTrades", r: Reference): [boolean, string] => {
    const st = data.tradeStatus[k], n = r.decisions.filter((d) => d.included).length;
    if (!st.ok) return [false, "불러오지 못함"];
    if (!n) return [false, "비교할 거래 없음"];
    const base = `${n}건 비교`;
    if (n < 3) return [false, `${n}건뿐`];
    return st.failedMonths?.length ? [false, `${base}, 일부 달 빠짐`] : [true, base];
  };
  const b = data.public.building;
  const rows: [string, string, [boolean, string]][] = [
    ["주변 집 실거래", "국토교통부", trade("houseTrades", data.reference.house)],
    ["주변 땅 실거래", "국토교통부", trade("landTrades", data.reference.land)],
    ["토지·공시지가", "국토교통부", data.public.land.ok ? [true, "확인"] : [false, "불러오지 못함"]],
    ["건축물대장", "국토교통부", data.public.buildings.ok ? (b ? [true, "확인"] : [false, "등록된 건물 없음"]) : [false, "불러오지 못함"]],
  ];
  const missing = rows.filter((x) => !x[2][0]).length;
  return (
    <section className="fig-card p-5" aria-labelledby="evi">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="evi" className="text-[18px] font-extrabold">계산에 쓴 자료</h2>
        <span className="tabular shrink-0 text-[13px] text-subtle">{new Date(data.updatedAt).toLocaleDateString("ko-KR")} 계산</span>
      </div>
      <ul className="mt-3 grid grid-cols-2 gap-2">
        {rows.map(([name, , [ok, text]]) => (
          <li key={name} className="rounded-[9px] bg-fill px-3.5 py-3">
            <span className="block text-[13px] text-muted">{name}</span>
            <span className={`mt-0.5 block text-[15px] font-bold ${ok ? "text-good" : "text-warn"}`}><span aria-hidden>{ok ? "✓ " : "! "}</span>{text}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[13px] text-subtle">출처 국토교통부{missing > 0 && ", !는 오차가 클 수 있어요"}</p>
    </section>
  );
}

// 내가 쓴 글 가운데 점수가 된 부분
const Quote = ({ text }: { text: string }) => <span className="mt-1 block w-fit rounded-md bg-fill px-2 py-0.5 text-[14px]">내가 쓴 글 “{text}”</span>;

// AI가 글을 못 읽었을 때: 이유를 알리고 그 자리에서 다시 읽게 한다
function AiRetry({ data, why, onDone }: { data: Analysis; why?: "limit" | "busy" | null; onDone: (a: Analysis) => void }) {
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    try {
      const { scope, ...answers } = data.answers; // eslint-disable-line @typescript-eslint/no-unused-vars
      const d = await api<Analysis>(`/api/analyses/${data.id}`, { method: "PUT", body: { answers } });
      const got = d.reference.house.condition?.source === "ai";
      toast(got ? "AI가 글을 다시 읽었어요" : "AI가 아직 응답하지 않아요. 잠시 뒤 다시 눌러 주세요.", got ? {} : { tone: "bad" });
      onDone(d);
    } catch (e) { toast((e as Error).message, { tone: "bad" }); } finally { setBusy(false); }
  }
  return (
    <div className="mt-2 rounded-[9px] bg-warn-soft px-3.5 py-3">
      <p className="text-[14px] font-bold text-warn">{why === "limit" ? "오늘 쓸 수 있는 AI 횟수를 다 썼어요" : "AI가 글을 읽지 못했어요"}</p>
      <p className="text-[13px] text-muted">키워드로 대신 읽어서 놓친 내용이 있을 수 있어요.</p>
      {why !== "limit" && <button type="button" disabled={busy} onClick={() => void run()} className="press mt-2 min-h-11 rounded-[9px] bg-white px-4 text-[14px] font-bold ring-1 ring-line disabled:opacity-60">{busy ? "AI가 읽는 중…" : "AI로 다시 읽기"}</button>}
    </div>
  );
}

// 내 답변이 집값에 어떻게 들어갔는지: 고른 답과 쓴 글을 나눠 항목마다 점수로 보여준다. 반영하지 않은 내용도 이유와 함께 남긴다.
function Heard({ data, onDone }: { data: Analysis; onDone: (a: Analysis) => void }) {
  const c = data.reference.house.condition;
  const { baseValue: base, value } = data.reference.house;
  if (!c) return null;
  const answers = c.items.filter((i) => i.key !== "demand");
  const fromText = (i: (typeof answers)[number]) => (i.from ? i.from === "text" : !/^(질문|체크):/.test(i.evidence));
  const picked = answers.filter((i) => !fromText(i)), text = answers.filter(fromText);
  const ignored = c.heard?.filter((h) => !h.used) ?? [];
  const row = (i: (typeof answers)[number]) => {
    const p = i.points ?? i.score;
    return (
      <li key={i.key} className="flex items-baseline justify-between gap-3 py-2 text-[15px]">
        <span className="min-w-0"><b className="font-semibold">{i.evidence.replace(/^(질문|체크): ?/, "")}</b> {i.label !== i.evidence && <span className="text-[13px] text-subtle">{i.label}</span>}{i.quotes?.map((q) => <Quote key={q} text={q} />)}</span>
        <span className={`tabular shrink-0 font-bold ${p > 0 ? "text-good" : "text-bad"}`}>{p > 0 ? "+" : ""}{p}점</span>
      </li>
    );
  };
  return (
    <section className="panel" aria-labelledby="heard">
      <h2 id="heard" className="text-[18px] font-extrabold">내 답변이 이렇게 반영됐어요</h2>
      <h3 className="mt-3 text-[14px] font-bold text-muted">고른 답</h3>
      {picked.length ? <ul className="divide-y divide-line">{picked.map(row)}</ul> : <p className="py-2 text-[15px] text-muted">집값을 바꾼 답이 없어요</p>}
      <h3 className="mt-3 text-[14px] font-bold text-muted">쓴 글 {c.notes && <span className="font-normal text-subtle">{c.source === "ai" ? "AI가 읽음" : "AI 없이 키워드로 읽음"}</span>}</h3>
      {!c.notes ? <p className="py-2 text-[15px] text-muted">적은 글이 없어요</p> : (
        <>
          <blockquote className="mt-2 line-clamp-4 whitespace-pre-line rounded-[9px] bg-fill px-4 py-3 text-[15px]">{c.notes}</blockquote>
          <ul className="divide-y divide-line">
            {text.map(row)}
            {ignored.map((h) => (
              <li key={h.code} className="py-2 text-[15px]">
                <span className="flex items-baseline justify-between gap-3"><b className="font-semibold">{h.label}</b><span className="shrink-0 text-[14px] text-subtle">따로 반영 안 함</span></span>
                {h.quote && <Quote text={h.quote} />}<span className="block text-[13px] text-subtle">{h.why}</span>
              </li>
            ))}
          </ul>
          {!text.length && !ignored.length && <p className="py-2 text-[15px] text-muted">글에서 집값에 영향을 줄 내용을 찾지 못했어요</p>}
          {c.source === "rules" && <AiRetry data={data} why={c.aiMissed} onDone={onDone} />}
        </>
      )}
      {base != null && value != null && (
        <p className="tabular mt-3 flex flex-wrap items-baseline justify-between gap-x-3 border-t border-line pt-3 text-[15px]">
          <span className="text-muted">예상 집값{answers.length < c.items.length && "(주변 거래 감점 포함)"}</span><span>{formatWon(base)} <span aria-label="에서">→</span> <b>{formatWon(value)}</b></span>
        </p>
      )}
      <a href="#answers-box" className="mt-3 inline-flex min-h-10 items-center text-[14px] font-bold text-brand-strong underline underline-offset-4"
        onClick={() => { const d = document.getElementById("answers-box"); if (d instanceof HTMLDetailsElement) d.open = true; }}>답이 다르면 고치기</a>
    </section>
  );
}

// 내 자산 저장 + 이 기기 알림. 로그인 전에는 로그인 유도.
function WatchCta({ share, data, user, saved, onSaved }: { share: boolean; data: Analysis; user: User | null; saved: string | null; onSaved: () => void }) {
  const [watch, setWatch] = useState<string | null | undefined>(undefined); // undefined 확인 중 · null 저장 전
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!user) return;
    fetch("/api/assets").then((r) => (r.ok ? r.json() : null)).then((d) => {
      const list: { id: string; pnu: string; analysis_id: string }[] = d?.assets ?? [];
      setWatch((list.find((a) => a.analysis_id === data.id) ?? list.find((a) => a.pnu === data.pnu))?.id ?? null);
    }).catch(() => {});
  }, [user, saved, data.id, data.pnu]);
  if (!user) {
    return (
      <Link href={`/login?why=save&next=/analyses/${data.id}`} className="flex items-center justify-between gap-3 fig-card p-4">
        <span><b className="block text-[15px]">내 자산에 저장할까요?</b><span className="text-[14px] text-subtle">로그인하면 저장하고 가격 알림을 받아요</span></span>
        <span className="shrink-0 grid min-h-11 place-items-center rounded-[9px] bg-brand px-4 text-[14px] font-bold text-white">로그인</span>
      </Link>
    );
  }
  if (watch === null) {
    return (
      <div className="flex items-center justify-between gap-3 fig-card p-4">
        <span><b className="block text-[15px]">내 자산으로 저장할까요?</b><span className="text-[14px] text-subtle">저장하면 가격이 바뀔 때 알려드려요</span></span>
        <Button className="shrink-0" disabled={busy} onClick={async () => {
          setBusy(true);
          try { const r = await api<{ id: string }>(`/api/analyses/${data.id}/save`, { method: "POST" }); setWatch(r.id); onSaved(); }
          catch (e) { toast((e as Error).message, { tone: "bad" }); } finally { setBusy(false); }
        }}>저장</Button>
      </div>
    );
  }
  if (!watch) return null;
  const btn = "press grid min-h-11 place-items-center rounded-[9px] text-[15px] font-bold";
  return (
    <section className="fig-card p-4" aria-label="이 집으로 할 수 있는 일">
      <div className={`grid gap-2 ${share ? "grid-cols-2" : ""}`}>
        <Link href={`/my/${watch}`} className={`${btn} bg-fill`}>내 자산에서 보기</Link>
        {share && <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={`${btn} ${open ? "bg-ink text-white" : "bg-fill"}`}>결과 공유</button>}
      </div>
      {open && <div className="mt-4 border-t border-line pt-4"><SharePanel analysisId={data.id} /></div>}
    </section>
  );
}

// 위에 붙어 따라오는 구역 이동 탭. 지금 보이는 구역을 표시한다.
function Explain({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="mt-1"><Tip title={title} label={title}>{children}</Tip></div>;
}

function CompareTable({ data, cmp }: { data: Analysis; cmp: Compare }) {
  const b = cmp.base, r = data.result;
  const known = !!r.calc?.demolitionKnown;
  const rows: [string, string, string][] = [
    ["예상 판매가", w(b.H), w(b.L)],
    ["철거비", "—", known ? `− ${w(b.D)}` : "미확인"],
    ["중개보수", `− ${w(b.M_H)}`, `− ${w(b.M_L)}`],
  ];
  const better = known ? (b.delta > 0 ? "L" : b.delta < 0 ? "H" : null) : null;
  return (
    <div className="mt-3">
      <table className="tabular w-full table-fixed text-[14px] sm:text-[14px]">
        <caption className="sr-only">그대로 팔 때와 철거 후 땅으로 팔 때 비교</caption>
        <colgroup><col className="w-[30%]" /><col /><col /></colgroup>
        <thead>
          <tr className="text-left text-[13px] text-subtle">
            <th className="pb-2 font-semibold"></th>
            <th className="pb-2 font-bold">그대로 팔 때</th>
            <th className="pb-2 font-bold">철거 후 땅</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([k, h, l]) => (
            <tr key={k} className="border-t border-line">
              <th scope="row" className="py-2.5 pr-2 text-left font-semibold text-muted">{k}</th>
              <td className="py-2.5 pr-2">{h}</td>
              <td className={`py-2.5 ${l === "미확인" ? "text-bad" : ""}`}>{l}</td>
            </tr>
          ))}
          <tr className="border-t-2 border-ink/15 text-[14px] sm:text-[15px]">
            <th scope="row" className="py-3 pr-2 text-left font-extrabold">남는 돈</th>
            <td className={`py-3 pr-2 font-extrabold ${better === "H" ? "text-brand-strong" : ""}`}>{w(b.N_H)}</td>
            <td className={`py-3 font-extrabold ${better === "L" ? "text-brand-strong" : ""}`}>{known ? w(b.N_L) : "—"}</td>
          </tr>
        </tbody>
      </table>
      {known && cmp.overlap && <p className="mt-1 text-[13px] text-warn">예상 범위가 겹쳐서 결과가 바뀔 수 있어요.</p>}
      <div className="mt-2">
        <Explain title="계산식·범위·빠진 비용">
          <p>그대로 팔 때 = 예상 판매가 − 중개보수 (범위 {pair(cmp.ranges.N_H)})</p>
          {known && <p>철거 후 = 예상 땅값 − 예상 철거비 − 중개보수 (범위 {pair(cmp.ranges.N_L)})</p>}
          <p>중개보수: {r.brokerageRule.name}({r.brokerageRule.effective} 시행) 상한요율.</p>
          <p>빠진 비용: 세금, 보유·관리비, 금융비, 짐 정리비, 과거 취득비용, 대출·보증금 정산. 최종 실수령액이 아니에요.</p>
        </Explain>
      </div>
    </div>
  );
}

// 철거비 손익분기점 하나만: 철거비가 이 금액보다 적으면 철거 후 판매가 유리
function Breakeven({ cmp, known }: { cmp: Compare; known: boolean; costsComplete?: boolean }) {
  const b = cmp.base;
  return (
    <section className="panel" aria-labelledby="be">
      <p id="be" className="text-[14px] font-bold text-subtle">철거비 손익 기준</p>
      {b.D_star <= 0 ? (
        <p className="mt-1 text-[15px] font-bold">철거비가 없어도 그대로 파는 쪽이 나아요</p>
      ) : (
        <>
          <p className="num-in tabular mt-1 text-[24px] font-extrabold">{formatWon(b.D_star)}</p>
          <p className="text-[14px] text-muted">이보다 적게 들면 철거가 이득{known && <>, 예상 <b className="tabular text-ink">{formatWon(b.D)}</b></>}</p>
        </>
      )}
      <Explain title="계산식">
        <p>기준 금액 = 예상 땅값 − 예상 판매가 − (땅 중개보수 − 집 중개보수)</p>
        <p>= {formatWon(b.L)} − {formatWon(b.H)} − ({formatWon(b.M_L)} − {formatWon(b.M_H)})</p>
      </Explain>
    </section>
  );
}

// 실거래를 다 받지 못했을 때: 숨기지 않고 알리고 다시 불러오게 한다
function DataIssue({ data, onDone }: { data: Analysis; onDone: (a: Analysis) => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  if (!data.dataIssue) return null;
  async function retry() {
    setBusy(true); setMsg(null);
    try {
      const d = await api<Analysis>(`/api/analyses/${data.id}/refresh`, { method: "POST" });
      onDone(d);
      if (d.dataIssue) setMsg("기관 서버가 아직 응답하지 않아요. 나중에 다시 눌러 주세요.");
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }
  const t = { failed: "주변 거래를 불러오지 못해 임시로 계산했어요", partial: "일부 달의 거래가 빠졌어요", stale: "저장해 둔 주변 거래로 계산했어요" }[data.dataIssue];
  return (
    <div role="status" className="rounded-[9px] bg-warn-soft p-4">
      <p className="text-[15px] font-bold text-warn">{t}</p>
      <div className="mt-2 flex items-center gap-3">
        <Button variant="secondary" className="shrink-0 whitespace-nowrap" disabled={busy} onClick={() => void retry()}>{busy ? "불러오는 중…" : "다시 불러오기"}</Button>
        {msg && <span className="text-[13px] text-muted">{msg}</span>}
      </div>
    </div>
  );
}

function NextSteps({ go, better }: { go: (t: Tab) => void; better: "broker" | "demolish" | null }) {
  const steps: [string, string, "broker" | "demolish"][] = [
    ["중개 업체", "동네 공인중개사", "broker"],
    ["철거 진행하기", "철거 견적·지원금", "demolish"],
  ];
  return (
    <section aria-labelledby="next">
      <h2 id="next" className="text-[24px] font-bold leading-tight text-black">어떤 업체가 필요하세요?</h2>
      <ul className="mt-4 space-y-4">
        {steps.map(([k, t, tab]) => (
          <li key={t}>
            <button type="button" onClick={() => { go(tab); toTabs(); }}
              className="press fig-pick relative block w-full px-5 py-3.5 text-left">
              <span className="block text-[13px] font-semibold">{k}</span>
              <span className="block text-[17px] font-semibold">{t}</span>
              {better === tab && (
                <span className="absolute right-5 top-0 h-[34px] w-[30px] bg-[url(/design/ribbon.svg)] bg-[length:100%_100%] pt-1 text-center text-[12px] font-semibold text-white">추천</span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

const AGREE = { good: "세 방법이 비슷해요", check: "방법별 차이가 커요", single: "한 가지 방법으로만 계산했어요" } as const;


/** 상태 점수: 기본 예상가 → 항목별 +/− → 최종 예상가 */
function ScoreBar({ lo, hi, base, score }: { lo: number; hi: number; base: number; score: number }) {
  return (
    <div className="mt-3">
      <div className="relative h-2.5 rounded-full bg-gradient-to-r from-[#f0cabf] via-[#dacfcb] to-[#cf8a79]" role="img"
        aria-label={`집 상태 점수 ${score}점(100점 만점)`}>
        <span className="absolute left-1/2 top-1/2 h-4 w-0.5 -translate-y-1/2 bg-muted/50" aria-hidden />
        <span className="absolute top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand-strong shadow ring-2 ring-white transition-[left] duration-500"
          style={{ left: `${Math.max(0, Math.min(100, score))}%` }} aria-hidden />
      </div>
      <div className="tabular mt-1.5 grid grid-cols-3 text-[12px] text-subtle">
        <span>0점<br />{won1(lo)}</span>
        <span className="text-center">50점(기본)<br />{won1(base)}</span>
        <span className="text-right">100점<br />{won1(hi)}</span>
      </div>
    </div>
  );
}

function ConditionBreakdown({ base, final, c, range }: { base: number; final: number; c: ConditionAssessment; range?: { min: number; max: number } }) {
  const pct = c.finalPct ?? c.pct;
  const pts = (i: ConditionAssessment["items"][number]) => i.points ?? i.score;
  return (
    <div className="mt-3">
      <p className="whitespace-nowrap text-[14px] font-extrabold">집 상태 점수 {c.score != null && <span className="tabular text-[18px] text-brand-strong">{c.score}점</span>}<span className="text-[13px] font-bold text-subtle"> / 100</span><Tip title="집 상태 점수"><p>모든 집은 50점에서 시작해요. 50점은 공공자료로 계산한 값 그대로예요.</p><p>1점 내려갈 때마다 0.5% 낮아지고, 1점 올라갈 때마다 0.24% 높아져요. 가장 낮으면 −25%, 가장 높으면 +12%예요.</p><p>주변 집 거래가 최근 2년에 5건 이하면 살 사람이 적다고 보고 점수를 낮춰요(3~5건 −4점, 1~2건 −8점, 없음 −14점). 땅도 잘 안 팔리면 절반만 낮춰요. 그만큼 철거 후 땅으로 파는 쪽이 유리해져요.</p><p>‘질문 답 바꾸기’에서 집 상태를 더 알려 주면 정확해져요.</p></Tip></p>
            {range && c.score != null && <ScoreBar lo={range.min} hi={range.max} base={base} score={c.score} />}
      <details className="group mt-3 rounded-[9px] bg-fill px-4 py-1">
      <summary className="flex cursor-pointer list-none items-center justify-between text-[15px] font-bold">점수 내역 <span aria-hidden className="transition-transform group-open:rotate-90">›</span></summary>
      <ul className="mt-2 space-y-1.5 text-[14px]">
        <li className="flex justify-between text-muted"><span>기본 점수</span><span className="tabular font-semibold">50점</span></li>
        {c.items.map((i) => (
          <li key={i.key} className="flex items-baseline justify-between gap-3">
            <span className="min-w-0"><span className="font-semibold">{i.label}</span> <span className="text-[13px] text-subtle">{i.from === "text" ? `글${c.source === "ai" ? "(AI)" : ""}: ` : ""}{i.evidence}</span>{i.quotes?.map((q) => <Quote key={q} text={q} />)}</span>
            <span className={`tabular shrink-0 font-bold ${pts(i) > 0 ? "text-good" : "text-bad"}`}>{pts(i) > 0 ? "+" : ""}{pts(i)}점</span>
          </li>
        ))}
        {c.heard?.filter((h) => !h.used).map((h) => (
          <li key={h.code} className="flex items-baseline justify-between gap-3">
            <span className="min-w-0"><span className="font-semibold">{h.label}</span> <span className="text-[13px] text-subtle">글{c.source === "ai" ? "(AI)" : ""}: {h.why}</span></span>
            <span className="tabular shrink-0 font-bold text-subtle">0점</span>
          </li>
        ))}
        {c.notes && c.heard?.length === 0 && <li className="text-[13px] text-subtle">{c.source === "ai" ? "AI가 쓴 글에서 점수에 넣을 내용을 찾지 못했어요." : "AI가 글을 읽지 못해 키워드로 찾았지만 없었어요."}</li>}
        {c.items.length === 0 && <li className="text-[13px] text-subtle">가격에 영향을 줄 상태가 없었어요.</li>}
        {c.score != null && <li className="flex justify-between border-t border-line pt-1.5 font-extrabold"><span>합계</span><span className="tabular">{c.score}점</span></li>}
      </ul>
      <div className="mt-3 rounded-lg bg-surface px-3 py-2.5 text-[14px]">
        <p className="flex justify-between text-muted"><span>공공자료 기본 예상가</span><span className="tabular">{formatWon(base)}</span></p>
        <p className="mt-1 flex items-baseline justify-between text-[15px] font-extrabold">
          <span>확정 예상가 <span className={`tabular text-[13px] ${pct > 0 ? "text-good" : pct < 0 ? "text-bad" : "text-subtle"}`}>{pct > 0 ? "+" : ""}{pct}%</span></span>
          <span className="tabular">{formatWon(final)}</span>
        </p>
      </div>
      </details>
    </div>
  );
}

function Trades({ decisions }: { decisions: Reference["decisions"] }) {
  const used = decisions.filter((d) => d.included), out = decisions.filter((d) => !d.included);
  const row = (d: Reference["decisions"][number], i: number) => (
    <li key={i} className="py-3">
      <p className="flex items-baseline justify-between gap-3 text-ink">
        <b className="tabular text-[17px]">{formatWon(d.trade.amountWon)}</b>
        <span className="tabular shrink-0 text-[14px] text-muted">{d.trade.dealDate.replaceAll("-", ".")}</span>
      </p>
      <p className="text-[14px]">{d.trade.umdNm} {d.trade.jibunMasked}</p>
      <p className="tabular text-[14px]">땅 {d.trade.landArea}㎡{d.trade.buildYear ? ` / ${d.trade.buildYear}년 지음` : ""}</p>
      {!d.included && <p className="text-[13px] text-warn">{d.reason}</p>}
    </li>
  );
  return (
    <div className="mt-3">
      <details className="group rounded-[9px] bg-fill px-4">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between text-[15px] font-bold">
          참고한 주변 거래 {used.length}건 <span aria-hidden className="transition-transform group-open:rotate-90">›</span>
        </summary>
        <ul className="divide-y divide-line">{used.map(row)}</ul>
        {out.length > 0 && (
          <details className="border-t border-line">
            <summary className="flex min-h-12 cursor-pointer items-center text-[15px] font-bold">계산에서 뺀 거래 {out.length}건</summary>
            <ul className="divide-y divide-line">{out.slice(0, 10).map(row)}</ul>
            {out.length > 10 && <p className="pb-3 text-[13px] text-subtle">이 밖에 {out.length - 10}건도 뺐어요.</p>}
          </details>
        )}
        <p className="pb-3 text-[13px] text-subtle">번지 일부는 공공자료에서 가려져 있어요.</p>
      </details>
    </div>
  );
}

function RefCard({ r, title }: { r: Reference; title: string }) {
  const v = r.valuation;
  const est = r.estimated && v?.value != null;
  return (
    <div className="py-5 first:pt-3 last:pb-0">
      <p className="text-[14px] font-bold text-subtle">{title}</p>
      <p className="num-in tabular mt-1 text-[22px] font-extrabold">{r.value == null ? "산정 보류" : formatWon(r.value)}</p>
      {r.condition && r.baseValue != null && <ConditionBreakdown base={r.baseValue} final={r.value!} c={r.condition} range={r.baseRange} />}
      {r.condition && r.baseRange ? null : r.condition && r.range ? (
        <p className="text-[13px] text-subtle">상태 반영 범위 {formatWon(r.range.min)} ~ {formatWon(r.range.max)}</p>
      ) : est && v?.range ? (
        <p className="text-[13px] text-subtle">추정 범위 {formatWon(v.range.min)} ~ {formatWon(v.range.max)}
          {v.agreement && <span className={v.agreement === "check" ? " font-bold text-warn" : ""}> · {AGREE[v.agreement]}</span>}</p>
      ) : (
        <p className="text-[13px] text-subtle">{r.status === "median" ? `${r.sampleSize}건 단가 중앙값` : r.status === "single" ? "단일 사례 환산값" : "자료 부족"}
          {r.range && ` · 관측 범위 ${formatWon(r.range.min)} ~ ${formatWon(r.range.max)}`}</p>
      )}
      {est && v && (
        <details className="group mt-3 rounded-[9px] bg-fill px-4 py-1">
          <summary className="flex cursor-pointer list-none items-center justify-between text-[15px] font-bold">
            어떻게 계산했나요? <span aria-hidden className="transition-transform group-open:rotate-90">›</span>
          </summary>
        <div className="mt-2 space-y-2">
          <ul className="space-y-1.5 text-[14px]">
            {v.methods.filter((m) => m.value).map((m) => (
              <li key={m.key} className="rounded-lg bg-fill px-3 py-2">
                <span className="flex items-baseline justify-between gap-2">
                  <b>{m.name}</b>
                  <span className="tabular font-bold">{formatWon(m.value!)}{m.share != null && <span className="ml-1 text-[12px] font-normal text-subtle">반영 {Math.round(m.share * 100)}%</span>}</span>
                </span>
                <span className="block text-[13px] text-muted">{m.detail}</span>
              </li>
            ))}
          </ul>
          <p className="text-[13px] text-muted">이 땅의 보정: {v.factors.map((f) => `${f.label} ${f.factor === 1 ? "±0%" : `${f.factor > 1 ? "+" : ""}${Math.round((f.factor - 1) * 100)}%`}`).join(", ")}</p>
          {r.notes.map((n) => <p key={n} className="text-[13px] text-warn">{n}</p>)}
          {r.extended && <p className="text-[13px] text-muted">{r.extended.note}: {r.extended.sampleSize}건 · {formatWon(r.extended.value)}</p>}
        </div>
        </details>
      )}
      {!est && r.notes.map((n) => <p key={n} className="mt-1 text-[13px] text-warn">{n}</p>)}
      {r.decisions.some((d) => d.included) && (
<Trades decisions={r.decisions} />
      )}
    </div>
  );
}

// 철거 지원은 국가 빈집 누리집(빈집애)에서 신청 — 이 서비스는 연결만 한다
function Programs() {
  return (
    <section aria-labelledby="prog" className="panel">
      <h2 id="prog" className="text-[18px] font-extrabold">철거비 지원 받기<Tip title="철거비 지원"><p>구·군청이 빈집 철거비 일부를 지원해요. 빈집애는 정부의 통합 신청 창구이고, 심사와 지원은 구·군청이 해요.</p></Tip></h2>
            <BinzibeLink />
    </section>
  );
}

function BinzibeLink() {
  return (
    <div className="mt-3 grid grid-cols-2 gap-2">
      <a href="https://www.binzibe.kr/main/" target="_blank" rel="noopener noreferrer"
        className="press flex h-12 items-center justify-center  fig-cta text-[15px]">빈집애에서 신청</a>
      <a href="https://www.binzibe.kr/main/html/maintenance5.html" target="_blank" rel="noopener noreferrer"
        className="press flex h-12 items-center justify-center rounded-xl bg-fill-strong text-[15px] font-bold">구청 담당 찾기</a>
    </div>
  );
}

// 지금까지의 가격 변동(예측 아님). 단위가 다른 두 가지는 그래프를 나눈다.
const SERIES_COLOR = { house: "#a95b48", land: "#4f54b5" };
const won1 = (v: number) => (v >= 100_000_000 ? `${(v / 100_000_000).toFixed(1)}억` : `${Math.round(v / 10_000).toLocaleString("ko-KR")}만`);
const pctText = (c: { from: number; to: number; pct: number } | null) => (c ? `${c.from}→${c.to}년 ${c.pct > 0 ? "+" : ""}${c.pct}%` : null);

function PriceTrend({ data }: { data: Analysis }) {
  const t = data.trend;
  const off = t?.official.points ?? [];
  const trAll = t?.trades.points ?? [];
  const tr = trAll.some((p) => p.houseUnit != null || p.landUnit != null) ? trAll : [];
  if (!off.length && !tr.length) {
    return (
      <section aria-labelledby="trend" className="panel">
        <h2 id="trend" className="text-[18px] font-extrabold">가격 변동</h2>
        <p className="mt-2 text-[14px] text-muted">이 분석에는 가격 기록이 없어요. 주소를 다시 조회하면 연도별 공식 가격과 동네 거래 흐름을 볼 수 있어요.</p>
      </section>
    );
  }
  const ch = t!.official.change;
  const summary = [pctText(ch.house5) && `집 공시가격 ${pctText(ch.house5)}`, pctText(ch.land5) && `땅 공시가격 ${pctText(ch.land5)}`].filter(Boolean).join(" · ");
  return (
    <section aria-labelledby="trend" className="panel space-y-6">
      <div>
        <h2 id="trend" className="text-[18px] font-extrabold">가격 변동<Tip title="가격 변동"><p>지금까지의 기록이에요. 앞으로의 가격을 예측한 값이 아니에요.</p><p>공시가격은 정부가 매년 정하는 값이라 실제 거래가보다 보통 낮아요. 집 공시가격은 단독·다가구 주택만 있어요.</p><p>거래가 적은 분기는 값이 크게 흔들리고, 거래가 없으면 값이 없어요.</p></Tip></h2>
        <p className="mt-1 text-[14px] text-subtle">{summary && <>최근 5년 <b className="text-ink">{summary}</b></>}</p>
      </div>
      {off.length > 0 && (
        <LineChart title="공식 가격(연도별)" labels={off.map((p) => String(p.year))}
          series={[
            ...(off.some((p) => p.house) ? [{ key: "house", label: "집(공시가격)", short: "집", color: SERIES_COLOR.house, values: off.map((p) => p.house) }] : []),
            ...(off.some((p) => p.land) ? [{ key: "land", label: "땅(공시지가×면적)", short: "땅", color: SERIES_COLOR.land, values: off.map((p) => p.land) }] : []),
          ]}
          format={formatWon} formatShort={won1} note="" />
      )}
      {tr.length > 0 && (
        <LineChart title={`${t!.trades.umdNm} 실거래 ㎡당 가격(분기별 중앙값)`} labels={tr.map((p) => p.quarter.replace("-Q", "년 ") + "분기")}
          series={[
            ...(tr.some((p) => p.houseUnit) ? [{ key: "house", label: "단독·다가구", short: "단독", color: SERIES_COLOR.house, values: tr.map((p) => p.houseUnit) }] : []),
            ...(tr.some((p) => p.landUnit) ? [{ key: "land", label: "토지", short: "토지", color: SERIES_COLOR.land, values: tr.map((p) => p.landUnit) }] : []),
          ]}
          format={(v) => `${Math.round(v).toLocaleString("ko-KR")}원/㎡`} formatShort={(v) => `${Math.round(v / 10_000).toLocaleString("ko-KR")}만`} note="" />
      )}
    </section>
  );
}

// 예상 철거비(개략). 결과 비교는 이 범위의 가정값으로 계산한다.
function DemolitionEstimate({ data }: { data: Analysis }) {
  const e = data.demolitionEstimate;
  if (!e) return null;
  return (
    <section aria-labelledby="demo-est" className="panel">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="demo-est" className="text-[18px] font-extrabold">예상 철거비</h2>
        <span className="text-[13px] font-bold text-subtle">견적 아님</span>
      </div>
      <p className="num-in tabular mt-1 text-[24px] font-extrabold">{formatWon(e.min)} ~ {formatWon(e.max)}</p>
      <p className="mt-1 text-[14px] text-muted">계산값 <b className="tabular text-ink">{formatWon(e.mid)}</b></p>
      <ul className="mt-3 space-y-1 text-[14px]">
        {e.items.map((i) => (
          <li key={i.label} className="flex flex-wrap items-baseline justify-between gap-x-3 border-t border-line pt-1.5 first:border-t-0">
            <span><b>{i.label}</b> <span className="text-subtle">{i.note}</span></span>
            <span className="tabular shrink-0">{formatWon(i.min)} ~ {formatWon(i.max)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

// 매물을 내놓을 동네 공인중개사무소(국토부 등록 정보). 로그인 + 내 자산 등록 후에만 보여준다.
type Office = { name: string; regNo: string; jibunAddr: string; roadAddr: string; registeredOn: string;
  phone?: string | null; placeUrl?: string | null; distanceM?: number | null };
type Brokers = { dong: string; sgg: string; sameDong: Office[]; nearby: Office[]; total: number; source: string;
  sortedBy: "distance" | "registry"; localNote: string | null };
const distText = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10}m` : `${(m / 1000).toFixed(1)}km`);

function BrokerConnect({ data, user }: { data: Analysis; user: User | null }) {
  const [state, setState] = useState<"loading" | "login" | "save" | "ok" | "error">(user ? "loading" : "login");
  const [list, setList] = useState<Brokers | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const load = useCallback(async () => {
    if (!user) { setState("login"); return; }
    const r = await fetch(`/api/analyses/${data.id}/brokers`);
    if (r.status === 401) setState("login");
    else if (r.status === 403) setState("save");
    else if (r.ok) { setList(await r.json()); setState("ok"); }
    else { setMsg((await r.json()).error ?? "중개사무소 정보를 불러오지 못했어요."); setState("error"); }
  }, [data.id, user]);
  useEffect(() => { void load(); }, [load]); // eslint-disable-line react-hooks/set-state-in-effect

  async function save() {
    try { await api(`/api/analyses/${data.id}/save`, { method: "POST" }); await load(); }
    catch (e) { setMsg((e as Error).message); setState("error"); }
  }
  const house = data.reference.house.value;
  const inquiry = `안녕하세요. ${data.address.roadAddr}(지번 ${data.address.jibunAddr}) 단독주택 소유자입니다. `
    + `집을 내놓으려고 하는데, 지금 상태 그대로 팔 때와 철거 후 땅으로 팔 때 가격을 각각 알 수 있을까요?`
    + (house ? ` (참고로 온라인 예상가는 약 ${formatWon(house)}이었어요.)` : "");
  async function copy() {
    try { await navigator.clipboard.writeText(inquiry); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { setCopied(false); }
  }
  // 지도 검색: 이름+전체 주소는 너무 길어 결과가 안 나와서 '사무소 이름 + 구'로, 안 나오면 주소로 찾기
  const mapLinks = (o: Office) => {
    const byName = encodeURIComponent(`${o.name} ${list?.sgg ?? ""}`.trim());
    return [["네이버 지도", `https://map.naver.com/p/search/${byName}`], ["카카오맵", o.placeUrl || `https://map.kakao.com/?q=${byName}`]];
  };
  const Row = ({ o }: { o: Office }) => (
    <li className="flex flex-wrap items-center justify-between gap-2 border-t border-line py-2.5 first:border-t-0">
      <span className="min-w-0">
        <b className="text-[15px]">{o.name}</b>
        {o.phone && <a href={`tel:${o.phone.replace(/[^0-9]/g, "")}`} className="tabular ml-2 text-[13px] text-muted underline-offset-2 hover:underline">{o.phone}</a>}
        <span className="block text-[13px] text-subtle">
          {o.distanceM != null && <span className="font-bold text-ink">집에서 {distText(o.distanceM)} · </span>}
          {o.roadAddr || o.jibunAddr}
        </span>
      </span>
      <span className="flex shrink-0 gap-1.5">
        {mapLinks(o).map(([label, href]) => (
          <a key={label} href={href} target="_blank" rel="noopener noreferrer" className="grid min-h-11 place-items-center rounded-[9px] bg-fill px-3 text-[14px] font-bold hover:bg-fill-strong">{label}</a>
        ))}
      </span>
    </li>
  );
  return (
    <section aria-labelledby="broker" className="panel">
      <h2 id="broker" className="text-[18px] font-extrabold">공인중개사 연결</h2>
      <p className="mt-1 text-[14px] text-muted">내 정보는 업체에 보내지 않아요.</p>
      {state === "login" && (
        <div className="mt-3 rounded-xl bg-fill p-4">
          <p className="text-[14px] font-bold">로그인하면 동네 공인중개사를 볼 수 있어요</p>
          <Link href={`/login?why=broker&next=${encodeURIComponent(`/analyses/${data.id}?tab=broker`)}`} className="mt-2 inline-flex rounded-lg bg-brand px-4 py-2 text-[14px] font-bold text-white">로그인</Link>
        </div>
      )}
      {state === "save" && (
        <div className="mt-3 rounded-xl bg-fill p-4">
          <p className="text-[14px] font-bold">저장하면 동네 공인중개사를 볼 수 있어요</p>
          <Button className="mt-2" onClick={() => void save()}>내 자산에 저장하기</Button>
        </div>
      )}
      {state === "loading" && <div className="mt-3 h-24 animate-pulse rounded-xl bg-fill" />}
      {state === "error" && msg && <Notice tone="bad">{msg}</Notice>}
      {state === "ok" && list && (
        <div className="mt-3 space-y-4">
          <div className="flex items-center justify-between gap-3 rounded-[9px] bg-fill px-4 py-3">
            <Tip title="문의 문구" label="문의 문구 보기"><p>{inquiry}</p></Tip>
            <Button variant="secondary" onClick={() => void copy()}>{copied ? "복사했어요" : "문구 복사"}</Button>
          </div>
          {list.sameDong.length > 0 && (
            <div>
              <p className="text-[14px] font-extrabold">{list.dong} 사무소 {list.sameDong.length}곳{list.sortedBy === "distance" && <span className="ml-1 text-[13px] font-bold text-subtle">가까운 순</span>}</p>
              <ul className="mt-1">{list.sameDong.map((o) => <Row key={o.regNo + o.name} o={o} />)}</ul>
            </div>
          )}
          {list.nearby.length > 0 && (
            <details open={list.sameDong.length === 0}>
              <summary className="cursor-pointer text-[14px] font-extrabold">{list.sgg}의 다른 사무소 보기</summary>
              <ul className="mt-1">{list.nearby.map((o) => <Row key={o.regNo + o.name} o={o} />)}</ul>
            </details>
          )}
          {list.total === 0 && <Notice>이 지역에 등록된 영업 중인 중개사무소 정보가 없어요.</Notice>}
          <p className="text-[13px] text-subtle">
            자료: {list.source}{list.sortedBy === "distance" ? " · 전화번호·위치: 카카오 로컬. 집에서 가까운 순이에요" : ""}. 특정 사무소를 추천하는 것이 아니에요.
          </p>
        </div>
      )}
    </section>
  );
}
