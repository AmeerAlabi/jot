"use client";

import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { Advice, AdviceBand, ReminderDraft } from "@/lib/contract";
import { formatDate, formatNaira, initials } from "@/lib/format";
import { useJot, type SheetMode } from "./JotProvider";
import { ErrorBox, haptic, Pill, Sheet, SheetHeader, Skeleton, Spinner } from "./ui";

const BAND: Record<AdviceBand, { tone: "ok" | "marigold" | "debt" | "muted"; label: string }> = {
  OK: { tone: "ok", label: "OK to give credit" },
  PART: { tone: "marigold", label: "Part credit" },
  CAUTION: { tone: "debt", label: "Caution" },
  NEW: { tone: "muted", label: "New customer" },
};

function AdviceCard({ a }: { a: Advice }) {
  const b = BAND[a.band];
  const pct = a.stats.on_time_rate === null ? "—" : `${Math.round(a.stats.on_time_rate * 100)}%`;
  const stats = [
    { l: "Credit sales", v: String(a.stats.credit_sales) },
    { l: "Paid on time", v: pct },
    { l: "Avg days late", v: a.stats.avg_days_late === null ? "—" : String(Math.round(a.stats.avg_days_late * 10) / 10) },
    { l: "Owes now", v: formatNaira(a.stats.outstanding), c: a.stats.outstanding > 0 ? "text-debt" : "" },
    { l: "Biggest credit", v: formatNaira(a.stats.largest_credit) },
    { l: "Last payment", v: a.stats.last_payment_date ? formatDate(a.stats.last_payment_date) : "—" },
  ];
  return (
    <div className="anim-pop overflow-hidden rounded-2xl border border-ink/12 bg-white shadow-sm">
      <div className="ruled-paper px-4 py-3.5">
        <Pill tone={b.tone}>{a.band} · {b.label}</Pill>
        <h3 className="font-display mt-2 text-xl font-extrabold leading-tight text-ink">{a.headline}</h3>
      </div>
      <dl className="grid grid-cols-2 gap-px bg-ink/8 text-sm">
        {stats.map((s) => (
          <div key={s.l} className="bg-white px-4 py-2.5"><dt className="text-[11px] font-medium text-muted">{s.l}</dt><dd className={`num font-bold ${s.c ?? ""}`}>{s.v}</dd></div>
        ))}
      </dl>
      {a.suggested_limit !== null && (
        <div className="flex items-center justify-between bg-marigold/20 px-4 py-3">
          <span className="text-sm font-semibold text-ink">Suggested limit</span>
          <span className="num font-display text-xl font-extrabold text-ink">{formatNaira(a.suggested_limit)}</span>
        </div>
      )}
      <p className="px-4 py-3 text-[14.5px] leading-snug text-text">{a.explanation}</p>
      <p className="border-t border-dashed border-ink/15 px-4 py-2.5 text-xs font-medium text-muted">{a.footer || "Based only on your own records."}</p>
    </div>
  );
}

function Inner({ id, initial }: { id: string; initial: SheetMode }) {
  const { state, closeCustomer, openCall, toast, loadState } = useJot();
  const smsOn = !!state?.flags.sms;
  const [smsTo, setSmsTo] = useState("");
  const [smsBusy, setSmsBusy] = useState(false);
  const [smsNote, setSmsNote] = useState<string | null>(null);
  const c = state?.customers.find((x) => x.id === id);
  const [refreshed, setRefreshed] = useState(false);
  // An old chat message can point at a customer the books no longer have: refresh once before giving up.
  useEffect(() => {
    if (c || refreshed) return;
    void loadState().finally(() => setRefreshed(true));
  }, [c, refreshed, loadState]);
  const [mode, setMode] = useState<SheetMode>(initial);
  const [advice, setAdvice] = useState<Advice | null>(null);
  const [aLoad, setALoad] = useState(false);
  const [aErr, setAErr] = useState<string | null>(null);
  const [tone, setTone] = useState<"gentle" | "firm">("gentle");
  const [lang, setLang] = useState<"en" | "pcm">("en");
  const [draft, setDraft] = useState<ReminderDraft | null>(null);
  const [dLoad, setDLoad] = useState(false);
  const [dErr, setDErr] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const loadAdvice = useCallback(async () => {
    setALoad(true);
    setAErr(null);
    try {
      setAdvice(await api.advisor(id));
    } catch (e) {
      setAErr(e instanceof ApiError ? e.message : "Couldn't get advice.");
    } finally {
      setALoad(false);
    }
  }, [id]);

  useEffect(() => {
    if (initial === "advice") {
      const t = setTimeout(() => void loadAdvice(), 0);
      return () => clearTimeout(t);
    }
  }, [initial, loadAdvice]);

  async function makeDraft() {
    setDLoad(true);
    setDErr(null);
    setSent(false);
    try {
      setDraft(await api.reminder(id, tone, lang));
    } catch (e) {
      setDErr(e instanceof ApiError ? e.message : "Couldn't write the reminder.");
    } finally {
      setDLoad(false);
    }
  }
  async function markSent() {
    if (!draft || sent) return;
    try {
      await api.reminderSent(draft.id);
      setSent(true);
      haptic(12);
      void loadState();
    } catch {
      /* non-blocking */
    }
  }
  async function sendSms() {
    if (!draft || smsBusy) return;
    setSmsBusy(true); setSmsNote(null);
    try {
      const r = await api.reminderSms(draft.id, smsTo.replace(/\s/g, ""));
      haptic(12);
      setSent(true);
      setSmsNote("Text sent. Checking delivery…");
      void loadState();
      for (let i = 0; i < 6; i++) {
        await new Promise((res) => setTimeout(res, 2500));
        const s = await api.reminderSmsStatus(r.sid).catch(() => null);
        if (!s) continue;
        if (s.status === "delivered") { setSmsNote("✓ Delivered to the phone."); break; }
        if (s.status === "failed" || s.status === "undelivered") { setSmsNote(`Not delivered. ${s.error ?? "The carrier rejected it."} Try WhatsApp instead.`); break; }
        setSmsNote(s.status === "sent" ? "Sent to the carrier, waiting for delivery…" : "Text sent. Checking delivery…");
      }
    } catch (e) {
      setSmsNote(e instanceof ApiError ? e.message : "Couldn't send the text.");
    } finally { setSmsBusy(false); }
  }
  async function copy() {
    if (!draft) return;
    try {
      await navigator.clipboard.writeText(draft.message);
      toast("Copied. Paste it anywhere.", "ok");
      void markSent();
    } catch {
      toast("Couldn't copy — select the text and copy it.", "err");
    }
  }

  if (!c) {
    return (
      <>
        <SheetHeader title="Customer" onClose={closeCustomer} />
        <div className="px-5 pb-6">
          {!refreshed ? <Skeleton className="h-24 w-full" /> : (
            <div className="rounded-2xl border border-ink/12 bg-white p-4 text-[15px] text-ink">
              <p className="font-semibold">This customer is no longer in your books.</p>
              <p className="mt-1 text-sm text-muted">The demo was probably reset. Pick them from the Books list instead.</p>
              <button onClick={closeCustomer} className="mt-3 min-h-11 rounded-full bg-ink px-5 text-sm font-semibold text-paper">Close</button>
            </div>
          )}
        </div>
      </>
    );
  }

  return (
    <>
      <SheetHeader id="cust-title" title={c.name} subtitle={c.phone ? `+${c.phone.replace(/^\+/, "")}` : "No phone saved"} onClose={closeCustomer} />
      <div className="scroll-thin min-h-0 flex-1 space-y-4 overflow-y-auto px-5 pb-6">
        <div className="flex items-center gap-4 rounded-2xl bg-white p-4 shadow-sm">
          <span className={`grid h-14 w-14 place-items-center rounded-full font-display text-lg font-bold ${c.outstanding > 0 ? "bg-debt/12 text-debt" : "bg-ok/12 text-ok"}`}>{initials(c.name)}</span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Outstanding</p>
            <p className={`num font-display text-3xl font-extrabold leading-tight ${c.outstanding > 0 ? "text-debt" : "text-ok"}`}>{c.outstanding > 0 ? formatNaira(c.outstanding) : "Settled ✓"}</p>
          </div>
        </div>
        {c.notes && <p className="ruled-paper rounded-2xl border border-ink/10 px-4 py-3 text-[14.5px] leading-7 text-text">{c.notes}</p>}

        <div className="grid grid-cols-3 gap-2">
          {([["advice", "Credit advice"], ["remind", "Send reminder"]] as const).map(([m, label]) => (
            <button
              key={m}
              onClick={() => { setMode(m); if (m === "advice" && !advice && !aLoad) void loadAdvice(); }}
              aria-pressed={mode === m}
              className={`min-h-14 rounded-2xl px-2 text-[13.5px] font-bold ${mode === m ? "bg-ink text-paper" : "bg-white text-ink shadow-sm hover:bg-marigold/25"}`}
            >
              {label}
            </button>
          ))}
          <button onClick={() => openCall(id)} className="min-h-14 rounded-2xl bg-white px-2 text-[13.5px] font-bold text-ink shadow-sm hover:bg-marigold/25">Call (demo)</button>
        </div>

        {mode === "advice" && (
          <div aria-live="polite">
            {aLoad && <div className="space-y-2" aria-label="Loading advice"><Skeleton className="h-24 w-full" /><Skeleton className="h-32 w-full" /></div>}
            {aErr && <ErrorBox message={aErr} onRetry={() => void loadAdvice()} />}
            {advice && !aLoad && <AdviceCard a={advice} />}
          </div>
        )}

        {mode === "remind" && (
          <div className="anim-fade space-y-3">
            <div>
              <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-muted">Tone</p>
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Tone">
                {(["gentle", "firm"] as const).map((t) => (
                  <button key={t} role="radio" aria-checked={tone === t} onClick={() => setTone(t)} className={`min-h-12 rounded-xl px-3 text-[15px] font-semibold capitalize ${tone === t ? "bg-ink text-paper" : "bg-white text-ink shadow-sm"}`}>{t}</button>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-1.5 text-xs font-bold uppercase tracking-wide text-muted">Language</p>
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Language">
                {([["en", "English"], ["pcm", "Pidgin"]] as const).map(([k, l]) => (
                  <button key={k} role="radio" aria-checked={lang === k} onClick={() => setLang(k)} className={`min-h-12 rounded-xl px-3 text-[15px] font-semibold ${lang === k ? "bg-ink text-paper" : "bg-white text-ink shadow-sm"}`}>{l}</button>
                ))}
              </div>
            </div>
            <button onClick={() => void makeDraft()} disabled={dLoad} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-marigold px-4 text-[15px] font-bold text-ink hover:bg-marigold-2 disabled:opacity-60">
              {dLoad ? <><Spinner /> Writing…</> : draft ? "Write it again" : "Write the reminder"}
            </button>
            {dErr && <ErrorBox message={dErr} onRetry={() => void makeDraft()} />}
            {draft && !dLoad && (
              <div className="anim-pop space-y-3">
                <div className="relative rounded-2xl rounded-tr-md bg-[#dcf8c6] p-4 text-[15px] leading-snug text-[#1b2b1b] shadow-sm">
                  <p className="whitespace-pre-wrap">{draft.message}</p>
                  <p className="num mt-2 text-right text-[11px] text-[#1b2b1b]/55">{formatNaira(draft.amount)} · {draft.tone} · {draft.language === "pcm" ? "Pidgin" : "English"}</p>
                </div>
                <a
                  href={draft.wa_link}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => void markSent()}
                  className="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-[#1fa855] px-4 text-base font-bold text-white shadow-md hover:bg-[#1a9549]"
                >
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M12 3.5a8.5 8.5 0 0 0-7.3 12.8L3.5 20.5l4.3-1.1A8.5 8.5 0 1 0 12 3.5z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /><path d="M8.5 9.5c.5 2.5 2.5 4.5 5 5l1.2-1.4-1.8-.9-.9.7c-.9-.4-1.7-1.2-2.1-2.1l.7-.9-.9-1.8z" fill="currentColor" /></svg>
                  Send on WhatsApp
                </a>
                <button onClick={() => void copy()} className="min-h-12 w-full rounded-2xl border-2 border-ink/20 bg-white px-4 text-[15px] font-bold text-ink hover:bg-ink/5">Copy text</button>
                {smsOn && (
                  <div className="rounded-2xl border-2 border-marigold bg-marigold/10 p-3">
                    <label htmlFor="sms-to" className="text-sm font-bold text-ink">Send as a text message (SMS)</label>
                    <p className="mt-0.5 text-xs text-muted">For the demo, use your own verified number (with +234).</p>
                    <div className="mt-2 flex gap-2">
                      <input id="sms-to" value={smsTo} onChange={(e) => setSmsTo(e.target.value)} inputMode="tel" autoComplete="off" placeholder="+234 801 234 5678" className="num min-h-12 min-w-0 flex-1 rounded-xl border border-ink/20 bg-white px-3 text-[16px] outline-none focus:border-marigold focus:ring-4 focus:ring-marigold/25" />
                      <button onClick={() => void sendSms()} disabled={smsBusy || smsTo.replace(/\D/g, "").length < 8} className="min-h-12 shrink-0 rounded-xl bg-ink px-4 text-sm font-bold text-paper hover:bg-ink-2 disabled:opacity-50">{smsBusy ? "Sending…" : "Send SMS"}</button>
                    </div>
                    {smsNote && <p role="status" className="mt-2 text-sm font-semibold text-ink">{smsNote}</p>}
                  </div>
                )}
                {sent && <p className="anim-pop text-center text-sm font-semibold text-ok">✓ Jot am down — marked as sent.</p>}
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
}

export function CustomerSheet() {
  const { sheet, closeCustomer } = useJot();
  return (
    <Sheet open={!!sheet} onClose={closeCustomer} labelledBy="cust-title">
      {sheet && <Inner key={`${sheet.id}-${sheet.mode}`} id={sheet.id} initial={sheet.mode} />}
    </Sheet>
  );
}
