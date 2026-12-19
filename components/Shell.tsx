"use client";

import Link from "next/link";
import { useState } from "react";
import { BooksPanel } from "./BooksPanel";
import { CallModal } from "./CallModal";
import { Chat } from "./Chat";
import { CustomerSheet } from "./CustomerSheet";
import { JotProvider, useJot } from "./JotProvider";
import { PhotoSheet } from "./PhotoReview";
import { TracePanel } from "./TracePanel";
import { Dot, LogoMark, Modal, Spinner, Wordmark } from "./ui";

type Tab = "chat" | "books" | "trace";

function Toasts() {
  const { toasts } = useJot();
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[70] flex flex-col items-center gap-2 px-4 lg:bottom-8" aria-live="polite" role="status">
      {toasts.map((t) => (
        <div key={t.id} className={`anim-toast pointer-events-auto max-w-sm rounded-full px-5 py-3 text-sm font-semibold shadow-xl ${t.kind === "err" ? "bg-debt text-white" : "bg-ink text-paper"}`}>
          {t.kind === "ok" && <span className="mr-1.5 text-marigold">●</span>}
          {t.text}
        </div>
      ))}
    </div>
  );
}

function TopBar() {
  const { state, undo, reset } = useJot();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [undoing, setUndoing] = useState(false);
  return (
    <header className="no-print flex h-14 shrink-0 items-center justify-between gap-2 border-b border-ink/10 bg-paper px-3 lg:px-5">
      <div className="flex min-w-0 items-center gap-2.5">
        <LogoMark size={32} />
        <Wordmark className="-ml-0.5" />
        <span className="mx-1 hidden h-5 w-px bg-ink/15 sm:block" aria-hidden />
        <span className="hidden min-w-0 truncate text-sm font-semibold text-ink-2 sm:block">{state?.shop.name ?? "Mama Sade Provisions"}</span>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <Link href="/report" className="hidden min-h-11 items-center rounded-full px-4 text-sm font-semibold text-ink hover:bg-ink/6 lg:inline-flex">Report</Link>
        <button
          onClick={async () => { setUndoing(true); await undo(); setUndoing(false); }}
          disabled={undoing}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-ink/7 px-4 text-sm font-semibold text-ink hover:bg-marigold/30"
        >
          {undoing ? <Spinner /> : <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M9 7L4 12l5 5M4 12h10a6 6 0 0 1 0 12" transform="translate(0 -4)" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>}
          Undo
        </button>
        <button onClick={() => setConfirm(true)} className="min-h-11 rounded-full px-3 text-sm font-semibold text-muted hover:bg-debt/10 hover:text-debt" aria-label="Reset demo">Reset</button>
      </div>
      <Modal open={confirm} onClose={() => setConfirm(false)} label="Reset demo">
        <h2 className="font-display text-xl font-extrabold text-ink">Reset the demo?</h2>
        <p className="mt-2 text-[15px] text-muted">This wipes today&apos;s entries and puts the sample shop back to how it started. Chat history clears too.</p>
        <div className="mt-5 grid grid-cols-2 gap-2">
          <button onClick={() => setConfirm(false)} className="min-h-12 rounded-2xl border-2 border-ink/20 bg-white font-bold text-ink">Keep it</button>
          <button
            disabled={busy}
            onClick={async () => { setBusy(true); await reset(); setBusy(false); setConfirm(false); }}
            className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-debt font-bold text-white disabled:opacity-60"
          >
            {busy ? <Spinner /> : null} Reset
          </button>
        </div>
      </Modal>
    </header>
  );
}

function TabBar({ tab, setTab }: { tab: Tab; setTab: (t: Tab) => void }) {
  const { inflight } = useJot();
  const items: { k: Tab | "report"; label: string; icon: React.ReactNode }[] = [
    { k: "chat", label: "Chat", icon: <path d="M5 6h14v9H10l-4 3v-3H5z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" fill="none" /> },
    { k: "books", label: "Books", icon: <path d="M6 4h11a1 1 0 0 1 1 1v14H7a1 1 0 0 1-1-1zM6 17h12M10 8h4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" /> },
    { k: "trace", label: "Trace", icon: <path d="M5 7h3l2 4 3-6 2 4h4M5 17h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" /> },
    { k: "report", label: "Report", icon: <path d="M7 4h8l3 3v13H7zM10 12h5M10 16h5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" /> },
  ];
  return (
    <nav aria-label="Main" className="no-print sheet-safe grid shrink-0 grid-cols-4 border-t border-ink/10 bg-paper lg:hidden">
      {items.map((it) => {
        const active = it.k === tab;
        const inner = (
          <>
            <span className="relative">
              <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden>{it.icon}</svg>
              {it.k === "trace" && inflight > 0 && <span className="live-dot absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-marigold" />}
            </span>
            <span className="text-[11.5px] font-semibold">{it.label}</span>
            <Dot className={`h-1.5 w-1.5 transition-opacity ${active ? "opacity-100" : "opacity-0"}`} />
          </>
        );
        const cls = `flex min-h-14 flex-col items-center justify-center gap-0.5 pt-1.5 ${active ? "text-ink" : "text-muted"}`;
        return it.k === "report" ? (
          <Link key={it.k} href="/report" className={cls}>{inner}</Link>
        ) : (
          <button key={it.k} onClick={() => setTab(it.k as Tab)} aria-current={active ? "page" : undefined} className={cls}>{inner}</button>
        );
      })}
    </nav>
  );
}

function Layout() {
  const [tab, setTab] = useState<Tab>("chat");
  const pane = (t: Tab) => `${tab === t ? "flex" : "hidden"} min-h-0 flex-col lg:flex`;
  return (
    <div className="flex h-dvh flex-col bg-paper">
      <TopBar />
      <main className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[340px_minmax(0,1fr)_390px]">
        <div className={`${pane("books")} border-ink/10 bg-paper-2/40 lg:border-r`}><div key={tab} className="anim-fade flex min-h-0 flex-1 flex-col lg:animate-none"><BooksPanel /></div></div>
        <div className={`${pane("chat")} ruled-paper`}><div key={tab} className="anim-fade flex min-h-0 flex-1 flex-col lg:animate-none"><Chat /></div></div>
        <div className={`${pane("trace")} border-ink/10 lg:border-l`}><div key={tab} className="anim-fade flex min-h-0 flex-1 flex-col lg:animate-none"><TracePanel /></div></div>
      </main>
      <TabBar tab={tab} setTab={setTab} />
      <CustomerSheet />
      <CallModal />
      <PhotoSheet />
      <Toasts />
    </div>
  );
}

export function Shell() {
  return (
    <JotProvider>
      <Layout />
    </JotProvider>
  );
}
