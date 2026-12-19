import { z } from "zod";
import { parseAmount } from "../ledger/money";

const money = z.union([z.number(), z.string(), z.null()]).optional().transform((v) => (v == null || v === "" ? null : typeof v === "number" ? Math.round(v) : parseAmount(v)));
const qty = z.union([z.number(), z.string()]).transform((v) => (typeof v === "number" ? v : Number(String(v).replace(/[^\d.]/g, ""))));
const str = z.string().trim().min(1);
const optStr = z.string().nullish().transform((v) => (v && v.trim() ? v.trim() : null));

export const LineSchema = z.object({ item: str, qty, price: money, price_basis: z.enum(["each", "total", "unclear"]).nullish().transform((v) => v ?? "unclear") });

export const ActionSchema = z.discriminatedUnion("tool", [
  z.object({ tool: z.literal("add_sale"), customer_name: optStr, lines: z.array(LineSchema).min(1), paid_amount: money, owes_amount: money, on_credit: z.boolean().nullish(), due_date: optStr }),
  z.object({ tool: z.literal("record_payment"), customer_name: str, amount: money }),
  z.object({ tool: z.literal("adjust_stock"), item: str, delta: z.number().nullish(), set_to: z.number().nullish(), reason: optStr }),
  z.object({ tool: z.literal("query"), kind: z.enum(["customer_balance", "list_debts", "sales_summary", "stock"]), customer_name: optStr, item: optStr }),
  z.object({ tool: z.literal("advise_credit"), customer_name: str }),
  z.object({ tool: z.literal("create_reminder"), customer_name: str, tone: z.enum(["gentle", "firm"]).nullish().transform((v) => v ?? "gentle"), language: z.enum(["en", "pcm"]).nullish().transform((v) => v ?? "en") }),
  z.object({ tool: z.literal("daily_summary") }),
  z.object({ tool: z.literal("undo") }),
  z.object({ tool: z.literal("ask_user"), question: str, options: z.array(z.string()).max(5).nullish().transform((v) => (v ?? []).filter((o) => !/^other\b/i.test(o.trim())).slice(0, 4)) }),
  z.object({ tool: z.literal("chat"), reply: str }),
]);
export const PlanSchema = z.object({ actions: z.array(ActionSchema).min(1).max(6) });
export type Action = z.infer<typeof ActionSchema>;
export type Plan = z.infer<typeof PlanSchema>;
