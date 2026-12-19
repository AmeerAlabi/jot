"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

export function haptic(ms: number | number[] = 12) {
  try {
    if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate(ms);
  } catch {
    /* ignore */
  }
}

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

export function LogoMark({ size = 32, className = "" }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={className} role="img" aria-label="jot logo">
      <rect width="64" height="64" rx="16" fill="#12372A" />
      <path d="M37 25 V40 a10 10 0 0 1 -10 10 H23" fill="none" stroke="#FAF4E6" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="37" cy="13.5" r="5" fill="#F2A81D" />
    </svg>
  );
}

export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`font-display text-2xl font-extrabold tracking-tight text-ink ${className}`}>
      jot
    </span>
  );
}

export function Dot({ className = "" }: { className?: string }) {
  return <span aria-hidden className={`inline-block h-2 w-2 rounded-full bg-marigold ${className}`} />;
}

export function TypingDots() {
  return (
    <span className="inline-flex items-center gap-1" aria-hidden>
      <span className="dot-1" />
      <span className="dot-2" />
      <span className="dot-3" />
    </span>
  );
}

export function CountUp({ value, format, duration = 700 }: { value: number; format: (n: number) => string; duration?: number }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    if (prefersReducedMotion() || from.current === value) {
      from.current = value;
      const t = setTimeout(() => setShown(value), 0);
      return () => clearTimeout(t);
    }
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const e = 1 - Math.pow(1 - p, 3);
      setShown(Math.round(a + (value - a) * e));
      if (p < 1) raf = requestAnimationFrame(step);
      else from.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      from.current = value;
    };
  }, [value, duration]);
  return <span className="num">{format(shown)}</span>;
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`shimmer ${className}`} aria-hidden />;
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="anim-fade flex items-center justify-between gap-3 rounded-2xl border border-debt/25 bg-debt/5 px-4 py-3 text-sm text-text">
      <span>{message}</span>
      {onRetry && (
        <button onClick={onRetry} className="min-h-11 shrink-0 rounded-xl bg-ink px-4 text-sm font-semibold text-paper hover:bg-ink-2">
          Try again
        </button>
      )}
    </div>
  );
}

export function Spinner({ className = "" }: { className?: string }) {
  return (
    <svg className={`animate-spin ${className}`} width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity=".25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function CheckIcon({ className = "", size = 16 }: { className?: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden>
      <path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="check-path" />
    </svg>
  );
}

export function Chevron({ open, className = "" }: { open: boolean; className?: string }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden className={`transition-transform ${open ? "rotate-90" : ""} ${className}`}>
      <path d="M9 6l6 6-6 6" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Bottom sheet on mobile, side drawer on desktop. */
export function Sheet({ open, onClose, title, children, wide = false, labelledBy }: { open: boolean; onClose: () => void; title?: string; children: ReactNode; wide?: boolean; labelledBy?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      prev?.focus?.();
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center lg:items-stretch lg:justify-end" role="presentation">
      <div className="anim-fade absolute inset-0 bg-ink/45 backdrop-blur-[2px]" onClick={onClose} aria-hidden />
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={labelledBy ? undefined : title}
        aria-labelledby={labelledBy}
        className={`anim-sheet-up lg:anim-sheet-left sheet-safe relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[28px] bg-paper shadow-2xl outline-none lg:max-h-none lg:rounded-none lg:rounded-l-[28px] ${wide ? "lg:max-w-2xl" : "lg:max-w-md"}`}
      >
        <div className="mx-auto mt-2 h-1.5 w-10 shrink-0 rounded-full bg-ink/20 lg:hidden" aria-hidden />
        {children}
      </div>
    </div>
  );
}

export function SheetHeader({ title, subtitle, onClose, id }: { title: string; subtitle?: string; onClose: () => void; id?: string }) {
  return (
    <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-4">
      <div className="min-w-0">
        <h2 id={id} className="font-display text-xl font-bold leading-tight text-ink">{title}</h2>
        {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
      </div>
      <button onClick={onClose} aria-label="Close" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-ink/5 text-ink hover:bg-ink/10">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" /></svg>
      </button>
    </div>
  );
}

export function Modal({ open, onClose, children, label, dismissable = true }: { open: boolean; onClose: () => void; children: ReactNode; label: string; dismissable?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && dismissable) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      prev?.focus?.();
    };
  }, [open, onClose, dismissable]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center p-4" role="presentation">
      <div className="anim-fade absolute inset-0 bg-ink/55 backdrop-blur-sm" onClick={dismissable ? onClose : undefined} aria-hidden />
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={label} className="anim-pop relative max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-3xl bg-paper p-5 shadow-2xl outline-none">
        {children}
      </div>
    </div>
  );
}

export function Pill({ children, tone = "ink", className = "" }: { children: ReactNode; tone?: "ink" | "ok" | "debt" | "marigold" | "muted"; className?: string }) {
  const map = {
    ink: "bg-ink/8 text-ink",
    ok: "bg-ok/12 text-ok",
    debt: "bg-debt/12 text-debt",
    marigold: "bg-marigold/25 text-[#7a5200]",
    muted: "bg-ink/6 text-muted",
  } as const;
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${map[tone]} ${className}`}>{children}</span>;
}
