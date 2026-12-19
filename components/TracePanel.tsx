"use client";

import { useMemo, useState } from "react";
import type { TraceEvent, TraceKind } from "@/lib/contract";
import { timeAgo } from "@/lib/format";
import { useJot } from "./JotProvider";
import { Chevron, Dot, ErrorBox, Skeleton, TypingDots } from "./ui";

interface Run { id: string; events: TraceEvent[]; input: string; last: number }

function groupRuns(events: TraceEvent[]): Run[] {
  const map = new Map<string, TraceEvent[]>();
  for (const e of events) {
    const a = map.get(e.run_id);
    if (a) a.push(e);
    else map.set(e.run_id, [e]);
  }
  const runs: Run[] = [];
  for (const [id, evs] of map) {
    evs.sort((a, b) => a.step - b.step || new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
    const inp = evs.find((e) => e.kind === "input");
    const payloadText = inp && typeof inp.payload?.text === "string" ? (inp.payload.text as string) : inp && typeof inp.payload?.input === "string" ? (inp.payload.input as string) : "";
    runs.push({ id, events: evs, input: payloadText || inp?.label || evs[0]?.label || "(run)", last: Math.max(...evs.map((e) => new Date(e.created_at).getTime() || 0)) });
  }
  return runs.sort((a, b) => b.last - a.last);
}

export function runStats(events: TraceEvent[]) {
  const passed = events.filter((e) => e.kind === "evaluator" && e.ok === true).length;
  const failed = events.filter((e) => e.kind === "evaluator" && e.ok === false).length;
  const questions = events.filter((e) => e.kind === "question").length;
  const errors = events.filter((e) => e.kind === "error").length;
  return { passed, failed, questions, errors };
}

function statsText(s: ReturnType<typeof runStats>): string {
  const parts: string[] = [];
  if (s.passed) parts.push(`${s.passed} check${s.passed === 1 ? "" : "s"} passed`);
  if (s.failed) parts.push(`${s.failed} caught`);
  if (s.questions) parts.push(`${s.questions} question${s.questions === 1 ? "" : "s"} asked`);
  if (s.errors) parts.push(`${s.errors} error${s.errors === 1 ? "" : "s"}`);
  return parts.length ? parts.join(" · ") : "no checks yet";
}

const KIND: Record<TraceKind, { label: string; color: string; bg: string; icon: React.ReactNode }> = {
  input: { label: "input", color: "#5F6B63", bg: "rgba(95,107,99,.14)", icon: <path d="M7 8h10M7 12h7M7 16h4" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /> },
  plan: { label: "plan", color: "#1D4D3B", bg: "rgba(29,77,59,.14)", icon: <path d="M5 7l2 2 3-3M13 8h6M5 15l2 2 3-3M13 16h6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /> },
  tool: { label: "tool", color: "#12372A", bg: "rgba(18,55,42,.14)", icon: <path d="M14.5 6.5a4 4 0 0 0-5 5L4 17l3 3 5.5-5.5a4 4 0 0 0 5-5l-2.5 2.5-2.5-.5-.5-2.5 2.5-2.5z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" fill="none" /> },
  evaluator: { label: "check", color: "#2E8B57", bg: "rgba(46,139,87,.16)", icon: <path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none" /> },
  question: { label: "ask", color: "#9a6500", bg: "rgba(242,168,29,.28)", icon: <path d="M9.5 9a2.5 2.5 0 1 1 3.6 2.2c-.7.4-1.1.9-1.1 1.8M12 17v.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" fill="none" /> },
  answer: { label: "answer", color: "#9a6500", bg: "rgba(242,168,29,.28)", icon: <path d="M6 12h12M13 7l5 5-5 5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none" /> },
  result: { label: "result", color: "#2E8B57", bg: "rgba(46,139,87,.16)", icon: <path d="M6 5h9l3 3v11H6zM9 12h6M9 16h6" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" fill="none" /> },
  error: { label: "error", color: "#C8402B", bg: "rgba(200,64,43,.16)", icon: <path d="M12 6v8M12 17.5v.5" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" fill="none" /> },
};

function EventRow({ e, index }: { e: TraceEvent; index: number }) {
  const [open, setOpen] = useState(false);
  const fail = e.kind === "evaluator" && e.ok === false;
  const k = fail ? KIND.error : KIND[e.kind] ?? KIND.plan;
  const keys = Object.keys(e.payload ?? {});
  const compact = keys.length ? JSON.stringify(e.payload) : "";
  const label = e.kind === "evaluator" ? `${e.ok === false ? "caught" : "passed"} · ${e.label}` : e.label;
  return (
    <li className="anim-pop relative flex gap-3 pb-3 last:pb-0" style={{ animationDelay: `${Math.min(index, 8) * 40}ms` }}>
      <span className="absolute bottom-0 left-[13px] top-7 w-px bg-ink/12 last:hidden" aria-hidden />
      <span className="relative z-10 grid h-7 w-7 shrink-0 place-items-center rounded-full" style={{ background: k.bg, color: k.color }} aria-hidden>
        <svg width="16" height="16" viewBox="0 0 24 24">{k.icon}</svg>
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <p className={`min-w-0 text-[13.5px] font-semibold leading-snug ${fail ? "text-debt" : "text-ink"}`}>
            <span className="mr-1.5 font-mono text-[10px] font-bold uppercase tracking-wider" style={{ color: k.color }}>{fail ? "fail" : k.label}</span>
            <span className="break-words">{label}</span>
          </p>
          {e.latency_ms > 0 && <span className="num shrink-0 rounded-full bg-ink/7 px-2 py-0.5 font-mono text-[10.5px] text-muted">{e.latency_ms >= 1000 ? `${(e.latency_ms / 1000).toFixed(1)}s` : `${e.latency_ms}ms`}</span>}
        </div>
        {compact && (
          <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="mt-1 block w-full min-h-6 text-left">
            {open ? (
              <pre className="anim-fade scroll-thin max-h-56 overflow-auto rounded-lg bg-ink px-3 py-2 font-mono text-[11px] leading-relaxed text-paper/90">{JSON.stringify(e.payload, null, 2)}</pre>
            ) : (
              <span className="flex items-center gap-1 font-mono text-[11px] text-muted"><Chevron open={false} className="shrink-0" /><span className="truncate">{compact}</span></span>
            )}
          </button>
        )}
      </div>
    </li>
  );
}

function RunCard({ run, defaultOpen, running }: { run: Run; defaultOpen: boolean; running?: boolean }) {
  const [override, setOverride] = useState<boolean | null>(null);
  const open = override ?? defaultOpen;
  const s = runStats(run.events);
  const totalMs = run.events.reduce((a, e) => a + (e.latency_ms || 0), 0);
  const bad = s.failed || s.errors;
  return (
    <article className="anim-pop overflow-hidden rounded-2xl border border-ink/12 bg-white shadow-sm">
      <button onClick={() => setOverride(!open)} aria-expanded={open} className="flex min-h-14 w-full items-start gap-3 px-3.5 py-3 text-left">
        <span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${running ? "live-dot bg-marigold" : bad ? "bg-debt" : "bg-ok"}`} aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[14px] font-bold text-ink">“{run.input}”</span>
          <span className="mt-0.5 block text-xs text-muted">{statsText(s)} · <span className="num">{totalMs}ms</span> · {timeAgo(new Date(run.last).toISOString())}</span>
        </span>
        <Chevron open={open} className="mt-1 text-muted" />
      </button>
      {open && (
        <ol className="border-t border-dashed border-ink/15 bg-paper/60 px-3.5 py-3.5">
          {run.events.map((e, i) => <EventRow key={e.id} e={e} index={i} />)}
        </ol>
      )}
    </article>
  );
}

export function TracePanel() {
  const { events, traceErr, loadTrace, inflight } = useJot();
  const runs = useMemo(() => groupRuns(events), [events]);
  const latest = runs[0];
  const s = latest ? runStats(latest.events) : null;

  return (
    <section aria-label="Agent trace" className="flex h-full min-h-0 flex-col bg-paper-2/60">
      <header className="px-4 pb-3 pt-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-ink">Agent trace <Dot className="ml-0.5 align-middle" /></h2>
          {inflight > 0 && (
            <span className="inline-flex items-center gap-2 rounded-full bg-marigold/30 px-3 py-1 text-xs font-bold text-ink" role="status">
              <span className="live-dot h-2 w-2 rounded-full bg-marigold" /> running
            </span>
          )}
        </div>
        <p className="mt-1 text-[13px] font-medium text-ink-2">
          {s ? <><span className="text-ok">●</span> {statsText(s)} <span className="text-muted">— latest run</span></> : "Every step jot takes shows up here, live."}
        </p>
      </header>

      <div className="scroll-thin min-h-0 flex-1 space-y-3 overflow-y-auto px-3 pb-3">
        {traceErr && <ErrorBox message={traceErr} onRetry={() => void loadTrace()} />}
        {inflight > 0 && (
          <div className="anim-pop flex items-center gap-3 rounded-2xl border-2 border-dashed border-marigold bg-marigold/10 px-4 py-3 text-sm font-semibold text-ink" role="status">
            <TypingDots /> jot is working through the steps…
          </div>
        )}
        {!events.length && !traceErr && inflight === 0 && (
          <div className="rounded-2xl border border-dashed border-ink/20 px-4 py-8 text-center">
            <p className="font-display text-base font-bold text-ink">Nothing yet.</p>
            <p className="mt-1 text-sm text-muted">Say something to jot and watch it plan, call tools, and check its own work.</p>
            <div className="mt-4 space-y-2" aria-hidden><Skeleton className="mx-auto h-3 w-3/4" /><Skeleton className="mx-auto h-3 w-1/2" /></div>
          </div>
        )}
        {runs.map((r, i) => <RunCard key={r.id} run={r} defaultOpen={i === 0} />)}
      </div>

      <footer className="border-t border-ink/10 bg-ink px-4 py-3 text-paper">
        <p className="mb-1.5 text-[10.5px] font-bold uppercase tracking-[0.14em] text-marigold">Safety rules</p>
        <ul className="space-y-1 text-[12.5px] leading-snug text-paper/90">
          <li>✓ AI never does the maths</li>
          <li>✓ Nothing is booked without passing the checks</li>
          <li>✓ Unsure means ask, not guess</li>
        </ul>
      </footer>
    </section>
  );
}
