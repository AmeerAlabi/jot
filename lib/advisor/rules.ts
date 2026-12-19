// Credit advisor: transparent rules over the trader's OWN records. The AI never decides the band.
import type { Advice, AdviceBand } from "../contract";

export type SaleHist = { id: string; total: number; created_at: string; due_date: string | null };
export type PayHist = { sale_id: string | null; amount: number; created_at: string };
const DAY = 86_400_000;
const dayDiff = (a: number, b: number) => Math.round((a - b) / DAY);

export function computeAdvice(customer: { id: string; name: string }, sales: SaleHist[], pays: PayHist[], outstanding: number, now = Date.now()): Advice {
  const credit = [];
  const late: number[] = []; let onTime = 0, judged = 0, overdue = false;
  for (const s of sales) {
    const mine = pays.filter((p) => p.sale_id === s.id).sort((a, b) => a.created_at.localeCompare(b.created_at));
    const atSale = mine.filter((p) => new Date(p.created_at).getTime() - new Date(s.created_at).getTime() < 3_600_000).reduce((a, p) => a + p.amount, 0);
    if (atSale >= s.total) continue; // paid in full at the time: not a credit sale
    credit.push(s);
    const due = s.due_date ? new Date(s.due_date + "T23:59:59").getTime() : new Date(s.created_at).getTime() + 7 * DAY;
    let cum = 0, settledAt: number | null = null;
    for (const p of mine) { cum += p.amount; if (cum >= s.total) { settledAt = new Date(p.created_at).getTime(); break; } }
    if (settledAt != null) { judged++; const l = Math.max(0, dayDiff(settledAt, due)); late.push(l); if (l === 0) onTime++; }
    else if (due < now) { overdue = true; judged++; late.push(Math.max(1, dayDiff(now, due))); }
  }
  const on_time_rate = judged ? Math.round((onTime / judged) * 100) / 100 : null;
  const avg_days_late = late.length ? Math.round((late.reduce((a, b) => a + b, 0) / late.length) * 10) / 10 : null;
  const largest = credit.reduce((m, s) => Math.max(m, s.total), 0);
  const lastPay = pays.map((p) => p.created_at).sort().pop() ?? null;
  const round500 = (n: number) => Math.round(n / 500) * 500;

  let band: AdviceBand, headline: string, limit: number | null;
  if (sales.length === 0) { band = "NEW"; headline = "New customer: start small"; limit = 10000; }
  else if (overdue || (outstanding > 0 && avg_days_late != null && avg_days_late > 7)) { band = "CAUTION"; headline = "Be careful: collect what is owed first"; limit = null; }
  else if (judged >= 2 && on_time_rate! >= 0.8 && (avg_days_late ?? 0) <= 2) { band = "OK"; headline = "Good record: credit is fine"; limit = Math.max(0, round500(largest) - outstanding); }
  else if (credit.length === 0 && sales.length >= 3) { band = "OK"; headline = "Always paid in full: credit is fine"; limit = round500(Math.max(...sales.map((s) => s.total)) * 0.5); }
  else { band = "PART"; headline = "Part credit, with a deposit"; limit = round500(Math.max(largest, 10000) * 0.5); }

  return {
    customer, band, headline,
    stats: { credit_sales: credit.length, on_time_rate, avg_days_late, outstanding, largest_credit: largest, last_payment_date: lastPay },
    suggested_limit: limit, explanation: "", footer: "Based only on your own records.",
  };
}

const n = (x: number) => "₦" + x.toLocaleString("en-NG");
/** Plain template wording; always correct. The AI may rephrase it, but only if it keeps the same numbers. */
export function templateExplanation(a: Advice): string {
  const s = a.stats, who = a.customer.name;
  if (a.band === "NEW") return `You have no records for ${who} yet. Based only on your own records, start small: about ${n(a.suggested_limit ?? 10000)} or ask for a deposit.`;
  const parts: string[] = [];
  if (s.credit_sales) parts.push(`${who} has taken credit ${s.credit_sales} time${s.credit_sales > 1 ? "s" : ""}${s.on_time_rate != null ? `, paid on time ${Math.round(s.on_time_rate * 100)}% of the time` : ""}${s.avg_days_late ? `, about ${s.avg_days_late} days late on average` : ""}.`);
  else parts.push(`${who} has always paid in full.`);
  if (s.outstanding > 0) parts.push(`Right now ${who} owes you ${n(s.outstanding)}.`);
  if (a.band === "CAUTION") parts.push("I would collect that first before giving more credit.");
  else if (a.band === "PART") parts.push(`Give part credit, up to ${n(a.suggested_limit ?? 0)}, and take a deposit.`);
  else parts.push(`Credit up to ${n(a.suggested_limit ?? 0)} looks safe.`);
  return parts.join(" ") + " This is based only on your own records.";
}
