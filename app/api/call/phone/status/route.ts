import { finishPhoneCall, validTwilioSignature } from "@/lib/phone";
export const maxDuration = 60;
export async function POST(req: Request) {
  const u = new URL(req.url);
  const form = await req.formData();
  const params: Record<string, string> = {};
  form.forEach((v, k) => { params[k] = String(v); });
  const publicUrl = `${(process.env.PUBLIC_BASE_URL ?? "").replace(/\/$/, "")}${u.pathname}${u.search}`;
  if (!validTwilioSignature(publicUrl, params, req.headers.get("x-twilio-signature"))) return new Response("Forbidden", { status: 403 });
  const log = u.searchParams.get("log");
  if (log) { try { await finishPhoneCall(log, params.CallStatus ?? "completed"); } catch { /* Twilio only needs a 200 */ } }
  return new Response("ok");
}
