// SMS reminders through Twilio. The trader taps Send; nothing goes out automatically.
import { db, must } from "./db";

export const smsConfigured = () => !!(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_PHONE_NUMBER);

export async function sendReminderSms(reminderId: string, to: string) {
  if (!smsConfigured()) throw new Error("SMS is not set up yet.");
  if (!/^\+\d{8,15}$/.test(to)) throw new Error("Enter the phone number with country code, like +234…");
  const r = must(await db.from("reminders").select("id,customer_id,message,status").eq("id", reminderId).single(), "reminder") as { id: string; customer_id: string; message: string; status: string };
  const cust = must(await db.from("customers").select("name,notes").eq("id", r.customer_id).single(), "customer") as { name: string; notes: string | null };
  if (/do not call/i.test(cust.notes ?? "")) throw new Error(`${cust.name} asked not to be contacted. Use a different approach.`);
  // GSM-friendly text: the naira sign would force a shorter, costlier Unicode message
  const body = r.message.replace(/₦\s?/g, "NGN ").slice(0, 600);
  const sid = process.env.TWILIO_ACCOUNT_SID!, token = process.env.TWILIO_AUTH_TOKEN!;
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: "POST", headers: { Authorization: "Basic " + Buffer.from(`${sid}:${token}`).toString("base64"), "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ To: to, From: process.env.TWILIO_PHONE_NUMBER!, Body: body }), signal: AbortSignal.timeout(15_000),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) {
    const code = Number(j.code);
    if (code === 21608 || code === 21211 || code === 21612 || code === 21408) throw new Error("Twilio would not text that number. On a trial account it must be a verified number, and Nigeria messaging must be allowed.");
    throw new Error(`Twilio refused the text: ${String(j.message ?? res.status).slice(0, 140)}`);
  }
  must(await db.from("reminders").update({ status: "sent_sms" }).eq("id", r.id), "reminder");
  return { sid: j.sid as string, status: String(j.status ?? "queued") };
}

/** Delivery is reported by the carrier later; ask Twilio for the latest status. */
export async function smsStatus(messageSid: string) {
  const sid = process.env.TWILIO_ACCOUNT_SID!, token = process.env.TWILIO_AUTH_TOKEN!;
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages/${messageSid}.json`, { headers: { Authorization: "Basic " + Buffer.from(`${sid}:${token}`).toString("base64") }, signal: AbortSignal.timeout(10_000) });
  const j = await res.json().catch(() => ({}));
  return { status: String(j.status ?? "unknown"), error: j.error_code ? `Carrier error ${j.error_code}` : null };
}
