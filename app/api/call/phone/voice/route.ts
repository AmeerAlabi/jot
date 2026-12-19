import { voiceTurn, validTwilioSignature } from "@/lib/phone";
export const maxDuration = 60;
const xml = (b: string) => new Response(b, { headers: { "Content-Type": "text/xml" } });
export async function POST(req: Request) {
  const u = new URL(req.url);
  const form = await req.formData();
  const params: Record<string, string> = {};
  form.forEach((v, k) => { params[k] = String(v); });
  const publicUrl = `${(process.env.PUBLIC_BASE_URL ?? "").replace(/\/$/, "")}${u.pathname}${u.search}`;
  if (!validTwilioSignature(publicUrl, params, req.headers.get("x-twilio-signature"))) return new Response("Forbidden", { status: 403 });
  const log = u.searchParams.get("log");
  if (!log) return new Response("Missing log", { status: 400 });
  try { return xml(await voiceTurn(log, params.SpeechResult ?? null)); }
  catch { return xml(`<?xml version="1.0" encoding="UTF-8"?><Response><Say>Sorry, something went wrong. Goodbye.</Say><Hangup/></Response>`); }
}
