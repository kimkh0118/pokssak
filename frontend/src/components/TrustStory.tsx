"use client";

import { useEffect, useRef, useState } from "react";

// 홈의 움직이는 검증 화면: 폭싹이 결과를 내는 과정을 영상처럼 보여 준다. 정확도는 주장하지 않고 사실인 것만 말한다.
const SCENES = [
  ["주소부터 확인", "행정안전부 주소와 맞는 집만"],
  ["정부 자료만 사용", "6가지를 한 번에 조회"],
  ["비슷한 집만 비교", "동네, 크기, 지은 해가 다른 집은 빼고"],
  ["같은 조건으로 비교", "비용까지 빼고 남는 돈으로"],
  ["AI는 글만 읽어요", "가격은 정해진 규칙으로"],
  ["모르면 모른다고", "부족한 자료는 숨기지 않아요"],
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
      <div className="absolute inset-x-5 top-4 z-10 flex gap-1" aria-hidden>
        {SCENES.map((_, n) => (
          <span key={n} className="h-1 flex-1 overflow-hidden rounded-full bg-white/25">
            <span key={n === i ? `on${i}` : "off"} className={`block h-full rounded-full bg-white ${n < i ? "w-full" : n > i ? "w-0" : play ? "ts-fill" : "w-full"}`} style={n === i ? { animationDuration: `${MS}ms` } : undefined} />
          </span>
        ))}
      </div>
      <div className="relative h-[300px]">
        {seen && <div key={i} className="absolute inset-0 grid place-items-center px-6 pt-8" aria-hidden><Scene n={i} /></div>}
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
      {/* 장면이 지날수록 벽돌이 한 칸씩 쌓인다 */}
      <div className="absolute inset-x-0 bottom-0 grid grid-cols-6 gap-[3px] p-[3px]" aria-hidden>
        {SCENES.map((_, n) => <span key={n} className={`h-6 rounded-[4px] transition-all duration-500 ${n <= i ? "translate-y-0 bg-[#b3462f] opacity-100" : "translate-y-4 bg-[#b3462f] opacity-0"}`} />)}
      </div>
    </section>
  );
}

const d = (s: number) => ({ animationDelay: `${s}s` });
const HOUSE = "M4 12 12 5l8 7v8H4z";

function Scene({ n }: { n: number }) {
  if (n === 0) return (
    <div className="relative">
      <div className="ts-sign road-sign bg-sign px-6 py-5 pr-12"><p className="text-[30px] font-medium leading-tight">중앙대로</p><p className="text-[14px]">Enter the address</p></div>
      <span className="ts-pop absolute -right-4 -top-5 grid h-12 w-12 place-items-center rounded-full bg-[#2fbf71]" style={d(1.1)}><Check /></span>
    </div>
  );
  if (n === 1) return (
    <ul className="grid w-full grid-cols-2 gap-2.5">
      {["건축물대장", "집 실거래", "땅 실거래", "토지 정보", "공시가격", "토지 이용"].map((t, k) => (
        <li key={t} className="ts-up flex items-center justify-between rounded-[14px] bg-white/10 px-4 py-3.5 text-[16px] font-bold" style={d(k * 0.22)}>{t}<span className="ts-pop text-[#5ee09a]" style={d(0.5 + k * 0.22)}><Check small /></span></li>
      ))}
    </ul>
  );
  if (n === 2) {
    const keep = [2, 6, 9, 13];
    return (
      <div className="grid grid-cols-5 gap-4">
        {Array.from({ length: 15 }, (_, k) => (
          <svg key={k} width="38" height="38" viewBox="0 0 24 24" className={keep.includes(k) ? "ts-keep" : "ts-drop"} style={d(keep.includes(k) ? 1.2 : 0.7 + (k % 5) * 0.12)}><path d={HOUSE} fill="currentColor" /></svg>
        ))}
      </div>
    );
  }
  if (n === 3) return (
    <div className="flex h-[190px] items-end gap-8">
      {[["그대로", 150, "#6d70e8", 0.2], ["철거 후", 112, "#d2694f", 0.5]].map(([t, h, c, w]) => (
        <div key={t as string} className="flex flex-col items-center gap-3"><span className="ts-bar w-24 rounded-t-[14px]" style={{ height: h as number, background: c as string, ...d(w as number) }} /><b className="text-[16px]">{t}</b></div>
      ))}
    </div>
  );
  if (n === 4) return (
    <div className="w-full space-y-3 text-[16px] font-bold">
      <div className="ts-left flex items-center gap-3"><span className="rounded-[14px] bg-white/10 px-4 py-3.5">“벽에 금이 갔어요”</span></div>
      <div className="ts-right flex justify-end" style={d(0.8)}><span className="rounded-[14px] bg-[#6d70e8] px-4 py-3.5">AI: 균열로 분류</span></div>
      <div className="ts-up flex justify-center" style={d(1.6)}><span className="flex items-center gap-2 rounded-[14px] bg-[#b3462f] px-4 py-3.5">규칙: 가격 반영 <Check small /></span></div>
    </div>
  );
  return (
    <div className="text-center">
      <div className="ts-pop mx-auto grid h-24 w-24 place-items-center rounded-full bg-[#f0a63a] text-[52px] font-bold text-[#171a3a]">!</div>
      <p className="ts-up mt-6 rounded-[14px] bg-white/10 px-5 py-3.5 text-[16px] font-bold" style={d(0.6)}>비교할 거래가 1건뿐이에요</p>
    </div>
  );
}

function Check({ small }: { small?: boolean }) {
  return <svg width={small ? 18 : 24} height={small ? 18 : 24} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>;
}
