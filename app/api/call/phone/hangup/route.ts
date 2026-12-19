import { hangupPhoneCall } from "@/lib/phone";
import { json, fail } from "@/lib/api-util";
export async function POST(req: Request) { try { const b = await req.json(); await hangupPhoneCall(String(b.id)); return json({ ok: true }); } catch (e) { return fail(e); } }
