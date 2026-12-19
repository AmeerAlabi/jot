import { createReminder } from "@/lib/services";
import { json, fail } from "@/lib/api-util";
export async function POST(req: Request) {
  try { const b = await req.json(); return json(await createReminder(b.customer_id, b.tone === "firm" ? "firm" : "gentle", b.language === "pcm" ? "pcm" : "en")); } catch (e) { return fail(e, 400); }
}
