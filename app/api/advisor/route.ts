import { getAdvice } from "@/lib/services";
import { json, fail } from "@/lib/api-util";
export async function POST(req: Request) {
  try { const b = await req.json(); if (!b.customer_id) return json({ error: "customer_id required" }, 400); return json(await getAdvice(b.customer_id, b.language === "pcm" ? "pcm" : "en")); } catch (e) { return fail(e); }
}
