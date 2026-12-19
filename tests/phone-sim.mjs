import { createHmac } from "crypto";
const BASE = "https://sim.example.test", TOKEN = "simtoken123", LOCAL = "http://localhost:3000";
const sign = (url, params) => createHmac("sha1", TOKEN).update(url + Object.keys(params).sort().map((k) => k + params[k]).join("")).digest("base64");
const hit = async (path, params, sig) => {
  const body = new URLSearchParams(params);
  const r = await fetch(LOCAL + path, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", "X-Twilio-Signature": sig ?? sign(BASE + path, params) }, body });
  return { status: r.status, text: await r.text() };
};
const state = await (await fetch(LOCAL + "/api/state")).json();
const cust = state.customers.find((c) => c.name === "Baba Ibeji");
// create a log row the way startPhoneCall would (no Twilio needed for this simulation)
const { createClient } = await import("@supabase/supabase-js");
const env = Object.fromEntries((await import("fs")).readFileSync("C:/Users/USER/Desktop/jot/.env.local", "utf8").split(/\r?\n/).filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
const { data: log } = await db.from("call_logs").insert({ customer_id: cust.id, mode: "phone", transcript: [], outcome: { status: "ringing" } }).select().single();
const vp = `/api/call/phone/voice?log=${log.id}`;
const bad = await hit(vp, { CallSid: "CAx", CallStatus: "in-progress" }, "not-a-real-signature");
console.log("bad signature ->", bad.status);
const strip = (s) => s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
let r = await hit(vp, { CallSid: "CAx", CallStatus: "in-progress" }); console.log("1 open  ", r.status, strip(r.text));
for (const said of ["Yes, who is this?", "Okay okay, I will pay fifty thousand on Monday"]) {
  r = await hit(vp, { CallSid: "CAx", CallStatus: "in-progress", SpeechResult: said }); console.log("debtor:", said, "\n   jot ->", r.status, strip(r.text), r.text.includes("<Hangup") ? "[HANGUP]" : "");
}
const st = await hit(`/api/call/phone/status?log=${log.id}`, { CallSid: "CAx", CallStatus: "completed" }); console.log("status ->", st.status);
const j = await (await fetch(`${LOCAL}/api/call/phone/log?id=${log.id}`)).json(); console.log("LOG:", j.status, JSON.stringify(j.outcome));
const st2 = await hit(`/api/call/phone/status?log=${log.id}`, { CallSid: "CAx", CallStatus: "completed" }); console.log("status again (idempotent) ->", st2.status);
const after = await (await fetch(LOCAL + "/api/state")).json(); console.log("NOTE:", after.customers.find((c) => c.name === "Baba Ibeji").notes);
