"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { Report } from "@/lib/contract";
import { formatDate, formatNaira } from "@/lib/format";
import { CountUp, ErrorBox, LogoMark, Skeleton, Wordmark } from "./ui";
import { downloadReportPdf } from "./reportPdf";

export function ReportView() {
  const [days, setDays] = useState(30);
  const [r, setR] = useState<Report | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const download = async () => {
    if (!r) return;
    setSaving(true);
    try { await downloadReportPdf(r); } catch { setErr("Couldn't create the PDF. Please try again."); } finally { setSaving(false); }
  };

  const load = useCallback(async (d: number) => {
    setLoading(true);
    setErr(null);
    try {
      setR(await api.report(d));
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Couldn't build the report.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    const t = setTimeout(() => void load(days), 0);
    return () => clearTimeout(t);
  }, [days, load]);

  return (
    <div className="min-h-dvh bg-paper-2/50 pb-12">
      <div className="no-print sticky top-0 z-20 flex flex-wrap items-center justify-between gap-2 border-b border-ink/10 bg-paper px-4 py-2.5">
        <Link href="/" className="inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-sm font-semibold text-ink hover:bg-ink/6">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M15 6l-6 6 6 6" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /></svg> Back to jot
        </Link>
        <div className="flex items-center gap-2">
          <div className="flex rounded-full bg-ink/7 p-1" role="radiogroup" aria-label="Period">
            {[7, 30, 90].map((d) => (
              <button key={d} role="radio" aria-checked={days === d} onClick={() => setDays(d)} className={`min-h-10 rounded-full px-4 text-sm font-bold ${days === d ? "bg-ink text-paper" : "text-ink"}`}>{d}d</button>
            ))}
          </div>
          <button onClick={() => void download()} disabled={!r || saving} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-marigold px-5 text-sm font-bold text-ink hover:bg-marigold-2 disabled:opacity-50">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 19h14" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
            {saving ? "Preparing…" : "Download PDF"}
          </button>
        </div>
      </div>

      <main className="px-3 pt-5 sm:px-6">
        {err && <div className="mx-auto max-w-3xl"><ErrorBox message={err} onRetry={() => void load(days)} /></div>}
        <article className="print-sheet anim-fade mx-auto max-w-3xl rounded-3xl border border-ink/10 bg-white p-6 shadow-[var(--shadow-card)] sm:p-10">
          <header className="flex items-start justify-between gap-4 border-b-2 border-ink pb-5">
            <div>
              <div className="flex items-center gap-2"><LogoMark size={36} /><Wordmark className="text-3xl" /></div>
              <h1 className="font-display mt-4 text-2xl font-extrabold text-ink sm:text-3xl">Income record</h1>
              {loading && !r ? <Skeleton className="mt-2 h-5 w-48" /> : <p className="mt-1 text-[15px] font-semibold text-ink-2">{r?.shop}</p>}
            </div>
            <div className="text-right text-sm text-muted">
              <p className="font-semibold text-ink">Last {days} days</p>
              {r && <p className="num">{formatDate(r.period.from)} – {formatDate(r.period.to)}</p>}
            </div>
          </header>

          {loading && !r ? (
            <div className="mt-6 space-y-4"><Skeleton className="h-24 w-full" /><Skeleton className="h-40 w-full" /></div>
          ) : r ? (
            <div className={loading ? "opacity-60 transition-opacity" : ""}>
              <section className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3" aria-label="Totals">
                {[
                  { l: "Total sales", v: r.total_sales, c: "text-ink" },
                  { l: "Money collected", v: r.collected, c: "text-ok" },
                  { l: "Still owed", v: r.outstanding, c: "text-debt" },
                ].map((b) => (
                  <div key={b.l} className="rounded-2xl border border-ink/12 bg-paper px-4 py-4">
                    <p className="text-xs font-bold uppercase tracking-wide text-muted">{b.l}</p>
                    <p className={`font-display mt-1 text-3xl font-extrabold leading-tight ${b.c}`}><CountUp value={b.v} format={formatNaira} /></p>
                  </div>
                ))}
              </section>
              <p className="mt-2 text-sm text-muted"><span className="num font-semibold text-ink">{r.sales_count}</span> sales recorded in this period.</p>

              <div className="mt-6 grid gap-6 sm:grid-cols-2">
                <section aria-label="Top customers">
                  <h2 className="font-display text-lg font-bold text-ink">Top customers</h2>
                  <table className="mt-2 w-full text-[15px]">
                    <tbody>
                      {r.top_customers.map((c) => <tr key={c.name} className="border-b border-ink/10"><td className="py-2.5">{c.name}</td><td className="num py-2.5 text-right font-semibold">{formatNaira(c.bought)}</td></tr>)}
                      {r.top_customers.length === 0 && <tr><td className="py-3 text-muted">No sales yet.</td></tr>}
                    </tbody>
                  </table>
                </section>
                <section aria-label="Debts">
                  <h2 className="font-display text-lg font-bold text-ink">Who owes you</h2>
                  <table className="mt-2 w-full text-[15px]">
                    <tbody>
                      {r.debts.map((d) => (
                        <tr key={d.name} className="border-b border-ink/10">
                          <td className="py-2.5">{d.name}<span className="num block text-xs text-muted">oldest {d.oldest_days} day{d.oldest_days === 1 ? "" : "s"}</span></td>
                          <td className="num py-2.5 text-right font-semibold text-debt">{formatNaira(d.owes)}</td>
                        </tr>
                      ))}
                      {r.debts.length === 0 && <tr><td className="py-3 text-ok">Nobody owes you. 🎉</td></tr>}
                    </tbody>
                  </table>
                </section>
              </div>

              <footer className="mt-8 border-t border-dashed border-ink/25 pt-4 text-xs leading-relaxed text-muted">
                <p>{r.footer}</p>
                <p className="num mt-1">Generated {formatDate(r.generated_at)}</p>
              </footer>
            </div>
          ) : null}
        </article>
      </main>
    </div>
  );
}
