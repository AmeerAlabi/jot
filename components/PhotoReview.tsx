"use client";

import { useEffect, useState } from "react";
import type { PhotoImport, PhotoRow } from "@/lib/contract";
import { formatNaira } from "@/lib/format";
import { useJot } from "./JotProvider";
import { Pill, Sheet, SheetHeader, Spinner } from "./ui";

function Scanning({ preview }: { preview: string }) {
  const [line, setLine] = useState(1);
  useEffect(() => {
    const t = setInterval(() => setLine((l) => (l % 9) + 1), 900);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="px-5 pb-6">
      <div className="relative mx-auto aspect-[3/4] max-h-[50dvh] overflow-hidden rounded-2xl border border-ink/15 bg-ink/5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={preview} alt="Your notebook page" className="h-full w-full object-cover opacity-90" />
        <div className="scanline" aria-hidden />
      </div>
      <p className="mt-4 flex items-center justify-center gap-2 text-[15px] font-semibold text-ink" role="status"><Spinner /> reading line {line}…</p>
      <div className="mx-auto mt-3 h-2 w-3/4 overflow-hidden rounded-full bg-ink/10"><div className="shimmer h-full w-full" /></div>
    </div>
  );
}

function ReviewTable({ data, preview, onConfirm, busy }: { data: PhotoImport; preview: string; onConfirm: (rows: PhotoRow[]) => void; busy: boolean }) {
  const [rows, setRows] = useState<PhotoRow[]>(data.rows);
  const sum = rows.reduce((a, r) => a + (Number.isFinite(r.amount) ? r.amount : 0), 0);
  const pt = data.page_total;
  const matches = pt === null ? null : pt === sum;
  const blocked = rows.some((r) => r.flag === "unreadable" && !(r.amount > 0));
  const upd = (id: string, patch: Partial<PhotoRow>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  return (
    <>
      <div className="scroll-thin min-h-0 flex-1 space-y-3 overflow-y-auto px-5 pb-4">
        {pt !== null ? (
          <div role="status" className={`anim-pop rounded-2xl px-4 py-3 text-sm font-semibold ${matches ? "bg-ok/12 text-ok" : "bg-debt/10 text-debt"}`}>
            Page total <span className="num">{formatNaira(pt)}</span> vs rows <span className="num">{formatNaira(sum)}</span>
            {matches ? " — matches ✓" : <> — off by <span className="num">{formatNaira(Math.abs(pt - sum))}</span>. Check the rows.</>}
          </div>
        ) : (
          <div className="rounded-2xl bg-ink/6 px-4 py-3 text-sm font-medium text-muted">No page total found. Rows add up to <span className="num font-bold text-ink">{formatNaira(sum)}</span>.</div>
        )}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={preview} alt="Your notebook page" className="h-24 w-full rounded-xl border border-ink/10 object-cover object-top" />

        <ul className="space-y-2.5">
          {rows.map((r) => {
            const unreadable = r.flag === "unreadable" && !(r.amount > 0);
            return (
              <li key={r.id} className={`anim-pop rounded-2xl border bg-white p-3 shadow-sm ${unreadable ? "border-debt/50" : r.flag === "low_confidence" ? "border-marigold" : "border-ink/10"}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {r.flag === "low_confidence" && <Pill tone="marigold">low confidence</Pill>}
                    {r.flag === "unreadable" && (unreadable ? <Pill tone="debt">unreadable · Tap to fix</Pill> : <Pill tone="ok">fixed</Pill>)}
                    {r.flag === "duplicate" && <Pill tone="muted">possible duplicate</Pill>}
                    {r.flag === "ok" && <Pill tone="ok">clear</Pill>}
                  </div>
                  <button onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))} aria-label={`Delete row for ${r.customer_name || "this line"}`} className="grid h-11 w-11 place-items-center rounded-full text-muted hover:bg-debt/10 hover:text-debt">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  </button>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <label className="block text-[11px] font-semibold text-muted">Customer
                    <input value={r.customer_name} onChange={(e) => upd(r.id, { customer_name: e.target.value })} className="mt-0.5 min-h-11 w-full rounded-xl border border-ink/15 px-3 text-[15px] font-medium text-ink outline-none focus:border-marigold focus:ring-4 focus:ring-marigold/25" />
                  </label>
                  <label className="block text-[11px] font-semibold text-muted">Item
                    <input value={r.item ?? ""} onChange={(e) => upd(r.id, { item: e.target.value || null })} className="mt-0.5 min-h-11 w-full rounded-xl border border-ink/15 px-3 text-[15px] font-medium text-ink outline-none focus:border-marigold focus:ring-4 focus:ring-marigold/25" />
                  </label>
                  <label className="col-span-2 block text-[11px] font-semibold text-muted">Amount (₦)
                    <input
                      inputMode="numeric"
                      value={r.amount ? String(r.amount) : ""}
                      placeholder="0"
                      onChange={(e) => {
                        const n = parseInt(e.target.value.replace(/[^\d]/g, ""), 10);
                        upd(r.id, { amount: Number.isFinite(n) ? n : 0 });
                      }}
                      className={`num mt-0.5 min-h-11 w-full rounded-xl border px-3 text-[17px] font-bold text-ink outline-none focus:ring-4 focus:ring-marigold/25 ${unreadable ? "border-debt" : "border-ink/15 focus:border-marigold"}`}
                    />
                  </label>
                </div>
                <div className="mt-2 flex items-center gap-2" aria-label={`Confidence ${Math.round(r.confidence * 100)}%`}>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink/10"><div className={`h-full rounded-full ${r.confidence > 0.8 ? "bg-ok" : r.confidence > 0.5 ? "bg-marigold" : "bg-debt"}`} style={{ width: `${Math.round(r.confidence * 100)}%` }} /></div>
                  <span className="num text-[11px] font-semibold text-muted">{Math.round(r.confidence * 100)}%</span>
                </div>
                {r.note && <p className="mt-1 text-xs italic text-muted">“{r.note}”</p>}
              </li>
            );
          })}
          {rows.length === 0 && <li className="rounded-2xl border border-dashed border-ink/20 p-5 text-center text-sm text-muted">All rows removed.</li>}
        </ul>
      </div>
      <div className="border-t border-ink/10 bg-paper px-5 py-3">
        <button
          disabled={blocked || busy || rows.length === 0}
          onClick={() => onConfirm(rows.map((r) => (r.flag === "unreadable" && r.amount > 0 ? { ...r, flag: "ok" as const } : r)))}
          className="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-ink text-base font-bold text-paper shadow-md hover:bg-ink-2 disabled:opacity-40"
        >
          {busy ? <><Spinner /> Booking…</> : `Confirm ${rows.length} ${rows.length === 1 ? "row" : "rows"} · ${formatNaira(sum)}`}
        </button>
        {blocked && <p className="mt-1.5 text-center text-xs font-medium text-debt">Fix the unreadable rows first — add an amount.</p>}
      </div>
    </>
  );
}

export function PhotoSheet() {
  const { photo, closePhoto, confirmPhoto, inflight, startPhoto } = useJot();
  const open = !!photo;
  return (
    <Sheet open={open} onClose={closePhoto} labelledBy="photo-title" wide>
      {photo?.phase === "scanning" && (<><SheetHeader id="photo-title" title="Reading your notebook" subtitle="Hold on — jot is going line by line." onClose={closePhoto} /><Scanning preview={photo.preview} /></>)}
      {photo?.phase === "review" && (
        <>
          <SheetHeader id="photo-title" title="Check before booking" subtitle="Fix anything wrong. Nothing is booked until you confirm." onClose={closePhoto} />
          <ReviewTable key={photo.data.batch_id} data={photo.data} preview={photo.preview} busy={inflight > 0} onConfirm={(rows) => void confirmPhoto(photo.data.batch_id, rows)} />
        </>
      )}
      {photo?.phase === "error" && (
        <>
          <SheetHeader id="photo-title" title="Couldn't read that page" onClose={closePhoto} />
          <div className="space-y-3 px-5 pb-6">
            <p role="alert" className="rounded-2xl bg-debt/8 px-4 py-3 text-sm text-text">{photo.message}</p>
            <label className="flex min-h-12 w-full cursor-pointer items-center justify-center rounded-2xl bg-marigold font-bold text-ink hover:bg-marigold-2">
              Try another photo
              <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void startPhoto(f); }} />
            </label>
          </div>
        </>
      )}
    </Sheet>
  );
}
