// Proves our webhook works through the public tunnel using a correctly signed request (like Twilio sends). Prints no secrets.
import { createHmac } from "crypto"; import fs from "fs";
const env = Object.fromEntries(fs.readFileSync(".env.local", "utf8").split(/\r?\n/).filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
const { createClient } = await import("@supabase/supabase-js");
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
const st = await (await fetch(env.PUBLIC_BASE_URL + "/api/state", { headers: { "User-Agent": "check" } })).json();
const cust = st.customers.find((c) => c.outstanding > 0);
const { data: log } = await db.from("call_logs").insert({ customer_id: cust.id, mode: "phone", transcript: [], outcome: { status: "ringing" } }).select().single();
const path = `/api/call/phone/voice?log=${log.id}`, params = { CallSid: "CAcheck", CallStatus: "in-progress" };
const sig = createHmac("sha1", env.TWILIO_AUTH_TOKEN).update(env.PUBLIC_BASE_URL + path + Object.keys(params).sort().map((k) => k + params[k]).join("")).digest("base64");
const t0 = Date.now();
const r = await fetch(env.PUBLIC_BASE_URL + path, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", "X-Twilio-Signature": sig, "User-Agent": "TwilioProxy/1.1" }, body: new URLSearchParams(params) });
const text = await r.text();
console.log("status", r.status, "in", Date.now() - t0, "ms |", text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 160));
await db.from("call_logs").delete().eq("id", log.id);
