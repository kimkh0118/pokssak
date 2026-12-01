"use client";

import { createPortal } from "react-dom";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

/** ⓘ 설명: 평소엔 숨기고, 누르면 아래에서 올라오는 창으로 보여준다 */
export function Tip({ title, label, row, children }: { title: string; label?: string; row?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (open && d && !d.open) d.showModal();
  }, [open]);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={label ? undefined : `${title} 설명`} aria-haspopup="dialog"
        className={row ? "press flex min-h-12 w-full items-center justify-between rounded-[14px] bg-fill px-4 text-left text-[15px] font-bold" : label ? "press inline-flex min-h-10 items-center gap-1 text-[14px] font-bold text-muted underline underline-offset-4"
          : "press -m-2 inline-grid h-10 w-10 place-items-center align-middle text-subtle"}>
        {label ?? <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></svg>}
        {row && <span aria-hidden className="text-[20px] text-subtle">›</span>}
      </button>
      {open && createPortal(<dialog ref={ref} aria-labelledby={id} onClose={() => setOpen(false)} onCancel={() => setOpen(false)} onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}
        className="m-0 mt-auto w-full max-w-none rounded-t-3xl bg-white p-0 text-ink backdrop:bg-black/40 sm:mx-auto sm:mb-auto sm:max-w-md sm:rounded-3xl">
        <div className="max-h-[75vh] overflow-y-auto px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-5">
          <h2 id={id} className="text-[20px] font-bold">{title}</h2>
          <div className="mt-3 space-y-2 text-[15px] font-normal leading-relaxed text-muted">{children}</div>
          <button type="button" onClick={() => setOpen(false)} className="press fig-cta mt-5 h-12 w-full text-[16px]">확인</button>
        </div>
      </dialog>, document.body)}
    </>
  );
}
