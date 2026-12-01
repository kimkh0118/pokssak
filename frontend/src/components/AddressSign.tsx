"use client";

// 도로명 주소 표지판: 회색 테두리 흰 판 안의 남색 화살표(피그마)
export function Plate({ children, size = "lg" }: { children: React.ReactNode; size?: "lg" | "md" }) {
  return (
    <div className="rounded-[9px] border-2 border-[#999] bg-white p-[3px]">
      <div className={`road-sign bg-sign ${size === "lg" ? "px-2.5 py-2.5 pr-8" : "px-2 py-1.5 pr-8"}`}>{children}</div>
    </div>
  );
}

/** 결과·정보 화면 머리의 주소 표지판(읽기 전용) */
export function AddressPlate({ title, sub = "Enter the address", big }: { title: string; sub?: string; big?: boolean }) {
  return (
    <div className={big ? "" : "inline-block max-w-full"}>
      <Plate size={big ? "lg" : "md"}>
        <p className={`truncate font-medium leading-tight text-white ${big ? (title.length > 13 ? "text-[26px]" : "text-[33px]") : "text-[25px]"}`}>{title}</p>
        <p className={`font-medium text-white ${big ? "text-[14px]" : "text-[12px]"}`}>{sub}</p>
      </Plate>
    </div>
  );
}

/** 지번 주소에서 '동 번지'만 뽑아 표지판에 쓴다(예: 반송동 250-2809) */
export function plateTitle(jibun?: string | null, road?: string | null) {
  // 지번 주소 끝의 건물명(예: '용호동 80-23 동천한의원')은 빼고 '동(리) 번지'만
  const m = (jibun ?? "").match(/(\S+(?:동|리|가)\d*)\s+(산\s?\d+(?:-\d+)?|\d+(?:-\d+)?)/);
  if (m) return `${m[1]} ${m[2]}`;
  const parts = (jibun ?? "").trim().split(/\s+/);
  return parts.length >= 2 ? parts.slice(-2).join(" ") : road ?? "주소";
}

/** 끝까지 계산되는 예시 주소(단독주택, 주변 거래 있음) */
export const EXAMPLE = "수영구 장대골로31번길 19";

export function AddressSign({
  value,
  onChange,
  onSubmit,
  busy,
  autoFocus,
  cta = "내 주소 조회하기",
  example = true,
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit: (text?: string) => void;
  busy?: boolean;
  autoFocus?: boolean;
  cta?: string;
  example?: boolean;
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      className="space-y-3"
    >
      <div className="sign-field cursor-text" onClick={(e) => e.currentTarget.querySelector("input")?.focus()}>
      <Plate>
        <label htmlFor="addr" className="sr-only">빈집 도로명 또는 지번 주소 입력</label>
        <div className="relative border-b-2 border-white/60">
        {!value && (
          <span aria-hidden className="pointer-events-none absolute inset-0 flex items-center text-[30px] font-medium leading-tight text-white">
            도로명/주소 입력<span className="sign-caret" />
          </span>
        )}
        <input
          id="addr"
          autoFocus={autoFocus}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete="street-address"
          enterKeyHint="search"
          onKeyDown={(e) => { if (e.key === "Enter" && e.nativeEvent.isComposing) e.preventDefault(); }}
          className={`w-full bg-transparent ${value.length > 11 ? "text-[22px]" : "text-[32px]"} font-medium leading-tight text-white outline-none ${value ? "caret-white" : "caret-transparent"}`}
        />
        </div>
        <p className="mt-1 text-[14px] font-medium text-white">Enter the address</p>
      </Plate>
      </div>
      <button
        type="submit"
        disabled={busy}
        className="flex h-12 w-full items-center justify-center gap-2  fig-cta text-[15px]  transition disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      >
        {busy && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />}
        {busy ? "찾는 중…" : cta}
      </button>
      {example && <button type="button" disabled={busy} onClick={() => { onChange(EXAMPLE); onSubmit(EXAMPLE); }}
        className="press flex min-h-12 w-full items-center justify-between gap-3 rounded-[9px] bg-white px-4 text-left ring-1 ring-line disabled:opacity-60">
        <span className="text-[15px]"><span className="mr-2 text-muted">예시</span><b>{EXAMPLE}</b></span>
        <span className="shrink-0 text-[14px] font-bold text-brand-strong">이 주소로 해보기</span>
      </button>}
    </form>
  );
}
