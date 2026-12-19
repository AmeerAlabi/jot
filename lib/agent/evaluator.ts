// Evaluator: plain-code rules that can veto or force a question. No AI here.
import { computeSale, type LineInput } from "../ledger/engine";

export type Ctx = {
  items: { name: string; stock_qty: number; last_unit_price: number | null }[];
  customers: { id: string; name: string; aliases: string[] }[];
  recent: { raw_input: string; at: number }[];
  now: number;
};
export type AddSaleAction = {
  tool: "add_sale"; customer_name?: string; customer_id?: string;
  lines: LineInput[]; paid_amount: number; raw_input: string;
  /** false when the trader said "each" or already confirmed; undefined/true = the price may be a line total */
  price_unclear?: boolean;
  // set when the trader has already answered a clarify question
  confirmed?: { price_basis?: "total" | "each"; allow_new_customer?: boolean; allow_negative_stock?: boolean; allow_duplicate?: boolean; allow_price?: boolean };
};
export type Verdict =
  | { ok: true; checks: { rule: number; name: string; pass: true }[] }
  | { ok: false; kind: "ask" | "reject"; rule: number; question: string; options: string[] };

const ask = (rule: number, question: string, options: string[]): Verdict => ({ ok: false, kind: "ask", rule, question, options });
const reject = (rule: number, question: string): Verdict => ({ ok: false, kind: "reject", rule, question, options: [] });
const norm = (s: string) => s.trim().toLowerCase();

function lev(a: string, b: string) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
/** Speech often mishears names ("Sada Taylor" for "Sade Tailor"): allow a small edit distance, but never when it is ambiguous. */
const close = (a: string, b: string) => a.length >= 5 && b.length >= 5 && lev(a, b) <= (a.length >= 9 ? 3 : 2);

export function resolveCustomer(name: string, ctx: Ctx) {
  const n = norm(name);
  const exact = ctx.customers.filter((c) => norm(c.name) === n || c.aliases.some((a) => norm(a) === n));
  if (exact.length) return exact;
  const part = ctx.customers.filter((c) => norm(c.name).includes(n) || n.includes(norm(c.name)) || c.aliases.some((a) => norm(a).includes(n)));
  if (part.length) return part;
  const fuzzy = ctx.customers.filter((c) => close(norm(c.name), n) || c.aliases.some((a) => close(norm(a), n)));
  return fuzzy.length === 1 ? fuzzy : fuzzy.length > 1 ? fuzzy : [];
}

export function precheckSale(a: AddSaleAction, ctx: Ctx): Verdict {
  const checks: { rule: number; name: string; pass: true }[] = [];
  const pass = (rule: number, name: string) => checks.push({ rule, name, pass: true });

  // Rules 1, 2, 3, 4, 9: maths and parsing sanity (computeSale throws on bad numbers)
  let draft;
  try { draft = computeSale(a.lines, a.paid_amount); }
  catch (e) {
    const msg = (e as Error).message;
    if (/more than the total/.test(msg)) return reject(3, "Paid amount is more than the total. Please check the numbers.");
    return ask(9, "I could not read an amount or quantity. Can you say it again?", []);
  }
  pass(1, "line total = qty × price"); pass(2, "sale total = sum of lines"); pass(3, "paid ≤ total"); pass(4, "debt = total − paid");

  // Clarify: ambiguous price basis ("3 bags rice 45k"): unit_price equals the whole amount for qty>1
  for (const l of a.lines) {
    const known = ctx.items.find((i) => norm(i.name) === norm(l.item));
    if (a.price_unclear === false) break;
    if (l.qty > 1 && !a.confirmed?.price_basis && !known?.last_unit_price && a.price_unclear === true)
      return ask(7, `₦${l.unit_price.toLocaleString()} for all ${l.qty} ${l.item}, or each?`, ["For all", "Each"]);
    if (l.qty > 1 && !a.confirmed?.price_basis && known?.last_unit_price && l.unit_price >= known.last_unit_price * 1.5 && l.unit_price / l.qty >= known.last_unit_price * 0.3 && l.unit_price / l.qty <= known.last_unit_price * 3)
      return ask(7, `₦${l.unit_price.toLocaleString()} for all ${l.qty} ${l.item}, or each?`, ["For all", "Each"]);
  }

  // Rule 6: customer resolves to exactly one record
  if (a.customer_name && !a.customer_id) {
    const m = resolveCustomer(a.customer_name, ctx);
    if (m.length > 1) return ask(6, `Which ${a.customer_name}?`, m.map((c) => c.name));
    if (m.length === 0 && !a.confirmed?.allow_new_customer) return ask(6, `I don't know "${a.customer_name}". Add as a new customer?`, ["Add new customer", "Cancel"]);
  }
  if (draft.debt > 0 && !a.customer_name && !a.customer_id) return ask(6, "Who owes the balance?", ctx.customers.slice(0, 4).map((c) => c.name));
  pass(6, "customer resolves to one record");

  // Rule 7: price plausibility 0.3x to 3x of last known price
  for (const l of a.lines) {
    const known = ctx.items.find((i) => norm(i.name) === norm(l.item));
    if (known?.last_unit_price && !a.confirmed?.allow_price) {
      const r = l.unit_price / known.last_unit_price;
      if (r < 0.3 || r > 3) return ask(7, `${l.item} at ₦${l.unit_price.toLocaleString()} each looks unusual (last ₦${known.last_unit_price.toLocaleString()}). Is that right?`, ["Yes, correct", "No, fix it"]);
    }
  }
  pass(7, "price within usual band");

  // Rule 5: stock must not go negative
  for (const l of a.lines) {
    const known = ctx.items.find((i) => norm(i.name) === norm(l.item));
    if (known && known.stock_qty - l.qty < 0 && !a.confirmed?.allow_negative_stock)
      return ask(5, `Only ${known.stock_qty} ${l.item} in stock. Record the sale anyway?`, ["Record anyway", "Cancel"]);
  }
  pass(5, "stock stays ≥ 0");

  // Rule 8: duplicate guard (same sentence within 2 minutes)
  if (!a.confirmed?.allow_duplicate && ctx.recent.some((r) => norm(r.raw_input) === norm(a.raw_input) && ctx.now - r.at < 120_000))
    return ask(8, "You just said the same thing. Is this a new sale?", ["Yes, new sale", "No, ignore"]);
  pass(8, "not a duplicate");

  return { ok: true, checks };
}

/** Rule 10: photo rows must sum to the written page total if one exists. */
export function checkPhotoTotal(rows: { amount: number }[], pageTotal?: number | null) {
  if (pageTotal == null) return { ok: true as const };
  const sum = rows.reduce((a, r) => a + r.amount, 0);
  return sum === pageTotal ? { ok: true as const } : { ok: false as const, sum, pageTotal, diff: pageTotal - sum };
}

export function precheckPayment(a: { customer_name?: string; amount: number; outstanding: number }, ctx: Ctx): Verdict {
  if (!Number.isInteger(a.amount) || a.amount <= 0) return ask(9, "How much did they pay?", []);
  if (a.customer_name) {
    const m = resolveCustomer(a.customer_name, ctx);
    if (m.length > 1) return ask(6, `Which ${a.customer_name}?`, m.map((c) => c.name));
    if (m.length === 0) return ask(6, `I don't know "${a.customer_name}".`, ["Cancel"]);
  }
  if (a.amount > a.outstanding) return ask(3, `That is more than they owe (₦${a.outstanding.toLocaleString()}). Record anyway as extra?`, ["Record ₦" + a.outstanding.toLocaleString(), "Cancel"]);
  return { ok: true, checks: [{ rule: 3, name: "payment ≤ outstanding", pass: true }] };
}
