// The agent: plan (LLM) -> evaluate (code) -> tool (code) -> trace. ONE write path for text, voice and photo.
import { computeSale, type LineInput } from "../ledger/engine";
import { formatNaira as n } from "../ledger/money";
import { precheckSale, precheckPayment, resolveCustomer, type AddSaleAction, type Ctx } from "./evaluator";
import { PlanSchema, type Action } from "./schemas";
import { plannerSystem } from "./prompts";
import { generateJSON, LlmBusy } from "../llm";
import { getCtx, loadAll, outstandingFor, commitSale, commitPayment, commitStock, createCustomer, logEvent, getRunEvents, lastUndoable, applyUndo, sameItem, type Undo } from "../store";
import { getSummary, getAdvice, createReminder } from "../services";
import type { AgentResponse, Receipt, Source, TraceEvent, TraceKind } from "../contract";

type Confirmed = NonNullable<AddSaleAction["confirmed"]>;
type SaleCmd = { tool: "add_sale"; customer_name: string | null; customer_id?: string; lines: LineInput[]; price_unclear: boolean; paid_amount: number | null; owes_amount: number | null; on_credit: boolean; due_date: string | null; raw_input: string; confirmed: Confirmed };
type PayCmd = { tool: "record_payment"; customer_name: string; amount: number | null };
type Cmd = SaleCmd | PayCmd | Exclude<Action, { tool: "add_sale" | "record_payment" }>;
type Pending = { cmd: Cmd | null; rule: number; options: string[]; rest: Action[]; input: string; question: string };
type Step = { kind: "done"; reply: string; receipt: Receipt; changed: boolean } | { kind: "ask"; question: string; options: string[]; pending: Pending } | { kind: "cancel"; reply: string };

const today = () => new Date().toISOString().slice(0, 10);
const validDate = (d: string | null) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null);

export class Tracer {
  events: TraceEvent[] = []; step = 0;
  constructor(public run_id: string, start = 0) { this.step = start; }
  async log(kind: TraceKind, label: string, payload: Record<string, unknown>, ok: boolean | null, ms = 0) {
    const e = await logEvent({ run_id: this.run_id, step: this.step++, kind, label, payload, ok, latency_ms: ms });
    this.events.push(e); return e;
  }
}

const canonItem = (name: string, ctx: Ctx) => ctx.items.find((i) => sameItem(i.name, name))?.name ?? name.toLowerCase().trim();

function toSaleCmd(a: Extract<Action, { tool: "add_sale" }>, raw: string, ctx: Ctx): SaleCmd | { ask: string; options: string[] } {
  const lines: LineInput[] = [];
  let unclear = false;
  for (const l of a.lines) {
    if (!(l.qty > 0) || !Number.isInteger(l.qty)) return { ask: `How many ${l.item}?`, options: [] };
    let unit = l.price as number;
    if (l.price == null) {
      const known = ctx.items.find((i) => sameItem(i.name, l.item));
      if (!known?.last_unit_price) return { ask: `How much for the ${l.item}?`, options: [] };
      unit = known.last_unit_price; // no price said: use the shop's last price for this item (shown in the receipt)
      lines.push({ item: canonItem(l.item, ctx), qty: l.qty, unit_price: unit });
      continue;
    }
    if (l.price_basis === "total") { if (l.price % l.qty !== 0) return { ask: `₦${l.price.toLocaleString()} for ${l.qty} ${l.item} does not divide evenly. What is the price for one?`, options: [] }; unit = l.price / l.qty; }
    if (l.price_basis === "unclear" && l.qty > 1) unclear = true;
    lines.push({ item: canonItem(l.item, ctx), qty: l.qty, unit_price: unit });
  }
  return { tool: "add_sale", customer_name: a.customer_name, lines, price_unclear: unclear, paid_amount: a.paid_amount ?? null, owes_amount: a.owes_amount ?? null, on_credit: !!a.on_credit, due_date: validDate(a.due_date), raw_input: raw, confirmed: {} };
}

function buildSale(c: SaleCmd, ctx: Ctx): AddSaleAction {
  const total = c.lines.reduce((s, l) => s + l.qty * l.unit_price, 0);
  const paid = c.owes_amount != null ? total - c.owes_amount : c.paid_amount != null ? c.paid_amount : c.on_credit ? 0 : total;
  const cust = c.customer_name ? resolveCustomer(c.customer_name, ctx) : [];
  return { tool: "add_sale", customer_name: c.customer_name ?? undefined, customer_id: c.customer_id ?? (cust.length === 1 ? cust[0].id : undefined), lines: c.lines, paid_amount: paid, raw_input: c.raw_input, price_unclear: c.price_unclear, confirmed: c.confirmed };
}

async function evalEvents(t: Tracer, v: ReturnType<typeof precheckSale>, ms: number) {
  if (v.ok) await t.log("evaluator", `${v.checks.length} checks passed`, { checks: v.checks }, true, ms);
  else await t.log("evaluator", `rule ${v.rule}: ${v.kind === "ask" ? "needs your answer" : "blocked"}`, { rule: v.rule, message: v.question }, false, ms);
}

/** Execute one action through the evaluator and then the store. Also used by photo import. */
export type { Cmd, SaleCmd };
export async function executeAction(cmd: Cmd, t: Tracer, ctx: Ctx, source: Source, rest: Action[], input: string): Promise<Step> {
  const ask = (rule: number, question: string, options: string[]): Step => ({ kind: "ask", question, options, pending: { cmd, rule, options, rest, input, question } });
  const t0 = Date.now();

  if (cmd.tool === "add_sale") {
    const action = buildSale(cmd, ctx);
    const v = precheckSale(action, ctx);
    await evalEvents(t, v, Date.now() - t0);
    if (!v.ok) {
      if (v.kind === "reject") return { kind: "cancel", reply: v.question };
      await t.log("question", v.question, { options: v.options, rule: v.rule }, null);
      return ask(v.rule, v.question, v.options);
    }
    const draft = computeSale(action.lines, action.paid_amount);
    let customerId = action.customer_id ?? null;
    if (!customerId && action.customer_name) customerId = (await createCustomer(action.customer_name)).id;
    const t1 = Date.now();
    const r = await commitSale({ customer_id: customerId, lines: draft.lines, total: draft.total, paid: draft.paid, due_date: cmd.due_date, source, raw_input: cmd.raw_input });
    await t.log("tool", "add_sale", { sale_id: r.sale_id, total: draft.total, paid: draft.paid, debt: draft.debt, lines: draft.lines }, true, Date.now() - t1);
    await t.log("result", "booked", { undo: r.undo, sale_id: r.sale_id }, true);
    const who = action.customer_name ? (ctx.customers.find((c) => c.id === customerId)?.name ?? action.customer_name) : null;
    const what = draft.lines.map((l) => `${l.qty} ${l.item}`).join(", ");
    return {
      kind: "done", changed: true,
      reply: `Jot am down. ${what} for ${n(draft.total)}${draft.debt > 0 && who ? `. ${who} owes ${n(draft.debt)}` : draft.debt > 0 ? `. ${n(draft.debt)} unpaid` : ", fully paid"}.`,
      receipt: { kind: "sale", title: "Jot am down.", lines: draft.lines, total: draft.total, paid: draft.paid, owes: draft.debt, customer: customerId && who ? { id: customerId, name: who } : null, checks: v.checks.map((c) => ({ rule: c.rule, name: c.name })), customer_id: customerId ?? undefined,
        actions: draft.debt > 0 && customerId ? [{ label: "Remind her", kind: "remind" }, { label: "Safe for credit?", kind: "advise" }, { label: "Undo", kind: "undo" }] : [{ label: "Undo", kind: "undo" }] },
    };
  }

  if (cmd.tool === "record_payment") {
    if (cmd.amount == null || cmd.amount <= 0) { await t.log("question", "How much was paid?", {}, null); return ask(9, `How much did ${cmd.customer_name} pay?`, []); }
    const { sales } = await loadAll();
    const m = resolveCustomer(cmd.customer_name, ctx);
    const owed = m.length === 1 ? outstandingFor(sales, m[0].id) : 0;
    if (m.length === 1 && owed === 0) { await t.log("evaluator", "payment blocked: nothing owed", { customer: m[0].name }, false); return { kind: "cancel", reply: `${m[0].name} does not owe anything right now, so I did not record a payment.` }; }
    const v = precheckPayment({ customer_name: cmd.customer_name, amount: cmd.amount, outstanding: owed }, ctx);
    await evalEvents(t, v, Date.now() - t0);
    if (!v.ok) { await t.log("question", v.question, { options: v.options }, null); return ask(v.rule, v.question, v.options); }
    if (owed === 0) return { kind: "cancel", reply: `${m[0].name} does not owe anything right now.` };
    const t1 = Date.now();
    const r = await commitPayment(m[0].id, cmd.amount);
    await t.log("tool", "record_payment", { customer: m[0].name, amount: cmd.amount, allocations: r.allocations }, true, Date.now() - t1);
    await t.log("result", "booked", { undo: r.undo }, true);
    const left = owed - cmd.amount;
    return { kind: "done", changed: true, reply: `Jot am down. ${m[0].name} paid ${n(cmd.amount)}. ${left > 0 ? `She still owes ${n(left)}.` : "Fully settled."}`,
      receipt: { kind: "payment", title: "Payment recorded.", customer: { id: m[0].id, name: m[0].name }, customer_id: m[0].id, paid: cmd.amount, owes: left, rows: [{ label: "Paid now", value: n(cmd.amount), tone: "ok" }, { label: "Still owes", value: left > 0 ? n(left) : "Settled", tone: left > 0 ? "debt" : "ok" }], checks: v.checks.map((c) => ({ rule: c.rule, name: c.name })), actions: [{ label: "Undo", kind: "undo" }] } };
  }

  if (cmd.tool === "adjust_stock") {
    const item = ctx.items.find((i) => sameItem(i.name, cmd.item));
    const delta = cmd.set_to != null ? cmd.set_to - (item?.stock_qty ?? 0) : cmd.delta ?? 0;
    if (!delta && cmd.set_to == null) return ask(9, `How many ${cmd.item}?`, []);
    if ((item?.stock_qty ?? 0) + delta < 0) { await t.log("evaluator", "rule 5: stock would be negative", { item: cmd.item }, false); return { kind: "cancel", reply: "That would make stock negative. Please check the number." }; }
    const t1 = Date.now();
    const r = await commitStock(cmd.item, delta, cmd.reason ?? "adjust");
    await t.log("tool", "adjust_stock", { item: r.item, before: r.before, after: r.after }, true, Date.now() - t1);
    await t.log("result", "booked", { undo: r.undo }, true);
    return { kind: "done", changed: true, reply: `Jot am down. ${r.item}: ${r.before} → ${r.after}.`, receipt: { kind: "stock", title: "Stock updated.", rows: [{ label: r.item, value: `${r.before} → ${r.after}`, tone: r.after <= 3 ? "debt" : "ok" }], actions: [{ label: "Undo", kind: "undo" }] } };
  }

  if (cmd.tool === "query") {
    const { sales, customers, items } = await loadAll();
    let rows: NonNullable<Receipt["rows"]> = [], reply = "";
    if (cmd.kind === "customer_balance" && cmd.customer_name) {
      const m = resolveCustomer(cmd.customer_name, ctx);
      if (m.length > 1) { await t.log("question", `Which ${cmd.customer_name}?`, { options: m.map((c) => c.name) }, null); return ask(6, `Which ${cmd.customer_name}?`, m.map((c) => c.name)); }
      if (!m.length) return { kind: "cancel", reply: `I don't have anyone called ${cmd.customer_name}.` };
      const owed = outstandingFor(sales, m[0].id);
      rows = sales.filter((s) => s.customer_id === m[0].id && !s.voided && s.total - s.paid > 0).map((s) => ({ label: new Date(s.created_at).toLocaleDateString("en-NG", { day: "numeric", month: "short" }), value: n(s.total - s.paid), tone: "debt" as const }));
      reply = owed > 0 ? `${m[0].name} owes you ${n(owed)}.` : `${m[0].name} does not owe you anything.`;
      await t.log("tool", "get_balance", { customer: m[0].name, owed }, true);
      return { kind: "done", changed: false, reply, receipt: { kind: "query", title: m[0].name, customer: { id: m[0].id, name: m[0].name }, customer_id: m[0].id, owes: owed, rows: [{ label: "Owes", value: n(owed), tone: owed ? "debt" : "ok" }, ...rows], actions: owed ? [{ label: "Remind", kind: "remind" }, { label: "Safe for credit?", kind: "advise" }] : [] } };
    }
    if (cmd.kind === "stock") {
      rows = items.map((i) => ({ label: `${i.name} (${i.unit ?? "unit"})`, value: String(i.stock_qty), tone: i.stock_qty <= 3 ? "debt" as const : "muted" as const }));
      reply = `Here is your stock. ${items.filter((i) => i.stock_qty <= 3).map((i) => i.name).join(", ") || "Nothing"} running low.`;
    } else {
      const d = customers.map((c) => ({ c, o: outstandingFor(sales, c.id) })).filter((x) => x.o > 0).sort((a, b) => b.o - a.o);
      rows = d.slice(0, 6).map((x) => ({ label: x.c.name, value: n(x.o), tone: "debt" as const }));
      reply = d.length ? `${d[0].c.name} owes you most: ${n(d[0].o)}. In total ${n(d.reduce((a, x) => a + x.o, 0))} is owed.` : "Nobody owes you anything.";
    }
    await t.log("tool", `query:${cmd.kind}`, { rows: rows.length }, true);
    return { kind: "done", changed: false, reply, receipt: { kind: "query", title: cmd.kind === "stock" ? "Stock" : "Who owes you", rows } };
  }

  if (cmd.tool === "advise_credit" || cmd.tool === "create_reminder") {
    const m = resolveCustomer(cmd.customer_name, ctx);
    if (m.length > 1) { await t.log("question", `Which ${cmd.customer_name}?`, { options: m.map((c) => c.name) }, null); return ask(6, `Which ${cmd.customer_name}?`, m.map((c) => c.name)); }
    if (!m.length) return { kind: "cancel", reply: `I don't have anyone called ${cmd.customer_name}.` };
    if (cmd.tool === "advise_credit") {
      const t1 = Date.now();
      const a = await getAdvice(m[0].id);
      await t.log("tool", "get_customer_history + advisor rules", { band: a.band, stats: a.stats, ai_wording: a.ai_wording }, true, Date.now() - t1);
      const nn = (x: number) => n(x);
      return { kind: "done", changed: false, reply: a.explanation, receipt: { kind: "advice", title: a.headline, customer: { id: m[0].id, name: m[0].name }, customer_id: m[0].id,
        rows: [{ label: "Band", value: a.band, tone: a.band === "OK" ? "ok" : a.band === "CAUTION" ? "debt" : "muted" }, { label: "Credit sales", value: String(a.stats.credit_sales) }, { label: "Paid on time", value: a.stats.on_time_rate == null ? "n/a" : `${Math.round(a.stats.on_time_rate * 100)}%` }, { label: "Avg days late", value: a.stats.avg_days_late == null ? "n/a" : String(a.stats.avg_days_late) }, { label: "Owes now", value: nn(a.stats.outstanding), tone: a.stats.outstanding ? "debt" : "ok" }, { label: "Suggested limit", value: a.suggested_limit == null ? "None until cleared" : nn(a.suggested_limit) }, { label: "", value: a.footer, tone: "muted" }],
        actions: a.stats.outstanding > 0 ? [{ label: "Remind", kind: "remind" }] : [] } };
    }
    try {
      const t1 = Date.now();
      const r = await createReminder(m[0].id, cmd.tone, cmd.language);
      await t.log("tool", "create_reminder", { customer: m[0].name, amount: r.amount, tone: r.tone, language: r.language }, true, Date.now() - t1);
      return { kind: "done", changed: false, reply: `Reminder ready for ${m[0].name} (${n(r.amount)}). Tap Send on WhatsApp.`, receipt: { kind: "reminder", title: `Reminder for ${m[0].name}`, customer: { id: m[0].id, name: m[0].name }, customer_id: m[0].id, rows: [{ label: "Message", value: r.message }, { label: "WhatsApp", value: r.wa_link }] } };
    } catch (e) { return { kind: "cancel", reply: (e as Error).message }; }
  }

  if (cmd.tool === "daily_summary") {
    const s = await getSummary();
    await t.log("tool", "daily_summary", { money_in: s.money_in, money_owed: s.money_owed }, true);
    return { kind: "done", changed: false, reply: s.text, receipt: { kind: "summary", title: "Today", rows: [{ label: "Sold today", value: n(s.sales_total) }, { label: "Collected", value: n(s.money_in), tone: "ok" }, { label: "Owed", value: n(s.money_owed), tone: "debt" }, ...s.low_stock.map((l) => ({ label: `Low: ${l.name}`, value: String(l.stock_qty), tone: "debt" as const }))] } };
  }

  if (cmd.tool === "undo") {
    const u = await lastUndoable();
    if (!u) return { kind: "cancel", reply: "Nothing to undo." };
    await applyUndo(u.undo as Undo);
    await t.log("result", "undone", { undoes: u.event_id }, true);
    return { kind: "done", changed: true, reply: "Done. I don undo the last entry.", receipt: { kind: "undo", title: "Undone." } };
  }

  if (cmd.tool === "ask_user") { await t.log("question", cmd.question, { options: cmd.options }, null); return ask(0, cmd.question, cmd.options); }
  return { kind: "done", changed: false, reply: cmd.tool === "chat" ? cmd.reply : "Okay.", receipt: { kind: "info", title: "Jot" } };
}

function applyAnswer(p: Pending, option: string): { cmd?: Cmd; cancel?: string } {
  const low = option.trim().toLowerCase();
  if (low === "cancel" || low.startsWith("no, ignore")) return { cancel: "Okay, I no book am." };
  if (low.startsWith("no, fix")) return { cancel: "Okay. Tell me the right price." };
  const c = p.cmd ? (structuredClone(p.cmd) as Cmd) : null;
  if (!c) return {};
  if (c.tool === "add_sale") {
    if (p.rule === 6) { if (low.startsWith("add new")) c.confirmed.allow_new_customer = true; else { c.customer_name = option; c.customer_id = undefined; } }
    else if (p.rule === 7 && (low === "for all" || low === "each")) {
      c.price_unclear = false; c.confirmed.price_basis = low === "each" ? "each" : "total";
      if (low === "for all") { for (const l of c.lines) if (l.qty > 1) { if (l.unit_price % l.qty) return { cancel: "That does not divide evenly. Please tell me the price for one." }; l.unit_price = l.unit_price / l.qty; } }
    } else if (p.rule === 7) c.confirmed.allow_price = true;
    else if (p.rule === 5) c.confirmed.allow_negative_stock = true;
    else if (p.rule === 8) c.confirmed.allow_duplicate = true;
    return { cmd: c };
  }
  if (c.tool === "record_payment") {
    if (p.rule === 6) c.customer_name = option;
    else if (p.rule === 3) { const m = option.match(/[\d,]+/); if (m) c.amount = Number(m[0].replace(/,/g, "")); }
    return { cmd: c };
  }
  if ("customer_name" in c && p.rule === 6) (c as { customer_name: string | null }).customer_name = option;
  return { cmd: c };
}

async function toCmd(a: Action, raw: string, ctx: Ctx): Promise<Cmd | { ask: string; options: string[] }> {
  if (a.tool === "add_sale") return toSaleCmd(a, raw, ctx);
  return a as Cmd;
}

async function runActions(actions: Action[], t: Tracer, source: Source, input: string): Promise<{ replies: string[]; receipt?: Receipt; changed: boolean; question?: { text: string; options: string[] } }> {
  const replies: string[] = []; let receipt: Receipt | undefined, changed = false;
  for (let i = 0; i < actions.length; i++) {
    const ctx = await getCtx();
    const rest = actions.slice(i + 1);
    const c = await toCmd(actions[i], input, ctx);
    if ("ask" in c) { await t.log("question", c.ask, { options: c.options }, null); await t.log("question", "pending", { pending: { cmd: null, rule: 9, options: c.options, rest, input, question: c.ask } }, null); return { replies, receipt, changed, question: { text: c.ask, options: c.options } }; }
    const s = await executeAction(c, t, ctx, source, rest, input);
    if (s.kind === "ask") { await t.log("question", "pending", { pending: s.pending }, null); return { replies, receipt, changed, question: { text: s.question, options: s.options } }; }
    replies.push(s.reply);
    if (s.kind === "done") { receipt = s.receipt; changed = changed || s.changed; }
    else break;
  }
  return { replies, receipt, changed };
}

export async function run(req: { input: string; source: Source; answer?: { run_id: string; option: string } }): Promise<AgentResponse> {
  const t0 = Date.now();
  const prior = req.answer ? await getRunEvents(req.answer.run_id) : [];
  const t = new Tracer(req.answer?.run_id ?? crypto.randomUUID(), prior.length);
  const finish = (status: AgentResponse["status"], reply: string, extra: Partial<AgentResponse> = {}): AgentResponse => ({ run_id: t.run_id, status, reply, events: t.events.filter((e) => e.label !== "pending"), changed: false, latency_ms: Date.now() - t0, ...extra });
  try {
    let actions: Action[]; let input = req.input; let prevQuestion = "";

    if (req.answer) {
      const pend = [...prior].reverse().find((e) => e.label === "pending")?.payload.pending as Pending | undefined;
      await t.log("answer", req.answer.option, {}, null);
      if (!pend) return finish("error", "I lost track of that question. Please say it again.");
      const r = applyAnswer(pend, req.answer.option);
      if (r.cancel) { await t.log("result", "cancelled", {}, null); return finish("done", r.cancel, { receipt: { kind: "info", title: "Cancelled." } }); }
      if (pend.cmd && pend.cmd.tool !== "ask_user") actions = [r.cmd as Action, ...pend.rest];
      else { prevQuestion = pend.question; input = `Trader said: "${pend.input}"\nYou asked: "${pend.question}"\nTrader answered: "${req.answer.option}"\nNow output the final action using this answer. Do not ask again.`; actions = []; }
      if (actions.length) {
        // answered commands are already resolved: run them directly
        const ctx = await getCtx(); const first = actions[0] as unknown as Cmd;
        const s = await executeAction(first, t, ctx, req.source, pend.rest, pend.input);
        if (s.kind === "ask") { await t.log("question", "pending", { pending: s.pending }, null); return finish("ask", s.question, { question: { text: s.question, options: s.options } }); }
        if (s.kind === "cancel") return finish("done", s.reply, { receipt: { kind: "info", title: "Jot" } });
        const more = pend.rest.length ? await runActions(pend.rest, t, req.source, pend.input) : null;
        const reply = [s.reply, ...(more?.replies ?? [])].join(" ");
        if (more?.question) return finish("ask", more.question.text, { question: more.question, changed: true });
        return finish("done", reply, { receipt: more?.receipt ?? s.receipt, changed: s.changed || !!more?.changed });
      }
    } else {
      await t.log("input", req.input, { source: req.source }, null);
    }

    // plan
    const ctx = await getCtx();
    const tp = Date.now();
    let plan;
    try { plan = await generateJSON(plannerSystem(ctx, today()), [{ text: input }], PlanSchema, { onBusy: () => {} }); }
    catch (e) {
      const busy = e instanceof LlmBusy;
      await t.log("error", busy ? "model busy" : "could not understand", { error: (e as Error).message.slice(0, 1200) }, false, Date.now() - tp);
      return finish("error", busy ? "I'm busy right now. Please try again in a few seconds." : "I could not understand that. Can you say it another way?");
    }
    await t.log("plan", plan.data.actions.map((a) => a.tool).join(" → "), { actions: plan.data.actions, model: plan.model, retried: plan.retried }, true, Date.now() - tp);
    actions = plan.data.actions;
    // never loop on the same question: if the model asks again after an answer, stop and ask for one full sentence
    const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, "");
    const first = actions[0];
    if (req.answer && first.tool === "ask_user" && (!prevQuestion || norm(first.question) === norm(prevQuestion) || prior.filter((e) => e.kind === "answer").length >= 2)) {
      await t.log("error", "stopped a repeated question", { question: first.question }, false);
      return finish("done", "Sorry, I got mixed up. Please say the whole thing in one sentence, for example: \"Sold 1 bag rice 50k to Segun\".", { receipt: { kind: "info", title: "Let's try again." } });
    }

    const r = await runActions(actions, t, req.source, input);
    if (r.question) return finish("ask", r.question.text, { question: r.question, changed: r.changed });
    return finish("done", r.replies.join(" ") || "Okay.", { receipt: r.receipt, changed: r.changed });
  } catch (e) {
    await t.log("error", "unexpected error", { error: (e as Error).message }, false).catch(() => {});
    return finish("error", "Something went wrong on my side. Nothing was booked. Please try again.");
  }
}
