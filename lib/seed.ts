// Seeded demo shop. ALL names, numbers and amounts are invented.
import { db, must } from "./db";

const DAY = 86_400_000;
const at = (daysAgo: number, hour = 10) => new Date(Date.now() - daysAgo * DAY + (hour - 12) * 3_600_000).toISOString();
const dateOnly = (daysAgo: number) => new Date(Date.now() - daysAgo * DAY).toISOString().slice(0, 10);
const uid = () => crypto.randomUUID();

const ITEMS = [
  { name: "rice", unit: "bag", stock_qty: 12, last_unit_price: 15000 },
  { name: "beans", unit: "bag", stock_qty: 8, last_unit_price: 13000 },
  { name: "garri", unit: "bag", stock_qty: 15, last_unit_price: 9000 },
  { name: "tomato paste", unit: "carton", stock_qty: 6, last_unit_price: 11000 },
  { name: "vegetable oil", unit: "jerrycan", stock_qty: 10, last_unit_price: 19000 },
  { name: "sugar", unit: "bag", stock_qty: 20, last_unit_price: 12500 },
];

const CUSTOMERS = [
  { key: "tailor", name: "Sade Tailor", aliases: ["sade t", "mama tailor"], phone: "+2348000000001", notes: "Reliable. Pays on time." },
  { key: "bello", name: "Sade Bello", aliases: ["sade b"], phone: "+2348000000002", notes: "Always pays late." },
  { key: "tunde", name: "Mama Tunde", aliases: ["mama t"], phone: "+2348000000003", notes: null },
  { key: "ibeji", name: "Baba Ibeji", aliases: ["baba i", "ibeji"], phone: "+2348000000004", notes: "Large outstanding." },
  { key: "bisi", name: "Aunty Bisi", aliases: ["bisi"], phone: "+2348000000005", notes: "Always pays in full." },
  { key: "adewale", name: "Chief Adewale", aliases: ["chief", "adewale"], phone: "+2348000000006", notes: "Says he already paid; disputes the balance." },
  { key: "kemi", name: "Kemi Provisions", aliases: ["kemi"], phone: "+2348000000007", notes: null },
  { key: "okafor", name: "Mrs Okafor", aliases: ["okafor"], phone: "+2348000000008", notes: "New customer, no history yet." },
];

type SaleSpec = { c: string; ago: number; lines: [string, number, number][]; paid: number; due?: number; later?: { ago: number; amt: number }[] };
// ago = days ago, due = days after sale, later = payments made after the sale
const SALES: SaleSpec[] = [
  // Sade Tailor: reliable, pays on time
  { c: "tailor", ago: 21, lines: [["rice", 2, 15000]], paid: 30000 },
  { c: "tailor", ago: 14, lines: [["sugar", 2, 12500]], paid: 10000, due: 7, later: [{ ago: 8, amt: 15000 }] },
  { c: "tailor", ago: 6, lines: [["vegetable oil", 1, 19000]], paid: 0, due: 7, later: [{ ago: 2, amt: 19000 }] },
  // Sade Bello: always late
  { c: "bello", ago: 20, lines: [["beans", 2, 13000]], paid: 0, due: 7, later: [{ ago: 8, amt: 18000 }] },
  { c: "bello", ago: 9, lines: [["garri", 3, 9000]], paid: 0, due: 5, later: [{ ago: 2, amt: 10000 }] },
  // Mama Tunde: partly paid
  { c: "tunde", ago: 12, lines: [["rice", 2, 15000]], paid: 12000, due: 15 },
  // Baba Ibeji: large outstanding, overdue
  { c: "ibeji", ago: 18, lines: [["vegetable oil", 2, 19000]], paid: 0, due: 10, later: [{ ago: 4, amt: 10000 }] },
  { c: "ibeji", ago: 10, lines: [["rice", 3, 15000]], paid: 15000, due: 5 },
  { c: "ibeji", ago: 5, lines: [["sugar", 2, 12500]], paid: 0, due: 7 },
  // Aunty Bisi: always paid in full
  { c: "bisi", ago: 19, lines: [["garri", 2, 9000]], paid: 18000 },
  { c: "bisi", ago: 11, lines: [["beans", 1, 13000], ["sugar", 1, 12500]], paid: 25500 },
  { c: "bisi", ago: 3, lines: [["tomato paste", 1, 11000]], paid: 11000 },
  // Chief Adewale: disputes
  { c: "adewale", ago: 15, lines: [["tomato paste", 2, 11000]], paid: 5000, due: 10 },
  // Kemi: reliable, some credit
  { c: "kemi", ago: 17, lines: [["garri", 4, 9000]], paid: 36000 },
  { c: "kemi", ago: 7, lines: [["rice", 1, 15000], ["beans", 1, 13000]], paid: 0, due: 7, later: [{ ago: 1, amt: 28000 }] },
  // sold today so the daily summary has something
  { c: "", ago: 0, lines: [["garri", 2, 9000]], paid: 18000 },
];

export async function resetDemo() {
  const zero = "00000000-0000-0000-0000-000000000000";
  for (const t of ["sale_lines", "payments", "stock_moves", "reminders", "call_logs", "agent_events", "import_batches", "sales", "items", "customers", "shops"]) {
    must(await db.from(t).delete().neq("id", zero), `clear ${t}`);
  }
  const shop = must(await db.from("shops").insert({ name: "Mama Sade Provisions" }).select().single(), "shop");
  const items = must(await db.from("items").insert(ITEMS.map((i) => ({ ...i, shop_id: shop.id }))).select(), "items");
  const customers = must(await db.from("customers").insert(CUSTOMERS.map(({ key: _k, ...c }) => ({ ...c, shop_id: shop.id }))).select(), "customers");
  const itemId = (n: string) => items.find((i: { name: string }) => i.name === n)!.id as string;
  const custId = (k: string) => { const idx = CUSTOMERS.findIndex((c) => c.key === k); return idx < 0 ? null : (customers.find((c: { name: string }) => c.name === CUSTOMERS[idx].name)!.id as string); };

  const sales: object[] = [], lines: object[] = [], payments: object[] = [];
  for (const s of SALES) {
    const id = uid();
    const total = s.lines.reduce((a, [, q, p]) => a + q * p, 0);
    const later = (s.later ?? []).reduce((a, l) => a + l.amt, 0);
    const cid = s.c ? custId(s.c) : null;
    sales.push({ id, shop_id: shop.id, customer_id: cid, total, paid: s.paid + later, due_date: s.due != null ? dateOnly(s.ago - s.due) : null, source: "text", raw_input: "seed", created_at: at(s.ago) });
    for (const [n, q, p] of s.lines) lines.push({ sale_id: id, item_id: itemId(n), qty: q, unit_price: p, line_total: q * p });
    if (s.paid > 0) payments.push({ customer_id: cid, sale_id: id, amount: s.paid, created_at: at(s.ago) });
    for (const l of s.later ?? []) payments.push({ customer_id: cid, sale_id: id, amount: l.amt, created_at: at(l.ago, 15) });
  }
  must(await db.from("sales").insert(sales), "sales");
  must(await db.from("sale_lines").insert(lines), "sale_lines");
  must(await db.from("payments").insert(payments), "payments");
  return { shop_id: shop.id as string };
}
