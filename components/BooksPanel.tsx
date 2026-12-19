"use client";

import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { Summary } from "@/lib/contract";
import { formatNaira, initials, timeAgo } from "@/lib/format";
import { useJot } from "./JotProvider";
import { CountUp, Dot, ErrorBox, Pill, Skeleton } from "./ui";

function TodayStrip() {
  const { state, stateLoading } = useJot();
  const t = state?.totals;
  const cells = [
    { label: "Sales today", value: t?.sales_today ?? 0, color: "text-ink" },
    { label: "Collected", value: t?.collected_today ?? 0, color: "text-ok" },
    { label: "Owed", value: t?.outstanding ?? 0, color: "text-debt" },
  ];
  return (
    <div className="grid grid-cols-3 gap-2" aria-label="Today">
      {cells.map((c) => (
        <div key={c.label} className="rounded-2xl border border-ink/10 bg-white px-3 py-2.5 shadow-sm">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{c.label}</p>
          {stateLoading && !t ? <Skeleton className="mt-1.5 h-6 w-full" /> : (
            <p className={`font-display mt-0.5 text-[19px] font-extrabold leading-tight ${c.color}`}>
              <CountUp value={c.value} format={formatNaira} />
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

function SummaryCard() {
  const { state, speak, toast } = useJot();
  const [s, setS] = useState<Summary | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const key = state ? `${state.totals.outstanding}-${state.totals.sales_today}-${state.totals.collected_today}` : "";
  const load = useCallback(async () => {
    try {
      setS(await api.summary());
      setErr(null);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Couldn't load today's summary.");
    }
  }, []);
  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load, key]);

  if (err && !s) return <ErrorBox message={err} onRetry={() => void load()} />;
  if (!s) return <Skeleton className="h-36 w-full" />;
  return (
    <div className="anim-pop overflow-hidden rounded-2xl bg-ink text-paper shadow-md">
      <div className="px-4 pb-3 pt-3.5">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-base font-bold">Today in your shop <Dot className="ml-1 align-middle" /></h3>
          <button
            onClick={() => { speak(s.text); toast("Reading it to you…", "info"); }}
            aria-label="Read the summary aloud"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-marigold px-3.5 text-[13px] font-bold text-ink hover:bg-marigold-2"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4z" fill="currentColor" /><path d="M15.5 8.5a5 5 0 0 1 0 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
            Read it to me
          </button>
        </div>
        <p className="mt-1.5 text-[14px] leading-snug text-paper/90">{s.text}</p>
        {s.low_stock.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-paper/60">Running low</span>
            {s.low_stock.map((l) => <span key={l.name} className="rounded-full bg-marigold/25 px-2.5 py-0.5 text-xs font-semibold text-marigold-2">{l.name} · {l.stock_qty}</span>)}
          </div>
        )}
      </div>
    </div>
  );
}

export function BooksPanel() {
  const { state, stateErr, stateLoading, loadState, openCustomer } = useJot();
  const customers = [...(state?.customers ?? [])].sort((a, b) => b.outstanding - a.outstanding);
  const items = state?.items ?? [];
  return (
    <section aria-label="Books" className="flex h-full min-h-0 flex-col">
      <div className="scroll-thin min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-6 pt-4">
        <h2 className="font-display text-lg font-bold text-ink">Books <Dot className="ml-0.5 align-middle" /></h2>
        {stateErr && !state && <ErrorBox message={stateErr} onRetry={() => void loadState()} />}
        <TodayStrip />
        <SummaryCard />

        <div>
          <h3 className="mb-2 flex items-baseline justify-between text-[13px] font-bold uppercase tracking-wide text-muted">Customers <span className="num font-medium normal-case">{customers.length}</span></h3>
          <ul className="space-y-2">
            {stateLoading && !state && [0, 1, 2].map((i) => <li key={i}><Skeleton className="h-16 w-full" /></li>)}
            {customers.map((c) => (
              <li key={c.id}>
                <button onClick={() => openCustomer(c.id)} className="flex min-h-16 w-full items-center gap-3 rounded-2xl border border-ink/10 bg-white px-3 py-2.5 text-left shadow-sm hover:border-marigold hover:shadow-md">
                  <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-full font-display text-sm font-bold ${c.outstanding > 0 ? "bg-debt/12 text-debt" : "bg-ok/12 text-ok"}`}>{initials(c.name)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold text-ink">{c.name}</span>
                    <span className="block truncate text-xs text-muted">{c.last_activity ? `Last activity ${timeAgo(c.last_activity)}` : "No activity yet"}</span>
                  </span>
                  {c.outstanding > 0 ? (
                    <span className="num text-right text-[15px] font-bold text-debt">{formatNaira(c.outstanding)}</span>
                  ) : (
                    <Pill tone="ok">settled</Pill>
                  )}
                </button>
              </li>
            ))}
            {state && customers.length === 0 && <li className="rounded-2xl border border-dashed border-ink/20 p-5 text-center text-sm text-muted">No customers yet. Tell jot about your first sale.</li>}
          </ul>
        </div>

        <div>
          <h3 className="mb-2 flex items-baseline justify-between text-[13px] font-bold uppercase tracking-wide text-muted">Stock <span className="num font-medium normal-case">{items.length}</span></h3>
          <ul className="divide-y divide-ink/8 overflow-hidden rounded-2xl border border-ink/10 bg-white shadow-sm">
            {stateLoading && !state && [0, 1].map((i) => <li key={i} className="p-3"><Skeleton className="h-6 w-full" /></li>)}
            {items.map((it) => (
              <li key={it.id} className="flex min-h-14 items-center justify-between gap-3 px-3.5 py-2.5">
                <span className="min-w-0">
                  <span className="block truncate text-[15px] font-medium text-ink">{it.name}</span>
                  {it.last_unit_price !== null && <span className="num block text-xs text-muted">last {formatNaira(it.last_unit_price)}{it.unit ? ` / ${it.unit}` : ""}</span>}
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  {it.low && <Pill tone="marigold">low</Pill>}
                  <span className={`num text-[15px] font-bold ${it.low ? "text-[#a86f00]" : "text-ink"}`}>{it.stock_qty}{it.unit ? <span className="ml-1 text-xs font-medium text-muted">{it.unit}</span> : null}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
