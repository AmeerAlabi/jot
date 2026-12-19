// Store: the ONLY place that writes to the database. All writes arrive via commitActions() in the agent.
import { db, must } from "./db";
import { phoneConfigured } from "./phone";
import { smsConfigured } from "./sms";
import { allocatePayment, outstanding as sumOwed, type OpenSale, type Line } from "./ledger/engine";
import type { Ctx } from "./agent/evaluator";
import type { AppState, CustomerRow, ItemRow, SaleRow, TraceEvent, Source } from "./contract";

const DAY = 86_400_000;
export const OLD_BALANCE = "old balance";
export const startOfToday = () => { const now = Date.now(); return new Date(Math.floor((now + 3_600_000) / DAY) * DAY - 3_600_000); }; // Africa/Lagos (UTC+1)
const singular = (s: string) => s.toLowerCase().trim().replace(/(es|s)$/, (m) => (m === "es" ? "e" : ""));
export const sameItem = (a: string, b: string) => a.toLowerCase().trim() === b.toLowerCase().trim() || singular(a) === singular(b);

// Short-lived cache: serverless instances (and a reset from another instance) can replace the shop row at any time.
let shopCache: { id: string; name: string } | null = null;
let shopCachedAt = 0;
export const clearShopCache = () => { shopCache = null; shopCachedAt = 0; };
export async function getShop() {
  if (shopCache && Date.now() - shopCachedAt < 4000) return shopCache;
  const rows = must(await db.from("shops").select("*").limit(1), "shop");
  if (!rows.length) throw new Error("NO_SHOP");
  shopCache = rows[0];
  shopCachedAt = Date.now();
  return shopCache!;
}

type DbItem = { id: string; name: string; unit: string | null; stock_qty: number; last_unit_price: number | null };
type DbCustomer = { id: string; name: string; aliases: string[]; phone: string | null; notes: string | null };
type DbSale = { id: string; customer_id: string | null; total: number; paid: number; due_date: string | null; source: Source | null; raw_input: string | null; voided: boolean; created_at: string };

export async function loadAll() {
  const shop = await getShop();
  const [items, customers, sales, lines] = await Promise.all([
    db.from("items").select("*").eq("shop_id", shop.id).order("name"),
    db.from("customers").select("*").eq("shop_id", shop.id).order("name"),
    db.from("sales").select("*").eq("shop_id", shop.id).order("created_at", { ascending: false }),
    db.from("sale_lines").select("sale_id,item_id,qty,unit_price,line_total"),
  ]);
  return {
    shop,
    items: must(items, "items") as DbItem[],
    customers: must(customers, "customers") as DbCustomer[],
    sales: must(sales, "sales") as DbSale[],
    lines: must(lines, "sale_lines") as { sale_id: string; item_id: string; qty: number; unit_price: number; line_total: number }[],
  };
}

export const openSalesFor = (sales: DbSale[], customerId: string): OpenSale[] =>
  sales.filter((s) => s.customer_id === customerId && !s.voided && s.total - s.paid > 0).map((s) => ({ id: s.id, total: s.total, paid: s.paid, created_at: s.created_at }));

export const outstandingFor = (sales: DbSale[], customerId: string) => sumOwed(openSalesFor(sales, customerId));

export async function getCtx(): Promise<Ctx> {
  const { items, customers, sales } = await loadAll();
  return {
    items: items.map((i) => ({ name: i.name, stock_qty: i.stock_qty, last_unit_price: i.last_unit_price })),
    customers: customers.map((c) => ({ id: c.id, name: c.name, aliases: c.aliases ?? [] })),
    recent: sales.filter((s) => s.raw_input && Date.now() - new Date(s.created_at).getTime() < 130_000 && !s.voided).map((s) => ({ raw_input: s.raw_input!, at: new Date(s.created_at).getTime() })),
    now: Date.now(),
  };
}

const summarize = (lines: { sale_id: string; item_id: string; qty: number }[], saleId: string, items: DbItem[]) =>
  lines.filter((l) => l.sale_id === saleId).map((l) => `${l.qty} ${items.find((i) => i.id === l.item_id)?.name ?? "item"}`).join(", ");

export async function getState(): Promise<AppState> {
  const { shop, items, customers, sales, lines } = await loadAll();
  const live = sales.filter((s) => !s.voided);
  const today = startOfToday().getTime();
  const todays = live.filter((s) => new Date(s.created_at).getTime() >= today);
  const { data: pays } = await db.from("payments").select("amount,created_at,voided").gte("created_at", new Date(today).toISOString());
  const customerRows: CustomerRow[] = customers.map((c) => {
    const mine = live.filter((s) => s.customer_id === c.id);
    return { id: c.id, name: c.name, phone: c.phone, notes: c.notes, outstanding: outstandingFor(sales, c.id), last_activity: mine[0]?.created_at ?? null };
  }).sort((a, b) => b.outstanding - a.outstanding || a.name.localeCompare(b.name));
  const itemRows: ItemRow[] = items.filter((i) => i.name !== OLD_BALANCE).map((i) => ({ id: i.id, name: i.name, unit: i.unit, stock_qty: i.stock_qty, last_unit_price: i.last_unit_price, low: i.stock_qty <= 3 }));
  const recent: SaleRow[] = sales.slice(0, 15).map((s) => ({
    id: s.id, created_at: s.created_at, customer_name: customers.find((c) => c.id === s.customer_id)?.name ?? null,
    total: s.total, paid: s.paid, owes: s.total - s.paid, source: s.source, summary: summarize(lines, s.id, items), voided: s.voided,
  }));
  return {
    shop, customers: customerRows, items: itemRows, recent_sales: recent,
    totals: {
      outstanding: customerRows.reduce((a, c) => a + c.outstanding, 0) + live.filter((s) => !s.customer_id).reduce((a, s) => a + (s.total - s.paid), 0),
      sales_today: todays.reduce((a, s) => a + s.total, 0),
      collected_today: (pays ?? []).filter((p: { voided: boolean }) => !p.voided).reduce((a: number, p: { amount: number }) => a + p.amount, 0),
    },
    flags: { voice: !!process.env.GEMINI_API_KEY, photo: !!process.env.GEMINI_API_KEY, call: process.env.JOT_FLAG_CALL !== "off", yarngpt: !!process.env.YARNGPT_API_KEY, phone: phoneConfigured(), sms: smsConfigured() },
  };
}

// ---------- the write path (called only from the agent's commitActions) ----------

export type Undo =
  | { type: "sale"; sale_id: string; prev_prices?: { item_id: string; price: number | null }[] }
  | { type: "payment"; payment_ids: string[]; allocations: { sale_id: string; amount: number }[] }
  | { type: "stock"; item_id: string; delta: number };

async function ensureItem(shopId: string, name: string, items: DbItem[], price?: number) {
  const found = items.find((i) => sameItem(i.name, name));
  if (found) return found;
  const row = must(await db.from("items").insert({ shop_id: shopId, name: name.toLowerCase().trim(), stock_qty: 0, last_unit_price: price ?? null }).select().single(), "new item") as DbItem;
  items.push(row);
  return row;
}

export async function createCustomer(name: string) {
  const shop = await getShop();
  return must(await db.from("customers").insert({ shop_id: shop.id, name: name.trim() }).select().single(), "customer") as DbCustomer;
}

export async function commitSale(a: { customer_id: string | null; lines: Line[]; total: number; paid: number; due_date: string | null; source: Source; raw_input: string }) {
  const { shop, items } = await loadAll();
  const prev_prices: { item_id: string; price: number | null }[] = [];
  const sale = must(await db.from("sales").insert({ shop_id: shop.id, customer_id: a.customer_id, total: a.total, paid: a.paid, due_date: a.due_date, source: a.source, raw_input: a.raw_input }).select().single(), "sale") as DbSale;
  for (const l of a.lines) {
    const item = await ensureItem(shop.id, l.item, items, l.unit_price);
    prev_prices.push({ item_id: item.id, price: item.last_unit_price });
    must(await db.from("sale_lines").insert({ sale_id: sale.id, item_id: item.id, qty: l.qty, unit_price: l.unit_price, line_total: l.line_total }), "line");
    if (item.name === OLD_BALANCE) continue; // notebook debts do not move stock
    must(await db.from("stock_moves").insert({ item_id: item.id, delta: -l.qty, reason: "sale", ref_id: sale.id }), "stock move");
    must(await db.from("items").update({ stock_qty: item.stock_qty - l.qty, last_unit_price: l.unit_price }).eq("id", item.id), "stock");
    item.stock_qty -= l.qty;
  }
  if (a.paid > 0) must(await db.from("payments").insert({ customer_id: a.customer_id, sale_id: sale.id, amount: a.paid }), "payment");
  return { sale_id: sale.id, undo: { type: "sale", sale_id: sale.id, prev_prices } as Undo };
}

export async function commitPayment(customerId: string, amount: number) {
  const { sales } = await loadAll();
  const { allocations, leftover } = allocatePayment(openSalesFor(sales, customerId), amount);
  if (!allocations.length) throw new Error("Nothing outstanding for this customer");
  const ids: string[] = [];
  for (const al of allocations) {
    const s = sales.find((x) => x.id === al.sale_id)!;
    must(await db.from("sales").update({ paid: s.paid + al.amount }).eq("id", al.sale_id), "apply payment");
    const p = must(await db.from("payments").insert({ customer_id: customerId, sale_id: al.sale_id, amount: al.amount }).select().single(), "payment") as { id: string };
    ids.push(p.id);
  }
  return { allocations, leftover, undo: { type: "payment", payment_ids: ids, allocations } as Undo };
}

export async function commitStock(itemName: string, delta: number, reason: string) {
  const { shop, items } = await loadAll();
  const item = await ensureItem(shop.id, itemName, items);
  must(await db.from("stock_moves").insert({ item_id: item.id, delta, reason }), "stock move");
  must(await db.from("items").update({ stock_qty: item.stock_qty + delta }).eq("id", item.id), "stock");
  return { item: item.name, before: item.stock_qty, after: item.stock_qty + delta, undo: { type: "stock", item_id: item.id, delta } as Undo };
}

export async function applyUndo(u: Undo) {
  if (u.type === "sale") {
    const { items } = await loadAll();
    must(await db.from("sales").update({ voided: true }).eq("id", u.sale_id), "void sale");
    must(await db.from("payments").update({ voided: true }).eq("sale_id", u.sale_id), "void payments");
    const lines = must(await db.from("sale_lines").select("*").eq("sale_id", u.sale_id), "lines") as { item_id: string; qty: number }[];
    for (const l of lines) {
      const it = items.find((i) => i.id === l.item_id)!;
      if (it.name === OLD_BALANCE) continue;
      must(await db.from("items").update({ stock_qty: it.stock_qty + l.qty }).eq("id", l.item_id), "restock");
      must(await db.from("stock_moves").insert({ item_id: l.item_id, delta: l.qty, reason: "undo sale", ref_id: u.sale_id }), "undo move");
    }
    for (const p of u.prev_prices ?? []) must(await db.from("items").update({ last_unit_price: p.price }).eq("id", p.item_id), "restore price");
  } else if (u.type === "payment") {
    for (const id of u.payment_ids) must(await db.from("payments").update({ voided: true }).eq("id", id), "void payment");
    for (const al of u.allocations) {
      const s = must(await db.from("sales").select("paid").eq("id", al.sale_id).single(), "sale") as { paid: number };
      must(await db.from("sales").update({ paid: s.paid - al.amount }).eq("id", al.sale_id), "revert paid");
    }
  } else {
    const it = must(await db.from("items").select("stock_qty").eq("id", u.item_id).single(), "item") as { stock_qty: number };
    must(await db.from("items").update({ stock_qty: it.stock_qty - u.delta }).eq("id", u.item_id), "revert stock");
    must(await db.from("stock_moves").insert({ item_id: u.item_id, delta: -u.delta, reason: "undo" }), "undo move");
  }
}

// ---------- trace ----------

export async function logEvent(e: Omit<TraceEvent, "id" | "created_at">) {
  const row = must(await db.from("agent_events").insert({ run_id: e.run_id, step: e.step, kind: e.kind, payload: { label: e.label, ...e.payload }, ok: e.ok, latency_ms: e.latency_ms }).select().single(), "event") as { id: string; created_at: string };
  return { ...e, id: row.id, created_at: row.created_at } as TraceEvent;
}

type EvRow = { id: string; run_id: string; step: number; kind: TraceEvent["kind"]; payload: Record<string, unknown> & { label?: string }; ok: boolean | null; latency_ms: number; created_at: string };
export const toEvent = (r: EvRow): TraceEvent => { const { label, ...rest } = r.payload ?? {}; return { id: r.id, run_id: r.run_id, step: r.step, kind: r.kind, label: (label as string) ?? r.kind, payload: rest, ok: r.ok, latency_ms: r.latency_ms ?? 0, created_at: r.created_at }; };

export async function getTrace(limit = 60) {
  const rows = must(await db.from("agent_events").select("*").order("created_at", { ascending: false }).limit(limit), "trace") as EvRow[];
  return rows.reverse().map(toEvent);
}
export async function getRunEvents(runId: string) {
  const rows = must(await db.from("agent_events").select("*").eq("run_id", runId).order("created_at"), "run events") as EvRow[];
  return rows.map(toEvent);
}
export async function lastUndoable() {
  const rows = must(await db.from("agent_events").select("*").eq("kind", "result").order("created_at", { ascending: false }).limit(60), "undo") as EvRow[];
  const undone = new Set(rows.filter((r) => r.payload?.undoes).map((r) => r.payload.undoes as string));
  const hit = rows.find((r) => r.payload?.undo && !undone.has(r.id));
  return hit ? { event_id: hit.id, undo: hit.payload.undo as Undo, run_id: hit.run_id } : null;
}
