import { sendReminderSms, smsStatus } from "@/lib/sms";
import { json, fail } from "@/lib/api-util";
export async function POST(req: Request) {
  try { const b = await req.json(); return json(await sendReminderSms(String(b.id), String(b.to ?? "").replace(/\s/g, ""))); } catch (e) { return fail(e, 400); }
}
export async function GET(req: Request) {
  try { const sid = new URL(req.url).searchParams.get("sid"); if (!sid || !/^SM[0-9a-f]{32}$/i.test(sid)) return json({ error: "bad sid" }, 400); return json(await smsStatus(sid)); } catch (e) { return fail(e); }
}
