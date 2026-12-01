"use client";

import { useEffect, useRef, useState } from "react";

// 홈의 검증 화면: 실제 거래 자료(수영구 2년치, 2026-12-01 기준 광안동 땅 132㎡·1983년 집 조건)의 숫자로 결과가 나오는 과정을 보여 준다.
// 정확도는 주장하지 않는다. 숫자를 바꿀 때는 다시 조회해서 확인한 값만 쓴다.
const SCENES = [
  ["출처가 있는 자료", "행정안전부와 국토교통부 공공자료"],
  ["닮은 집만 골라요", "광안동 1983년, 땅 132㎡ 집의 예"],
  ["뺀 이유도 공개", "2026년 12월 1일 국토교통부 자료"],
  ["부족하면 참고용", "거래가 적으면 결론을 단정하지 않아요"],
  ["AI는 분류만", "금액은 정해진 규칙이 계산해요"],
] as const;
const MS = 3600;

export function TrustStory() {
  const [i, setI] = useState(0);
  const [play, setPlay] = useState(false);
  const [seen, setSeen] = useState(false);
  const paused = useRef(false);
  const box = useRef<HTMLDivElement>(null);

  // 화면에 들어오면 재생, 벗어나면 멈춤. 움직임 줄이기를 켠 사람은 직접 넘긴다
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const io = new IntersectionObserver(([e]) => { setSeen((s) => s || e.isIntersecting); setPlay(e.isIntersecting && !paused.current && !calm); }, { threshold: 0.5 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!play) return;
    const t = setTimeout(() => setI((n) => (n + 1) % SCENES.length), MS);
    return () => clearTimeout(t);
  }, [play, i]);

  const go = (d: number) => setI((n) => (n + d + SCENES.length) % SCENES.length);
  return (
    <section ref={box} aria-label="폭싹이 결과를 내는 방법" className="ts relative overflow-hidden rounded-[24px] bg-[#171a3a] text-white">
      <div className="relative h-[300px]">
        {seen && <div key={i} className="absolute inset-0 grid place-items-center px-6 pt-4" aria-hidden><Scene n={i} /></div>}
        <button type="button" aria-label="이전" onClick={() => go(-1)} className="absolute inset-y-0 left-0 w-1/3" />
        <button type="button" aria-label="다음" onClick={() => go(1)} className="absolute inset-y-0 right-0 w-1/3" />
      </div>
      <div className="relative flex items-end justify-between gap-3 px-6 pb-14">
        <div key={i} className="ts-up" aria-live={play ? "off" : "polite"}>
          <p className="text-[24px] font-bold leading-tight">{SCENES[i][0]}</p>
          <p className="mt-1.5 text-[16px] text-white/75">{SCENES[i][1]}</p>
        </div>
        <button type="button" aria-label={play ? "멈춤" : "재생"} onClick={() => { paused.current = play; setPlay(!play); }} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/15">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>{play ? <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /> : <path d="M8 5v14l11-7z" />}</svg>
        </button>
      </div>
      {/* 진행 표시는 벽돌 하나로만: 지나온 장면만큼 쌓인다 */}
      <div className="absolute inset-x-0 bottom-0 grid grid-cols-5 gap-[3px] p-[3px]" aria-hidden>
        {SCENES.map((_, n) => <span key={n} className={`h-5 rounded-[4px] transition-colors duration-500 ${n <= i ? "bg-[#b3462f]" : "bg-white/10"}`} />)}
      </div>
    </section>
  );
}

const d = (s: number) => ({ animationDelay: `${s}s` });
/** 숫자가 올라가며 멈춘다 */
function Count({ to, from = 0, delay = 0 }: { to: number; from?: number; delay?: number }) {
  const [v, setV] = useState(from);
  useEffect(() => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = performance.now() + delay;
    let id = requestAnimationFrame(function tick(t) {
      const p = calm ? 1 : Math.min(1, Math.max(0, (t - start) / 800));
      setV(Math.round(from + (to - from) * (1 - (1 - p) ** 3)));
      if (p < 1) id = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(id);
  }, [to, from, delay]);
  return <span className="tabular">{v}</span>;
}

function Scene({ n }: { n: number }) {
  if (n === 0) return (
    <ul className="w-full space-y-2.5">
      {[["행정안전부", "도로명주소"], ["국토교통부", "실거래가, 건축물대장"], ["국토교통부 브이월드", "공시가격, 토지 정보"]].map(([a, b], k) => (
        <li key={a} className="ts-up flex items-center justify-between gap-3 rounded-[14px] bg-white/10 px-4 py-3.5" style={d(k * 0.35)}>
          <span><b className="block text-[17px]">{a}</b><span className="text-[15px] text-white/70">{b}</span></span><span className="ts-pop text-[#5ee09a]" style={d(0.5 + k * 0.35)}><Check /></span>
        </li>
      ))}
    </ul>
  );
  if (n === 1) return (
    <dl className="w-full space-y-3">
      {([["같은 구, 최근 2년", 232, 100, "#6d70e8"], ["같은 동네", 52, 58, "#6d70e8"], ["크기와 지은 해가 비슷한 집", 22, 36, "#f0a63a"]] as const).map(([t, v, w, c], k) => (
        <div key={t} className="ts-up" style={d(k * 0.7)}>
          <dt className="text-[15px] text-white/75">{t}</dt>
          <dd className="mt-1 rounded-[12px] px-4 py-2 text-[22px] font-bold" style={{ width: `${w}%`, background: c, color: k === 2 ? "#171a3a" : "#fff" }}><Count to={v} delay={k * 700} />건</dd>
        </div>
      ))}
    </dl>
  );
  if (n === 2) return (
    <ul className="w-full divide-y divide-white/15 text-[17px]">
      {([["크기가 달라요", 16], ["지은 해가 달라요", 5], ["직거래·취소된 거래", 9], ["계산에 쓴 거래", 22]] as const).map(([t, v], k) => (
        <li key={t} className={`ts-left flex items-center justify-between py-3.5 ${k === 3 ? "font-bold text-[#f0a63a]" : ""}`} style={d(k * 0.4)}><span>{t}</span><b className="text-[20px]">{k < 3 ? "−" : ""}<Count to={v} delay={k * 400} />건</b></li>
      ))}
    </ul>
  );
  if (n === 3) return (
    <div className="ts-up w-full rounded-[18px] bg-white p-5 text-ink">
      <p className="text-[16px] font-bold text-warn">참고용 비교</p>
      <p className="mt-1.5 text-[18px] font-bold leading-snug">지금 자료로는 그대로 판매가 높게 나왔어요</p>
      <ul className="mt-4 flex flex-wrap gap-2">{["비교 거래 3건 미만", "상태 미확인", "세금 제외"].map((t, k) => <li key={t} className="ts-pop rounded-full bg-warn-soft px-3 py-1.5 text-[15px] font-semibold text-warn" style={d(0.6 + k * 0.3)}>{t}</li>)}</ul>
    </div>
  );
  return (
    <div className="w-full space-y-3 text-[16px] font-bold">
      <div className="ts-left flex"><span className="rounded-[14px] bg-white/10 px-4 py-3.5">“벽에 금이 조금 갔어요”</span></div>
      <div className="ts-right flex justify-end" style={d(0.8)}><span className="rounded-[14px] bg-[#6d70e8] px-4 py-3.5">AI 분류: 누수·균열</span></div>
      <div className="ts-up flex justify-center" style={d(1.6)}><span className="flex items-center gap-2 rounded-[14px] bg-[#b3462f] px-4 py-3.5">규칙이 점수 계산: −10점</span></div>
    </div>
  );
}

function Check({ small }: { small?: boolean }) {
  return <svg width={small ? 18 : 24} height={small ? 18 : 24} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>;
}
