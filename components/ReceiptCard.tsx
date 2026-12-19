"use client";

import { useState } from "react";
import type { Receipt } from "@/lib/contract";
import { formatNaira } from "@/lib/format";
import { useJot } from "./JotProvider";
import { CheckIcon, Chevron } from "./ui";

export function ReceiptCard({ receipt, canUndo = true }: { receipt: Receipt; canUndo?: boolean }) {
  const { openCustomer, openCall, undo, send } = useJot();
  const [open, setOpen] = useState(false);
  const [undone, setUndone] = useState(false);
  const cid = receipt.customer_id ?? receipt.customer?.id;
  const hasMoney = receipt.total !== undefined || receipt.lines?.length;

  function act(kind: "remind" | "advise" | "undo" | "call", label: string) {
    if (kind === "undo") {
      setUndone(true);
      void undo();
    } else if (kind === "remind") {
      if (cid) openCustomer(cid, "remind");
      else void send(label);
    } else if (kind === "advise") {
      if (cid) openCustomer(cid, "advice");
      else void send(label);
    } else if (kind === "call") {
      if (cid) openCall(cid);
    }
  }

  return (
    <div className="mt-2 overflow-hidden rounded-2xl border border-ink/12 bg-paper shadow-sm">
      <div className="flex items-center justify-between gap-2 border-b border-dashed border-ink/20 bg-ink px-4 py-2.5 text-paper">
        <div className="flex min-w-0 items-center gap-2">
          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-marigold text-ink"><CheckIcon size={14} /></span>
          <span className="truncate font-display text-base font-bold">{receipt.title}</span>
        </div>
        {receipt.customer && <span className="shrink-0 truncate text-xs font-medium text-paper/80">{receipt.customer.name}</span>}
      </div>

      <div className="ruled-paper space-y-1.5 px-4 py-3 text-[15px]">
        {receipt.lines?.map((l, i) => (
          <div key={i} className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate">
              <span className="num font-semibold">{l.qty}</span> × {l.item}
              <span className="num ml-1 text-xs text-muted">@ {formatNaira(l.unit_price)}</span>
            </span>
            <span className="num shrink-0 font-medium">{formatNaira(l.line_total)}</span>
          </div>
        ))}
        {receipt.rows?.map((r, i) => (
          <div key={`r${i}`} className="flex items-baseline justify-between gap-3">
            <span className="text-muted">{r.label}</span>
            <span className={`num text-right font-semibold ${r.tone === "debt" ? "text-debt" : r.tone === "ok" ? "text-ok" : r.tone === "muted" ? "text-muted" : ""}`}>{r.value}</span>
          </div>
        ))}
        {hasMoney && (
          <div className="mt-2 space-y-1 border-t border-ink/15 pt-2">
            {receipt.total !== undefined && (
              <div className="flex justify-between"><span className="text-muted">Total</span><span className="num text-lg font-bold">{formatNaira(receipt.total)}</span></div>
            )}
            {receipt.paid !== undefined && (
              <div className="flex justify-between"><span className="text-muted">Paid</span><span className="num font-semibold text-ok">{formatNaira(receipt.paid)}</span></div>
            )}
            {receipt.owes !== undefined && receipt.owes > 0 && (
              <div className="flex justify-between"><span className="font-medium">Owes</span><span className="num text-lg font-bold text-debt">{formatNaira(receipt.owes)}</span></div>
            )}
          </div>
        )}
      </div>

      {receipt.checks && receipt.checks.length > 0 && (
        <div className="border-t border-ink/10 px-4 py-2">
          <button
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-ok/12 px-3 py-1 text-xs font-bold text-ok hover:bg-ok/20"
          >
            <CheckIcon size={13} /> Checked · {receipt.checks.length} {receipt.checks.length === 1 ? "rule" : "rules"} passed
            <Chevron open={open} />
          </button>
          {open && (
            <ul className="anim-fade mt-2 space-y-1 text-[13px]">
              {receipt.checks.map((c) => (
                <li key={c.rule} className="flex items-start gap-2">
                  <span className="mt-0.5 text-ok"><CheckIcon size={13} /></span>
                  <span><span className="font-mono text-xs text-muted">rule {c.rule}</span> · {c.name}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {receipt.actions && receipt.actions.length > 0 && (
        <div className="flex flex-wrap gap-2 border-t border-ink/10 px-3 py-2.5">
          {receipt.actions
            .filter((a) => (a.kind === "undo" ? canUndo : true))
            .map((a) => (
              <button
                key={a.kind + a.label}
                disabled={a.kind === "undo" && undone}
                onClick={() => act(a.kind, a.label)}
                className={`min-h-11 rounded-full px-4 text-sm font-semibold ${
                  a.kind === "undo" ? "border border-ink/20 text-ink hover:bg-ink/5" : "bg-ink/8 text-ink hover:bg-marigold/30"
                } disabled:opacity-40`}
              >
                {a.kind === "undo" && undone ? "Undone" : a.label}
              </button>
            ))}
        </div>
      )}
    </div>
  );
}
