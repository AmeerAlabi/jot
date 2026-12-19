import { z } from "zod";
import { executeAction, Tracer, type SaleCmd } from "@/lib/agent/loop";
import { getCtx } from "@/lib/store";
import { db } from "@/lib/db";
import { formatNaira as n } from "@/lib/ledger/money";
import { json, fail } from "@/lib/api-util";
import type { AgentResponse } from "@/lib/contract";
export const maxDuration = 60;
const Body = z.object({ batch_id: z.string(), rows: z.array(z.object({ id: z.string(), customer_name: z.string().min(1), item: z.string().nullable().optional(), amount: z.number().int().positive(), note: z.string().nullable().optional() })).min(1).max(60) });

// Confirmed rows go through the SAME write path as voice and text: executeAction -> evaluator -> store.
export async function POST(req: Request) {
  const t0 = Date.now();
  try {
    const b = Body.safeParse(await req.json());
    if (!b.success) return json({ error: "Please fix the highlighted rows first." }, 400);
    const t = new Tracer(crypto.randomUUID());
    await t.log("input", `Notebook photo: ${b.data.rows.length} rows confirmed`, { source: "photo" }, null);
    let booked = 0, total = 0; const skipped: string[] = []; let changed = false;
    for (const r of b.data.rows) {
      const ctx = await getCtx();
      const cmd: SaleCmd = { tool: "add_sale", customer_name: r.customer_name, lines: [{ item: r.item?.trim() || "old balance", qty: 1, unit_price: r.amount }], price_unclear: false, paid_amount: 0, owes_amount: null, on_credit: true, due_date: null, raw_input: `notebook: ${r.customer_name} ${r.amount}`, confirmed: { allow_new_customer: true, allow_duplicate: true, allow_price: true, allow_negative_stock: true } };
      const s = await executeAction(cmd, t, ctx, "photo", [], "photo");
      if (s.kind === "done") { booked++; total += r.amount; changed = true; } else skipped.push(`${r.customer_name} (${s.kind === "ask" ? s.question : s.reply})`);
    }
    await db.from("import_batches").update({ status: "confirmed" }).eq("id", b.data.batch_id);
    const reply = `Jot am down. ${booked} of ${b.data.rows.length} notebook lines booked (${n(total)} in debts).${skipped.length ? ` Skipped: ${skipped.join("; ")}.` : ""}`;
    const res: AgentResponse = { run_id: t.run_id, status: "done", reply, events: t.events.filter((e) => e.label !== "pending"), changed, latency_ms: Date.now() - t0,
      receipt: { kind: "info", title: "Notebook imported.", rows: [{ label: "Lines booked", value: `${booked} of ${b.data.rows.length}`, tone: "ok" }, { label: "Added to debts", value: n(total), tone: "debt" }, ...skipped.map((x) => ({ label: "Skipped", value: x, tone: "muted" as const }))] } };
    return json(res);
  } catch (e) { return fail(e); }
}
