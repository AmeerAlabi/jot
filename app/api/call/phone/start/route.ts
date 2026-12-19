import { startPhoneCall } from "@/lib/phone";
import { json, fail } from "@/lib/api-util";
export const maxDuration = 60;
export async function POST(req: Request) {
  try { const b = await req.json(); return json(await startPhoneCall(String(b.customer_id), String(b.to ?? "").replace(/\s/g, ""), b.approved === true)); }
  catch (e) { return fail(e, 400); }
}
