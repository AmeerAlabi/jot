// Browser call agent: polite script, guardrails in code, outcome extracted with a schema and written back to the books.
import { z } from "zod";
import { generateJSON } from "./llm";
import { loadAll, outstandingFor, getShop } from "./store";
import { db, must } from "./db";
import type { CallTurnRequest, CallTurnResponse, CallOutcome } from "./contract";
import { formatNaira as n } from "./ledger/money";

const STOP = /\b(stop calling|don'?t call|do not call|no call me|leave me alone|remove my number|comot my number|no dey call me)\b/i;
const HOURS_OK = () => process.env.JOT_CALL_ANYTIME === "1" || (() => { const h = (new Date().getUTCHours() + 1) % 24; return h >= 8 && h < 20; })();

async function facts(customerId: string) {
  const shop = await getShop(); const { sales, customers } = await loadAll();
  const c = customers.find((x) => x.id === customerId); if (!c) throw new Error("Customer not found");
  const open = sales.filter((s) => s.customer_id === c.id && !s.voided && s.total - s.paid > 0);
  const due0 = open.map((s) => s.due_date).filter(Boolean).sort()[0] ?? null;
  const due = due0 ? new Date(due0 + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "long" }) : null;
  return { shop: shop.name, c, owed: outstandingFor(sales, c.id), due };
}

/** Why a call must NOT be placed right now, or null if it may go ahead. */
export async function callBlockReason(customerId: string): Promise<string | null> {
  const { c, owed } = await facts(customerId);
  if (/do not call/i.test(c.notes ?? "")) return `${c.name} asked not to be called. Send a WhatsApp message instead.`;
  if (owed <= 0) return `${c.name} does not owe anything.`;
  if (!HOURS_OK()) return "Calls are only allowed between 8am and 8pm.";
  return null;
}

export async function callTurn(req: CallTurnRequest): Promise<CallTurnResponse> {
  const { shop, c, owed, due } = await facts(req.customer_id);
  if (!HOURS_OK()) return { say: "It is outside calling hours (8am to 8pm). I will try again later.", done: true };
  if (owed <= 0) return { say: `Hello, this is Jot, an automated assistant for ${shop}. Sorry, I have the wrong note: you owe nothing. Have a good day.`, done: true };
  const first = c.name.split(" ")[0];
  if (!req.history.length) return { say: `Hello, may I speak with ${first}? This is Jot, an automated assistant calling on behalf of ${shop}.`, done: false };
  if (req.debtor_said && STOP.test(req.debtor_said)) return { say: "Understood. I will not call again. Thank you, and sorry to disturb you.", done: true };
  const turns = req.history.length;
  if (turns >= 10) return { say: "Thank you for your time. Goodbye.", done: true };
  const sys = `You are Jot, an AUTOMATED assistant phoning ${first} on behalf of ${shop} in Ilorin, Nigeria about an unpaid balance of ${n(owed)}${due ? `, due ${due}` : ""}. You are polite, calm and brief (1 to 2 short sentences). Speak simple English or light Nigerian Pidgin to match the person.
Goals: confirm it is the right person, mention the balance once, and find out when and how much they will pay. If they promise, repeat the date and amount back.
Hard rules: never threaten, shame or pressure; never mention police or consequences; never invent numbers (use only ${n(owed)}); if they dispute, say the shop owner will check and call back; if they ask to stop, agree. If the person says it is a wrong number, apologise and end. When the conversation is complete, set done true.
Return JSON {"say": string, "done": boolean}.`;
  const convo = req.history.map((h) => `${h.who === "agent" ? "Jot" : first}: ${h.text}`).join("\n") + (req.debtor_said ? `\n${first}: ${req.debtor_said}` : "");
  const out = await generateJSON(sys, [{ text: convo }], z.object({ say: z.string().min(1), done: z.boolean().nullish().transform((v) => !!v) }), { temperature: 0.3 });
  return { say: out.data.say, done: out.data.done };
}

const Outcome = z.object({
  outcome: z.enum(["promise", "paid_claim", "dispute", "partial", "no_answer", "call_later", "refused", "wrong_number", "stop_calling", "unclear"]),
  promise_date: z.string().nullish().transform((v) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null)),
  promise_amount: z.number().nullish().transform((v) => (v == null ? null : Math.round(v))),
  summary: z.string(),
});

export async function callFinish(customerId: string, transcript: { who: "agent" | "debtor"; text: string }[], logId?: string, noAnswerNote?: string): Promise<CallOutcome> {
  const { c, owed } = await facts(customerId);
  const today = new Date().toISOString().slice(0, 10);
  const debtorSpoke = transcript.some((t) => t.who === "debtor");
  let o: z.infer<typeof Outcome>;
  if (!debtorSpoke) o = { outcome: "no_answer", promise_date: null, promise_amount: null, summary: noAnswerNote ?? "No answer." };
  else if (transcript.some((t) => t.who === "debtor" && STOP.test(t.text))) o = { outcome: "stop_calling", promise_date: null, promise_amount: null, summary: "Asked not to be called again." };
  else {
    const r = await generateJSON(`Extract the outcome of a debt-reminder phone call. Today is ${today}. Return JSON {"outcome": one of promise|paid_claim|dispute|partial|no_answer|call_later|refused|wrong_number|stop_calling|unclear, "promise_date": YYYY-MM-DD or null, "promise_amount": integer naira or null, "summary": one short sentence}. Use "promise" only if the person gave a pay date or clear promise; "partial" if they offered to pay part; "paid_claim" if they say they already paid; "dispute" if they deny or question the amount. Resolve weekdays ("Friday") to a date after today. Do not invent amounts.`,
      [{ text: transcript.map((t) => `${t.who === "agent" ? "Jot" : "Person"}: ${t.text}`).join("\n") }], Outcome);
    o = r.data;
  }
  const followup = o.outcome === "promise" || o.outcome === "partial" ? o.promise_date : o.outcome === "call_later" || o.outcome === "unclear" ? new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10) : o.outcome === "dispute" || o.outcome === "paid_claim" ? new Date(Date.now() + 86_400_000).toISOString().slice(0, 10) : null;
  const out: CallOutcome = { outcome: o.outcome, promise_date: o.promise_date, promise_amount: o.promise_amount, summary: o.summary, followup_on: o.outcome === "stop_calling" || o.outcome === "wrong_number" ? null : followup };
  if (logId) must(await db.from("call_logs").update({ transcript, outcome: { ...out, status: "completed" } }).eq("id", logId), "call log");
  else must(await db.from("call_logs").insert({ customer_id: c.id, mode: "browser", transcript, outcome: out }), "call log");
  // write back to the books: a dated note on the customer, which the advisor and the Books panel show
  const stamp = new Date().toLocaleDateString("en-NG", { day: "numeric", month: "short" });
  const note = o.outcome === "stop_calling" ? `Do not call (asked on ${stamp}).` : `Call ${stamp}: ${o.summary}${o.promise_date ? ` Promise: ${o.promise_amount ? n(o.promise_amount) + " by " : ""}${o.promise_date}.` : ""}${out.followup_on ? ` Follow up ${out.followup_on}.` : ""}`;
  must(await db.from("customers").update({ notes: [note, c.notes].filter(Boolean).join(" | ").slice(0, 600) }).eq("id", c.id), "note");
  void owed;
  return out;
}
