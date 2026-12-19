// Notebook photo -> rows. The model only READS the page; code reconciles totals and flags uncertainty.
import { z } from "zod";
import { generateJSON } from "./llm";
import { db, must } from "./db";
import { getCtx, getShop } from "./store";
import { resolveCustomer, checkPhotoTotal } from "./agent/evaluator";
import { parseAmount } from "./ledger/money";
import type { PhotoImport, PhotoRow } from "./contract";

const Row = z.object({
  customer_name: z.string().nullish().transform((v) => v?.trim() || ""),
  item: z.string().nullish().transform((v) => v?.trim() || null),
  amount: z.union([z.number(), z.string(), z.null()]).optional().transform((v) => (v == null ? null : typeof v === "number" ? Math.round(v) : parseAmount(v))),
  note: z.string().nullish().transform((v) => v?.trim() || null),
  confidence: z.number().min(0).max(1).nullish().transform((v) => v ?? 0.5),
  crossed_out: z.boolean().nullish().transform((v) => !!v),
});
const Page = z.object({ rows: z.array(Row).max(60), page_total: z.union([z.number(), z.string(), z.null()]).optional().transform((v) => (v == null ? null : typeof v === "number" ? Math.round(v) : parseAmount(v))) });

const SYSTEM = `You read a photo of a handwritten shop notebook page from a market trader in Nigeria (English, Pidgin, Yoruba names). Each line is usually a customer name, optionally an item, and an amount of money in naira (e.g. 12,500 or 12.5k).
Return JSON: {"rows":[{"customer_name":string,"item":string|null,"amount":number|null,"note":string|null,"confidence":0..1,"crossed_out":boolean}],"page_total":number|null}
Rules:
- One row per written line, in order. Copy names as written.
- amount = integer naira. If a number is unreadable or ambiguous (2,500 vs 12,500), set amount null and lower the confidence. NEVER guess a digit.
- confidence: 1 = clearly legible, below 0.7 = unsure.
- crossed_out true for struck-through lines.
- page_total only if a total is WRITTEN on the page; never compute it yourself.
Output only JSON.`;

export async function importPhoto(data: Buffer, mimeType: string): Promise<PhotoImport> {
  const t0 = Date.now();
  const shop = await getShop(); const ctx = await getCtx();
  const out = await generateJSON(SYSTEM, [{ text: "Read this notebook page." }, { inlineData: { mimeType: mimeType || "image/jpeg", data: data.toString("base64") } }], Page);
  const seen = new Set<string>();
  const rows: PhotoRow[] = out.data.rows.filter((r) => !r.crossed_out).map((r, i) => {
    const key = `${r.customer_name.toLowerCase()}|${r.amount}`;
    let flag: PhotoRow["flag"] = "ok";
    if (r.amount == null || r.amount <= 0 || !r.customer_name) flag = "unreadable";
    else if (seen.has(key)) flag = "duplicate";
    else if (r.confidence < 0.7) flag = "low_confidence";
    seen.add(key);
    return { id: `r${i + 1}`, customer_name: r.customer_name, item: r.item, amount: r.amount ?? 0, note: r.note, confidence: r.confidence, flag };
  });
  // customers that do not resolve to exactly one record get a note, so the trader fixes them in review
  for (const r of rows) { const m = r.customer_name ? resolveCustomer(r.customer_name, ctx) : []; if (m.length > 1) r.note = [r.note, `Could be: ${m.map((c) => c.name).join(" / ")}`].filter(Boolean).join(" · "); }
  const sum = rows.filter((r) => r.flag !== "unreadable").reduce((a, r) => a + r.amount, 0);
  const tot = checkPhotoTotal(rows.filter((r) => r.flag !== "unreadable"), out.data.page_total);
  const batch = must(await db.from("import_batches").insert({ shop_id: shop.id, rows, status: "review" }).select().single(), "batch") as { id: string };
  return { batch_id: batch.id, rows, page_total: out.data.page_total, rows_sum: sum, total_matches: out.data.page_total == null ? null : tot.ok, latency_ms: Date.now() - t0 };
}
