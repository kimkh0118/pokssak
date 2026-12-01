"use client";

import { Tip } from "./Tip";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { api, type Analysis, type Compare, type Reference, type User } from "@/lib/api";
import { formatAbout, formatWon } from "@/lib/format";
import { EXCLUDED } from "@/lib/basis";
import { toast } from "@/lib/toast";
import { AnswersEditor } from "./AnswersEditor";
import { LEGAL_KEYS, Verdict } from "./Verdict";
import { LineChart } from "./LineChart";
import { AddressPlate, plateTitle } from "./AddressSign";
import { Outlook } from "./Outlook";
import { PublicInfo } from "./PublicInfo";
import { Button, Notice, SampleBanner } from "./ui";

const w = (v: number | null | undefined) => (v == null ? "미확인" : formatWon(v));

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

  if (error) return <div className="mx-auto max-w-xl py-10 text-center"><p className="text-[20px] font-bold">결과를 열 수 없어요</p><p className="mt-2 text-muted">{error}</p></div>;
  if (!data) return <div className="mx-auto max-w-3xl space-y-3" aria-busy="true"><span className="sr-only">불러오는 중</span>{[0, 1, 2].map((i) => <div key={i} className="h-40 animate-pulse rounded-2xl bg-fill" />)}</div>;

  const r = data.result;
  const cmp: Compare | null = r.calc ? r.calc.withoutSupport : null;
  const blocked = data.eligibility.holdReasons.some((h) => LEGAL_KEYS.some((k) => h.includes(k)));

  return (
    <div className="mx-auto max-w-xl space-y-4 pb-6 md:max-w-2xl lg:grid lg:max-w-none lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-start lg:gap-8 lg:space-y-0">
      <div className="space-y-4 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto">
      {data.mode === "sample" && <SampleBanner />}

      <header className="space-y-2">
        <h1 className="sr-only">{data.address.roadAddr}</h1>
        <AddressPlate big title={plateTitle(data.address.jibunAddr, data.address.roadAddr)} sub={data.address.roadAddr} />
      </header>

      <DataIssue data={data} onDone={setData} />
      <Verdict data={data} />
      {data.savable !== false && <WatchCta data={data} user={user} saved={saveState} onSaved={() => setSaveState("new")} />}
      </div>

      <div className="min-w-0 space-y-4">

      <div id="result-tabs" />
      <ResultTabs tab={tab} setTab={setTab} blocked={blocked} />

      <div id="result-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
      {tab === "summary" && (
        <div className="space-y-4">
          {!blocked && cmp && <details className="group fig-card px-5">
            <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between text-[17px] font-bold">금액 자세히<span aria-hidden className="text-subtle transition-transform group-open:rotate-90">›</span></summary>
            <div className="pb-4"><CompareTable data={data} cmp={cmp} /></div>
          </details>}
          {!blocked && data.answers.outlook && <Outlook first={data.answers.outlook} />}
          {!blocked && <Heard data={data} onDone={setData} />}
          {!blocked && <NextSteps go={setTab} better={!data.basis?.weak && cmp && r.calc?.demolitionKnown && Math.abs(cmp.base.delta) >= 0.03 * Math.max(Math.abs(cmp.base.N_H), Math.abs(cmp.base.N_L), 1) ? (cmp.base.delta > 0 ? "demolish" : cmp.base.delta < 0 ? "broker" : null) : null} />}
          <details id="answers-box" className="panel group" open={(data.answers as { draft?: boolean }).draft || blocked || undefined}>
            <summary className="flex cursor-pointer list-none items-center justify-between text-[16px] font-bold">
              질문 답 바꾸기<span aria-hidden className="text-subtle transition group-open:rotate-90">›</span>
            </summary>
            <div className="mt-3"><AnswersEditor key={`a-${data.updatedAt}`} data={data} onSaved={setData} /></div>
          </details>
        </div>
      )}

      {tab === "price" && (
        <div className="space-y-4">
          <section aria-labelledby="ref" className="panel">
            <h2 id="ref" className="text-[18px] font-bold">예상 집값·땅값</h2>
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
          </div>
        </section>
      )}
      </div>
      <p className="px-1 pt-2 text-center text-[14px] leading-relaxed text-subtle">예상값이에요. {EXCLUDED}는 빠져 있어요<br />{new Date(data.updatedAt).toLocaleDateString("ko-KR")} 기준</p>
      </div>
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
  const move = (e: React.KeyboardEvent, k: Tab) => {
    const at = list.findIndex(([x]) => x === k), n = list.length;
    const to = { ArrowRight: (at + 1) % n, ArrowLeft: (at - 1 + n) % n, Home: 0, End: n - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    setTab(list[to][0]);
    document.getElementById(`tab-${list[to][0]}`)?.focus();
  };
  return (
    <div role="tablist" aria-label="결과 보기" className="sticky top-[calc(48px+env(safe-area-inset-top))] z-20 -mx-4 border-b border-line bg-[#f4f5f7]/95 px-4 backdrop-blur">
      <div className="grid" style={{ gridTemplateColumns: `repeat(${list.length}, minmax(0, 1fr))` }}>
        {list.map(([k, label]) => (
          <button key={k} id={`tab-${k}`} role="tab" aria-selected={tab === k} aria-controls="result-panel" tabIndex={tab === k ? 0 : -1} onKeyDown={(e) => move(e, k)} onClick={() => { setTab(k); toTabs(); }}
            className={`h-12 border-b-2 text-[15px] transition-colors ${tab === k ? "border-ink font-bold text-ink" : "border-transparent font-medium text-subtle"}`}>{label}</button>
        ))}
      </div>
    </div>
  );
}

// 내가 쓴 글 가운데 점수가 된 부분
const Quote = ({ text }: { text: string }) => <span className="mt-0.5 block text-[15px] text-subtle">“{text}”</span>;

// AI가 글을 못 읽었을 때: 이유를 알리고 그 자리에서 다시 읽게 한다
function AiRetry({ data, onDone }: { data: Analysis; onDone: (a: Analysis) => void }) {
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
    <div className="mt-2 rounded-[14px] bg-warn-soft px-3.5 py-3">
      <p className="text-[14px] font-bold text-warn">AI가 글을 읽지 못했어요</p>
            <button type="button" disabled={busy} onClick={() => void run()} className="press mt-2 min-h-11 rounded-[14px] bg-white px-4 text-[14px] font-bold ring-1 ring-line disabled:opacity-60">{busy ? "AI가 읽는 중…" : "AI로 다시 읽기"}</button>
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
  const all = [...picked, ...text, ...c.items.filter((i) => i.key === "demand")];
  const point = (p: number) => <span className={`tabular shrink-0 text-[16px] font-bold ${p > 0 ? "text-good" : p < 0 ? "text-bad" : "text-subtle"}`}>{p > 0 ? "+" : ""}{p}점</span>;
  return (
    <details className="group fig-card px-5" open={!!c.notes || undefined}>
      <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-3 text-[17px] font-bold">
        집 상태 점수<span className="flex items-center gap-2">{c.stateKnown === false ? <span className="text-[16px] text-warn">상태 미확인</span> : c.score != null && <span className="tabular text-[20px] text-brand-strong">{c.score}점</span>}<span aria-hidden className="text-subtle transition-transform group-open:rotate-90">›</span></span>
      </summary>
      <div className="pb-5">
        {c.stateKnown === false && <p className="rounded-[14px] bg-warn-soft px-4 py-3.5 text-[15px] text-warn">집 상태를 몰라 기본값을 적용했어요(상태 보정 없음). 상태를 알려 주면 다시 계산해요.</p>}
        <ul className="divide-y divide-line border-t border-line">
          {all.map((i) => (
            <li key={i.key} className="flex items-start justify-between gap-4 py-3.5">
              <span className="min-w-0 text-[16px]"><b className="block font-semibold">{i.evidence.replace(/^(질문|체크): ?/, "")}</b>{i.quotes?.map((q) => <Quote key={q} text={q} />)}</span>
              {point(i.points ?? i.score)}
            </li>
          ))}
          {ignored.map((h) => (
            <li key={h.code + h.quote} className="flex items-start justify-between gap-4 py-3.5">
              <span className="min-w-0 text-[16px]"><b className="block font-semibold text-muted">{h.label}</b>{h.quote && <Quote text={h.quote} />}</span>
              {point(0)}
            </li>
          ))}
          {!all.length && !ignored.length && c.stateKnown !== false && <li className="py-4 text-[15px] text-muted">기본 50점에서 바뀐 내용이 없어요</li>}
        </ul>
        {c.notes && c.source === "rules" && <AiRetry data={data} onDone={onDone} />}
        {base != null && value != null && (
          <dl className="tabular mt-2 space-y-2 rounded-[14px] bg-fill px-4 py-3.5 text-[15px]">
            <div className="flex justify-between"><dt className="text-muted">상태 반영 전</dt><dd>{formatWon(base)}</dd></div>
            <div className="flex justify-between font-bold"><dt>상태 반영 후</dt><dd>{formatWon(value)}</dd></div>
          </dl>
        )}
        <a href="#answers-box" className="press mt-3 flex min-h-12 items-center justify-center rounded-[14px] bg-fill text-[15px] font-bold"
          onClick={() => { const d = document.getElementById("answers-box"); if (d instanceof HTMLDetailsElement) d.open = true; }}>답 고치기</a>
      </div>
    </details>
  );
}

// 내 자산 저장 + 이 기기 알림. 로그인 전에는 로그인 유도.
function WatchCta({ data, user, saved, onSaved }: { data: Analysis; user: User | null; saved: string | null; onSaved: () => void }) {
  const [watch, setWatch] = useState<string | null | undefined>(undefined); // undefined 확인 중 · null 저장 전
  const [busy, setBusy] = useState(false);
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
        <span className="shrink-0 grid min-h-11 place-items-center rounded-[14px] bg-brand px-4 text-[14px] font-bold text-white">로그인</span>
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
  return (
    <Link href={`/my/${watch}`} className="press flex min-h-14 items-center justify-between fig-card px-5 text-[15px] font-bold">내 자산에서 보기<span aria-hidden className="text-subtle">›</span></Link>
  );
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
      <table className="tabular w-full table-fixed text-[15px]">
        <caption className="sr-only">그대로 팔 때와 철거 후 땅으로 팔 때 비교</caption>
        <colgroup><col className="w-[26%]" /><col /><col /></colgroup>
        <thead>
          <tr className="text-left text-[14px] text-subtle">
            <th className="pb-2 font-semibold"></th>
            <th className="pb-2 font-bold">그대로 팔 때</th>
            <th className="pb-2 font-bold">철거 후 땅</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([k, h, l]) => (
            <tr key={k} className="border-t border-line">
              <th scope="row" className="py-3 pr-2 text-left font-semibold text-muted">{k}</th>
              <td className="py-3 pr-2">{h}</td>
              <td className={`py-3 ${l === "미확인" ? "text-bad" : ""}`}>{l}</td>
            </tr>
          ))}
          <tr className="border-t border-ink text-[16px]">
            <th scope="row" className="py-3 pr-2 text-left font-bold">세금 전 금액</th>
            <td className={`py-3 pr-2 font-bold ${better === "H" ? "text-brand-strong" : ""}`}>{w(b.N_H)}</td>
            <td className={`py-3 font-bold ${better === "L" ? "text-brand-strong" : ""}`}>{known ? w(b.N_L) : "—"}</td>
          </tr>
        </tbody>
      </table>
    </div>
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
    <div role="status" className="rounded-[14px] bg-warn-soft p-4">
      <p className="text-[15px] font-bold text-warn">{t}</p>
      <div className="mt-2 flex items-center gap-3">
        <Button variant="secondary" className="shrink-0 whitespace-nowrap" disabled={busy} onClick={() => void retry()}>{busy ? "불러오는 중…" : "다시 불러오기"}</Button>
        {msg && <span className="text-[14px] text-muted">{msg}</span>}
      </div>
    </div>
  );
}

function NextSteps({ go, better }: { go: (t: Tab) => void; better: "broker" | "demolish" | null }) {
  const steps: [string, string, "broker" | "demolish"][] = [
    ["중개 업체", "동네 중개사 찾기", "broker"],
    ["철거 진행하기", "철거 견적과 지원금 보기", "demolish"],
  ];
  return (
    <section aria-labelledby="next" className="panel">
      <h2 id="next" className="text-[18px] font-bold">다음에 할 일</h2>
      <ul className="mt-2 divide-y divide-line">
        {steps.map(([, t, tab]) => (
          <li key={t}>
            <button type="button" onClick={() => { go(tab); toTabs(); }}
              className="press flex min-h-16 w-full items-center justify-between gap-3 text-left">
              <span><span className="block text-[16px] font-bold">{t}{better === tab && <span className="ml-2 rounded-full bg-brand-soft px-2 py-0.5 text-[14px] text-brand-strong">추천</span>}</span></span>
              <span aria-hidden className="text-subtle">›</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}



function Trades({ r }: { r: Reference }) {
  const { decisions, counts } = r;
  const used = decisions.filter((d) => d.included), out = decisions.filter((d) => !d.included);
  const row = (d: Reference["decisions"][number], i: number) => (
    <li key={i} className="py-3">
      <p className="flex items-baseline justify-between gap-3 text-ink">
        <b className="tabular text-[17px]">{formatWon(d.trade.amountWon)}</b>
        <span className="tabular shrink-0 text-[14px] text-muted">{d.trade.dealDate.replaceAll("-", ".")}</span>
      </p>
      <p className="text-[14px]">{d.trade.umdNm} {d.trade.jibunMasked}</p>
      <p className="tabular text-[14px]">땅 {d.trade.landArea}㎡{d.trade.buildYear ? ` / ${d.trade.buildYear}년 지음` : ""}</p>
      {d.possibleRepeat && <p className="text-[14px] text-warn">날짜만 다른 같은 조건의 거래가 있어요</p>}
      {!d.included && <p className="text-[14px] text-warn">{d.reason}</p>}
    </li>
  );
  return (
    <div className="mt-3">
      <details className="group rounded-[14px] bg-fill px-4">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between text-[15px] font-bold">
          참고한 주변 거래 {used.length}건 <span aria-hidden className="transition-transform group-open:rotate-90">›</span>
        </summary>
        {counts && (
          <dl className="space-y-2 border-t border-line py-3 text-[15px]">
            <div className="flex justify-between"><dt className="text-muted">받은 거래(같은 구, 최근 2년)</dt><dd className="tabular">{counts.collected}건</dd></div>
            <div className="flex justify-between"><dt className="text-muted">같은 동네</dt><dd className="tabular">{counts.nearby}건</dd></div>
            {counts.excluded.map((x) => <div key={x.why} className="flex justify-between"><dt className="text-muted">뺌: {x.why}</dt><dd className="tabular">−{x.n}건</dd></div>)}
            <div className="flex justify-between font-bold"><dt>계산에 쓴 거래</dt><dd className="tabular">{counts.used}건</dd></div>
          </dl>
        )}
        <ul className="divide-y divide-line">{used.map(row)}</ul>
        {out.length > 0 && (
          <details className="border-t border-line">
            <summary className="flex min-h-12 cursor-pointer items-center text-[15px] font-bold">계산에서 뺀 거래 {out.length}건</summary>
            <ul className="divide-y divide-line">{out.slice(0, 10).map(row)}</ul>
            {out.length > 10 && <p className="pb-3 text-[14px] text-subtle">이 밖에 {out.length - 10}건도 뺐어요.</p>}
          </details>
        )}
      </details>
    </div>
  );
}

function RefCard({ r, title }: { r: Reference; title: string }) {
  const v = r.valuation;
  const est = r.estimated && v?.value != null;
  return (
    <div className="py-5 first:pt-3 last:pb-0">
      <p className="text-[15px] text-muted">{title}</p>
      <p className="num-in tabular mt-1 text-[26px] font-bold">{r.value == null ? "산정 보류" : formatAbout(r.value)}</p>
      {est && v?.range && !r.condition ? (
        <p className="mt-1 text-[15px] text-muted">계산 방법별 {formatAbout(v.range.min)} ~ {formatAbout(v.range.max)}</p>
      ) : (
        <p className="mt-1 text-[15px] text-muted">{r.status === "median" ? `주변 거래 ${r.sampleSize}건 기준` : r.status === "single" ? "주변 거래 1건 기준" : "자료가 부족해요"}</p>
      )}
      {est && v?.agreement === "check" && <p className="mt-3 rounded-[14px] bg-warn-soft px-4 py-3 text-[15px] text-warn">자료마다 차이가 커서 오차가 클 수 있어요</p>}
      {!est && r.notes.map((n) => <p key={n} className="mt-1 text-[14px] text-warn">{n}</p>)}
      {r.decisions.some((d) => d.included) && (
<Trades r={r} />
      )}
    </div>
  );
}

// 철거 지원은 국가 빈집 누리집(빈집애)에서 신청 — 이 서비스는 연결만 한다
function Programs() {
  return (
    <section aria-labelledby="prog" className="panel">
      <h2 id="prog" className="text-[18px] font-bold">철거비 지원 받기</h2>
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
        <h2 id="trend" className="text-[18px] font-bold">가격 변동</h2>
        <p className="mt-2 text-[14px] text-muted">이 분석에는 가격 기록이 없어요. 주소를 다시 조회하면 연도별 공식 가격과 동네 거래 흐름을 볼 수 있어요.</p>
      </section>
    );
  }
  const ch = t!.official.change;
  const summary = [pctText(ch.house5) && `집 공시가격 ${pctText(ch.house5)}`, pctText(ch.land5) && `땅 공시가격 ${pctText(ch.land5)}`].filter(Boolean).join(" · ");
  return (
    <section aria-labelledby="trend" className="panel space-y-6">
      <div>
        <h2 id="trend" className="text-[18px] font-bold">가격 변동</h2>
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
        <h2 id="demo-est" className="text-[18px] font-bold">예상 철거비</h2>
      </div>
      <p className="num-in tabular mt-1 text-[24px] font-bold">{formatAbout(e.min)} ~ {formatAbout(e.max)}</p>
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
        {o.phone && <a href={`tel:${o.phone.replace(/[^0-9]/g, "")}`} className="tabular ml-2 text-[14px] text-muted underline-offset-2 hover:underline">{o.phone}</a>}
        <span className="block text-[14px] text-subtle">
          {o.distanceM != null && <span className="font-bold text-ink">집에서 {distText(o.distanceM)} · </span>}
          {o.roadAddr || o.jibunAddr}
        </span>
      </span>
      <span className="flex shrink-0 gap-1.5">
        {mapLinks(o).map(([label, href]) => (
          <a key={label} href={href} target="_blank" rel="noopener noreferrer" className="grid min-h-11 place-items-center rounded-[14px] bg-fill px-3 text-[14px] font-bold hover:bg-fill-strong">{label}</a>
        ))}
      </span>
    </li>
  );
  return (
    <section aria-labelledby="broker" className="panel">
      <h2 id="broker" className="text-[18px] font-bold">공인중개사 연결</h2>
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
          <div className="flex items-center justify-between gap-3 rounded-[14px] bg-fill px-4 py-3">
            <Tip title="문의 문구" label="문의 문구 보기"><p>{inquiry}</p></Tip>
            <Button variant="secondary" onClick={() => void copy()}>{copied ? "복사했어요" : "문구 복사"}</Button>
          </div>
          {list.sameDong.length > 0 && (
            <div>
              <p className="text-[14px] font-bold">{list.dong} 사무소 {list.sameDong.length}곳{list.sortedBy === "distance" && <span className="ml-1 text-[14px] font-bold text-subtle">가까운 순</span>}</p>
              <ul className="mt-1">{list.sameDong.map((o) => <Row key={o.regNo + o.name} o={o} />)}</ul>
            </div>
          )}
          {list.nearby.length > 0 && (
            <details open={list.sameDong.length === 0}>
              <summary className="cursor-pointer text-[14px] font-bold">{list.sgg}의 다른 사무소 보기</summary>
              <ul className="mt-1">{list.nearby.map((o) => <Row key={o.regNo + o.name} o={o} />)}</ul>
            </details>
          )}
          {list.total === 0 && <Notice>이 지역에 등록된 영업 중인 중개사무소 정보가 없어요.</Notice>}
          <p className="text-[14px] text-subtle">국토교통부 등록 정보이며 추천 순위가 아니에요.</p>
        </div>
      )}
    </section>
  );
}
