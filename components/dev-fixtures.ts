// Dev/demo-backup fixtures, used only when `?mock=1` is in the URL. Invented data.
import type {
  AgentResponse, AppState, Advice, CallOutcome, CallTurnResponse, PhotoImport, Report, ReminderDraft, Summary, TraceEvent,
} from "../lib/contract";

const wait = (ms = 450) => new Promise((r) => setTimeout(r, ms));
const iso = (minAgo: number) => new Date(Date.now() - minAgo * 60000).toISOString();

const state: AppState = {
  shop: { id: "shop1", name: "Mama Sade Provisions" },
  customers: [
    { id: "c1", name: "Sade Bello", phone: "2348012345678", outstanding: 20000, last_activity: iso(12), notes: "Buys rice monthly. Pays on Fridays." },
    { id: "c2", name: "Baba Ibeji", phone: "2348023456789", outstanding: 85000, last_activity: iso(60 * 30), notes: "Two sets of twins, two sets of debts." },
    { id: "c3", name: "Mama Tunde", phone: "2348034567890", outstanding: 10000, last_activity: iso(60 * 5), notes: null },
    { id: "c4", name: "Auntie Ngozi", phone: null, outstanding: 0, last_activity: iso(60 * 80), notes: null },
  ],
  items: [
    { id: "i1", name: "Rice (50kg)", unit: "bag", stock_qty: 2, last_unit_price: 45000, low: true },
    { id: "i2", name: "Beans", unit: "bag", stock_qty: 11, last_unit_price: 38000, low: false },
    { id: "i3", name: "Palm oil", unit: "gallon", stock_qty: 7, last_unit_price: 9500, low: false },
    { id: "i4", name: "Indomie", unit: "carton", stock_qty: 1, last_unit_price: 6500, low: true },
  ],
  recent_sales: [],
  totals: { outstanding: 115000, sales_today: 135000, collected_today: 70000 },
  flags: { voice: true, photo: true, call: true, yarngpt: false, phone: false, sms: false },
};

let events: TraceEvent[] = [];
let seq = 0;
function ev(run_id: string, kind: TraceEvent["kind"], label: string, payload: Record<string, unknown>, ok: boolean | null, ms: number): TraceEvent {
  seq += 1;
  const e: TraceEvent = { id: `e${seq}`, run_id, step: seq, kind, label, payload, ok, latency_ms: ms, created_at: new Date().toISOString() };
  events.push(e);
  return e;
}

function runAgent(body: { input: string; answer?: { run_id: string; option: string } }): AgentResponse {
  const run_id = `run${Date.now()}`;
  const input = body.input;
  const evs: TraceEvent[] = [ev(run_id, "input", input, { source: "text" }, null, 2)];
  if (/sade/i.test(input) && !body.answer && !/bello|okon/i.test(input)) {
    evs.push(ev(run_id, "plan", "parse sale + debt", { intent: "sale", customer_guess: "Sade" }, null, 640));
    evs.push(ev(run_id, "evaluator", "rule 6: customer resolves to one record", { matches: ["Sade Bello", "Sade Okon"] }, false, 3));
    evs.push(ev(run_id, "question", "Which Sade?", { options: ["Sade Bello", "Sade Okon"] }, null, 1));
    return { run_id, status: "ask", reply: "I know two Sades. Which one?", question: { text: "Which Sade?", options: ["Sade Bello", "Sade Okon"] }, events: evs, changed: false, latency_ms: 700 };
  }
  if (/credit|safe/i.test(input)) {
    evs.push(ev(run_id, "plan", "advise credit", { customer: "Sade Bello" }, null, 420));
    evs.push(ev(run_id, "tool", "credit_stats", { customer: "Sade Bello", on_time_rate: 0.8 }, true, 18));
    evs.push(ev(run_id, "evaluator", "rule 2: numbers come from the ledger", {}, true, 2));
    return {
      run_id, status: "done", reply: "Sade pays on time 4 times in 5. Part credit with a deposit is safe.", events: evs, changed: false, latency_ms: 460,
      receipt: { kind: "advice", title: "Credit check", customer: { id: "c1", name: "Sade Bello" }, customer_id: "c1", rows: [{ label: "Pays on time", value: "80%", tone: "ok" }, { label: "Owes now", value: "₦20,000", tone: "debt" }], checks: [{ rule: 2, name: "numbers come from the ledger" }], actions: [{ label: "Remind her", kind: "remind" }] },
    };
  }
  if (/owe|who/i.test(input)) {
    evs.push(ev(run_id, "plan", "query balances", {}, null, 380));
    evs.push(ev(run_id, "tool", "customer_balances", { rows: 4 }, true, 12));
    return { run_id, status: "done", reply: "Baba Ibeji owes you the most: ₦85,000.", events: evs, changed: false, latency_ms: 400, receipt: { kind: "query", title: "Who owes you", rows: [{ label: "Baba Ibeji", value: "₦85,000", tone: "debt" }, { label: "Sade Bello", value: "₦20,000", tone: "debt" }, { label: "Mama Tunde", value: "₦10,000", tone: "debt" }], checks: [{ rule: 1, name: "balances computed by code" }] } };
  }
  evs.push(ev(run_id, "plan", "parse sale", { lines: 1, paid: 25000 }, null, 710));
  evs.push(ev(run_id, "tool", "add_sale", { total: 45000, paid: 25000, owes: 20000 }, true, 31));
  evs.push(ev(run_id, "evaluator", "rule 1: total = sum of lines", {}, true, 1));
  evs.push(ev(run_id, "evaluator", "rule 4: paid ≤ total", {}, true, 1));
  evs.push(ev(run_id, "evaluator", "rule 6: customer resolves to one record", {}, true, 2));
  evs.push(ev(run_id, "result", "booked", { sale_id: "s1" }, true, 4));
  return {
    run_id, status: "done", reply: "Jot am down. Sade now owes ₦20,000.", events: evs, changed: true, latency_ms: 780,
    receipt: {
      kind: "sale", title: "Jot am down.", lines: [{ item: "Rice (50kg)", qty: 3, unit_price: 15000, line_total: 45000 }], total: 45000, paid: 25000, owes: 20000,
      customer: { id: "c1", name: "Sade Bello" }, customer_id: "c1",
      checks: [{ rule: 1, name: "total = sum of lines" }, { rule: 4, name: "paid ≤ total" }, { rule: 6, name: "customer resolves to one record" }],
      actions: [{ label: "Remind her", kind: "remind" }, { label: "Is she safe for credit?", kind: "advise" }, { label: "Undo", kind: "undo" }, { label: "Call", kind: "call" }],
    },
  };
}

let turn = 0;

export async function mockRequest(path: string, body?: unknown): Promise<unknown> {
  await wait();
  const b = (body ?? {}) as Record<string, unknown>;
  if (path.startsWith("/api/state")) return state;
  if (path.startsWith("/api/agent/run")) return runAgent(b as { input: string; answer?: { run_id: string; option: string } });
  if (path.startsWith("/api/trace")) return { events };
  if (path.startsWith("/api/undo")) return { ok: true, message: "Undone. Last sale removed." };
  if (path.startsWith("/api/reset")) { events = []; return { ok: true }; }
  if (path.startsWith("/api/summary")) {
    const s: Summary = { date: new Date().toISOString(), money_in: 70000, sales_total: 135000, money_owed: 115000, top_debtors: [{ name: "Baba Ibeji", owes: 85000 }, { name: "Sade Bello", owes: 20000 }], low_stock: [{ name: "Rice (50kg)", stock_qty: 2 }, { name: "Indomie", stock_qty: 1 }], text: "Today you sold ₦135,000 and collected ₦70,000. Baba Ibeji still owes ₦85,000. Rice is running low." };
    return s;
  }
  if (path.startsWith("/api/report")) {
    const r: Report = { shop: "Mama Sade Provisions", period: { from: iso(60 * 24 * 30), to: iso(0), days: 30 }, total_sales: 1840000, collected: 1425000, outstanding: 415000, sales_count: 96, top_customers: [{ name: "Baba Ibeji", bought: 520000 }, { name: "Sade Bello", bought: 310000 }, { name: "Mama Tunde", bought: 190000 }], debts: [{ name: "Baba Ibeji", owes: 85000, oldest_days: 21 }, { name: "Sade Bello", owes: 20000, oldest_days: 3 }], generated_at: new Date().toISOString(), footer: "Self-reported records generated by Jot. Not audited." };
    return r;
  }
  if (path.startsWith("/api/advisor")) {
    const a: Advice = { customer: { id: "c1", name: "Sade Bello" }, band: "PART", headline: "Part credit, with a deposit", stats: { credit_sales: 5, on_time_rate: 0.8, avg_days_late: 2, outstanding: 20000, largest_credit: 45000, last_payment_date: iso(60 * 24 * 4) }, suggested_limit: 30000, explanation: "Sade has paid 4 of 5 credit sales on time and is 2 days late on average. She owes ₦20,000 now, so keep new credit under ₦30,000.", footer: "Based only on your own records." };
    return a;
  }
  if (path.startsWith("/api/reminder/sent")) return { ok: true };
  if (path.startsWith("/api/reminder")) {
    const pcm = b.language === "pcm";
    const msg = pcm ? "Hello Sade, na Mama Sade Provisions. Abeg, the ₦20,000 you owe don dey. Make you try pay this week. Thank you!" : "Hello Sade, this is Mama Sade Provisions. A gentle reminder about the ₦20,000 balance. Could you settle it this week? Thank you!";
    const d: ReminderDraft = { id: "r1", customer_id: String(b.customer_id), customer_name: "Sade Bello", amount: 20000, tone: (b.tone as "gentle" | "firm") ?? "gentle", language: pcm ? "pcm" : "en", message: msg, wa_link: `https://wa.me/2348012345678?text=${encodeURIComponent(msg)}`, status: "draft" };
    return d;
  }
  if (path.startsWith("/api/voice")) return { text: "Sold 3 bags rice 45k, Sade owes 20k" };
  if (path.startsWith("/api/photo/import")) {
    const p: PhotoImport = {
      batch_id: "b1", page_total: 76000, rows_sum: 66000, total_matches: false, latency_ms: 2100,
      rows: [
        { id: "p1", customer_name: "Baba Ibeji", item: "Beans", amount: 38000, note: null, confidence: 0.94, flag: "ok" },
        { id: "p2", customer_name: "Mama Tunde", item: "Palm oil", amount: 19000, note: null, confidence: 0.62, flag: "low_confidence" },
        { id: "p3", customer_name: "Auntie Ngozi", item: "Indomie", amount: 0, note: "smudged", confidence: 0.2, flag: "unreadable" },
        { id: "p4", customer_name: "Sade Bello", item: "Rice", amount: 9000, note: null, confidence: 0.88, flag: "duplicate" },
      ],
    };
    return p;
  }
  if (path.startsWith("/api/photo/confirm")) {
    const run_id = `run${Date.now()}`;
    const r: AgentResponse = { run_id, status: "done", reply: "Jot am down. 4 notebook lines booked.", events: [ev(run_id, "tool", "import_rows", { rows: 4 }, true, 40)], changed: true, latency_ms: 90, receipt: { kind: "info", title: "Notebook imported", rows: [{ label: "Rows booked", value: "4" }], checks: [{ rule: 8, name: "page total reviewed" }] } };
    return r;
  }
  if (path.startsWith("/api/call/turn")) {
    turn += 1;
    const lines = ["Hello, this is an automated assistant calling for Mama Sade Provisions about your ₦20,000 balance. Is this a good time?", "Thank you. Can you say when you can pay?", "Got it, I will note Friday. Thank you, goodbye."];
    const r: CallTurnResponse = { say: lines[Math.min(turn - 1, 2)], done: turn >= 3 };
    if (r.done) turn = 0;
    return r;
  }
  if (path.startsWith("/api/call/finish")) {
    const o: CallOutcome = { outcome: "promise", promise_date: new Date(Date.now() + 3 * 86400000).toISOString(), promise_amount: 20000, summary: "Sade promised to pay ₦20,000 on Friday.", followup_on: new Date(Date.now() + 4 * 86400000).toISOString() };
    return o;
  }
  throw new Error("mock: unknown " + path);
}
