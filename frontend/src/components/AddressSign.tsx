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

export function AddressSign({
  value,
  onChange,
  onSubmit,
  busy,
  autoFocus,
  cta = "내 주소 조회하기",
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  busy?: boolean;
  autoFocus?: boolean;
  cta?: string;
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      className="space-y-3"
    >
      <Plate>
        <label htmlFor="addr" className="sr-only">빈집 주소</label>
        <input
          id="addr"
          autoFocus={autoFocus}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="도로명/주소 입력"
          autoComplete="street-address"
          enterKeyHint="search"
          onKeyDown={(e) => { if (e.key === "Enter" && e.nativeEvent.isComposing) e.preventDefault(); }}
          className={`w-full bg-transparent ${value.length > 11 ? "text-[22px]" : "text-[32px]"} font-medium leading-tight text-white caret-white outline-none placeholder:text-white`}
        />
        <p className="text-[14px] font-medium text-white">예: 해운대로 570 또는 우동 655-1</p>
      </Plate>
      <button
        type="submit"
        disabled={busy}
        className="flex h-12 w-full items-center justify-center gap-2  fig-cta text-[15px]  transition disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      >
        {busy && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />}
        {busy ? "찾는 중…" : cta}
      </button>
    </form>
  );
}
