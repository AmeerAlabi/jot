import { markReminderSent } from "@/lib/services";
import { json, fail } from "@/lib/api-util";
export async function POST(req: Request) { try { const b = await req.json(); await markReminderSent(b.id); return json({ ok: true }); } catch (e) { return fail(e); } }
