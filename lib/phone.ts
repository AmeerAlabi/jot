// Real phone calls via Twilio. Guardrails live in code: approval, calling hours, do-not-call, signature check.
import { createHmac, timingSafeEqual } from "crypto";
import { db, must } from "./db";
import { callTurn, callFinish, callBlockReason } from "./call";
import type { CallOutcome } from "./contract";

type Line = { who: "agent" | "debtor"; text: string };
const env = () => ({
  sid: process.env.TWILIO_ACCOUNT_SID ?? "", token: process.env.TWILIO_AUTH_TOKEN ?? "", from: process.env.TWILIO_PHONE_NUMBER ?? "",
  base: (process.env.PUBLIC_BASE_URL ?? "").replace(/\/$/, ""),
  voice: process.env.TWILIO_VOICE || "Polly.Amy", lang: process.env.TWILIO_SPEECH_LANG || "en-NG",
});
export const phoneConfigured = () => { const e = env(); return !!(e.sid && e.token && e.from && /^https:\/\//.test(e.base)); };

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Twilio signature: base64(HMAC-SHA1(token, url + sorted key+value pairs)). */
export function validTwilioSignature(url: string, params: Record<string, string>, signature: string | null) {
  if (process.env.TWILIO_VALIDATE === "0") return true;
  const { token } = env();
  if (!token || !signature) return false;
  const data = url + Object.keys(params).sort().map((k) => k + params[k]).join("");
  const mine = createHmac("sha1", token).update(data).digest("base64");
  const a = Buffer.from(mine), b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}

type LogRow = { id: string; customer_id: string; transcript: Line[]; outcome: Record<string, unknown> | null };
const getLog = async (id: string) => must(await db.from("call_logs").select("*").eq("id", id).single(), "call log") as LogRow;
const saveTranscript = async (id: string, transcript: Line[], extra: Record<string, unknown> = {}) => {
  const row = await getLog(id);
  must(await db.from("call_logs").update({ transcript, outcome: { ...(row.outcome ?? {}), ...extra } }).eq("id", id), "call log");
};

export async function startPhoneCall(customerId: string, to: string, approved: boolean) {
  if (!approved) throw new Error("The trader must approve each call.");
  if (!phoneConfigured()) throw new Error("Phone calls are not set up yet.");
  if (!/^\+\d{8,15}$/.test(to)) throw new Error("Enter the phone number with country code, like +234…");
  const block = await callBlockReason(customerId);
  if (block) throw new Error(block);
  const e = env();
  const log = must(await db.from("call_logs").insert({ customer_id: customerId, mode: "phone", transcript: [], outcome: { status: "queued", to_last4: to.slice(-4) } }).select().single(), "call log") as { id: string };
  const form = new URLSearchParams({ To: to, From: e.from, Url: `${e.base}/api/call/phone/voice?log=${log.id}`, Method: "POST", StatusCallback: `${e.base}/api/call/phone/status?log=${log.id}`, StatusCallbackMethod: "POST", StatusCallbackEvent: "completed", Timeout: "30" });
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${e.sid}/Calls.json`, { method: "POST", headers: { Authorization: "Basic " + Buffer.from(`${e.sid}:${e.token}`).toString("base64"), "Content-Type": "application/x-www-form-urlencoded" }, body: form, signal: AbortSignal.timeout(15_000) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) {
    must(await db.from("call_logs").update({ outcome: { status: "failed", error: String(j.message ?? res.status).slice(0, 200) } }).eq("id", log.id), "call log");
    throw new Error(j.code === 21215 || j.code === 21214 || j.code === 21219 ? "Twilio would not call that number. On a trial account it must be a verified number, and Nigeria calling must be enabled." : `Twilio refused the call: ${String(j.message ?? res.status).slice(0, 140)}`);
  }
  await saveTranscript(log.id, [], { status: "ringing", call_sid: j.sid });
  return { log_id: log.id, call_sid: j.sid as string };
}

/** TwiML for the next step of the conversation. */
export async function voiceTurn(logId: string, speech: string | null) {
  const e = env();
  const row = await getLog(logId);
  const transcript = [...(row.transcript ?? [])];
  const prevSilence = Number((row.outcome as { silence?: number } | null)?.silence ?? 0);
  const action = `${e.base}/api/call/phone/voice?log=${logId}`;
  let say: string, done = false, silence = prevSilence;

  if (transcript.length === 0) {
    const t = await callTurn({ customer_id: row.customer_id, history: [] });
    say = t.say; done = t.done;
  } else if (speech && speech.trim()) {
    silence = 0;
    const t = await callTurn({ customer_id: row.customer_id, history: transcript, debtor_said: speech.trim() });
    transcript.push({ who: "debtor", text: speech.trim() });
    say = t.say; done = t.done;
  } else {
    silence++;
    if (silence >= 2) { say = "I am sorry, I cannot hear you. I will try again later. Goodbye."; done = true; }
    else say = "Hello? Are you there?";
  }
  transcript.push({ who: "agent", text: say });
  await saveTranscript(logId, transcript, { status: done ? "ending" : "in_progress", silence });

  const spoken = say.replace(/₦\s?([\d,]+)/g, "$1 naira"); // text-to-speech reads the naira sign badly
  const sayTag = `<Say voice="${esc(e.voice)}">${esc(spoken)}</Say>`;
  if (done) return `<?xml version="1.0" encoding="UTF-8"?><Response>${sayTag}<Hangup/></Response>`;
  return `<?xml version="1.0" encoding="UTF-8"?><Response><Gather input="speech" language="${esc(e.lang)}" speechTimeout="auto" timeout="6" action="${esc(action)}" method="POST">${sayTag}</Gather><Redirect method="POST">${esc(action)}</Redirect></Response>`;
}

/** Called by Twilio when the call ends (any reason). Writes the outcome back into the books once. */
export async function finishPhoneCall(logId: string, callStatus: string): Promise<CallOutcome | null> {
  const row = await getLog(logId);
  if ((row.outcome as { outcome?: string } | null)?.outcome) return null; // already finalised
  const transcript = row.transcript ?? [];
  if (!transcript.some((t) => t.who === "debtor") && callStatus !== "completed") {
    return callFinish(row.customer_id, [], logId, `Call not answered (${callStatus}).`);
  }
  return callFinish(row.customer_id, transcript, logId);
}

export async function getPhoneLog(logId: string) {
  const row = await getLog(logId);
  const o = (row.outcome ?? {}) as Record<string, unknown>;
  return { status: (o.outcome ? "completed" : (o.status as string)) ?? "queued", transcript: row.transcript ?? [], outcome: o.outcome ? (o as unknown as CallOutcome) : null, error: (o.error as string) ?? null };
}

/** The trader can always stop a call. */
export async function hangupPhoneCall(logId: string) {
  const row = await getLog(logId);
  const sid = (row.outcome as { call_sid?: string } | null)?.call_sid;
  const e = env();
  if (!sid || !e.sid) return;
  await fetch(`https://api.twilio.com/2010-04-01/Accounts/${e.sid}/Calls/${sid}.json`, { method: "POST", headers: { Authorization: "Basic " + Buffer.from(`${e.sid}:${e.token}`).toString("base64"), "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ Status: "completed" }), signal: AbortSignal.timeout(10_000) });
}
