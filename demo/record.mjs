// Records the jot demo video: a real browser drives the real app; cursor, captions and story cards are drawn on top.
// Run: node demo/record.mjs   (needs the app on http://localhost:3000)
import { chromium } from "playwright-core";
import ffmpeg from "ffmpeg-static";
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, "out");
const BASE = process.env.BASE ?? "http://localhost:3000";
const W = 1280, H = 720;
mkdirSync(OUT, { recursive: true });
for (const f of readdirSync(OUT)) { try { rmSync(path.join(OUT, f), { recursive: true, force: true }); } catch {} }

await fetch(BASE + "/api/reset", { method: "POST" }).catch(() => {});

const browser = await chromium.launch({
  channel: "msedge",
  headless: true,
  args: [
    "--use-fake-ui-for-media-stream",
    "--use-fake-device-for-media-stream",
    `--use-file-for-fake-audio-capture=${path.join(here, "..", "tests", "fixtures", "voice-sale.wav")}`,
    "--autoplay-policy=no-user-gesture-required",
    "--force-device-scale-factor=1.5",
    "--window-size=1310,815", // gives a 1280x720 CSS viewport that is captured as true 1920x1080
  ],
});
const ctx = await browser.newContext({
  viewport: null,
  permissions: ["microphone"],
  acceptDownloads: true,
});
const page = await ctx.newPage();
const T0 = Date.now();
// Direct screencast: true 1920x1080 JPEG frames, timestamped, instead of Playwright's low-bitrate video.
mkdirSync(path.join(OUT, "frames"), { recursive: true });
const cdp = await ctx.newCDPSession(page);
const frameTs = []; const writes = [];
cdp.on("Page.screencastFrame", (f) => { const i = frameTs.length; frameTs.push(f.metadata.timestamp); writes.push(writeFile(path.join(OUT, "frames", i + ".jpg"), Buffer.from(f.data, "base64"))); cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {}); });
await cdp.send("Page.startScreencast", { format: "jpeg", quality: 85, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
await page.addInitScript(() => {
  HTMLMediaElement.prototype.play = function () { setTimeout(() => this.onended && this.onended(new Event('ended')), 2600); return Promise.resolve(); };
  if (window.SpeechSynthesis) {
    SpeechSynthesis.prototype.speak = function (u) { setTimeout(() => u.onstart && u.onstart(new Event("start")), 10); setTimeout(() => u.onend && u.onend(new Event("end")), Math.min(3500, 600 + (u.text || "").length * 40)); };
    SpeechSynthesis.prototype.cancel = function () {};
  }
});

// ---------- overlay: cursor, ripple, caption, story cards ----------
await page.addInitScript(() => {
  const css = `
  #jd-cur{position:fixed;z-index:2147483646;left:0;top:0;width:28px;height:28px;pointer-events:none;transform:translate(-100px,-100px);transition:transform .02s linear;filter:drop-shadow(0 3px 4px rgba(0,0,0,.35))}
  .jd-rip{position:fixed;z-index:2147483645;width:14px;height:14px;margin:-7px 0 0 -7px;border-radius:50%;border:3px solid #F2A81D;pointer-events:none;animation:jdr .55s ease-out forwards}
  @keyframes jdr{to{transform:scale(4.2);opacity:0}}
  nextjs-portal{display:none!important}html,body{overflow:hidden!important}body>*:not(#jd-cur):not(#jd-cap):not(#jd-card):not(.jd-rip):not(script):not(style){transform:var(--jt,none);transform-origin:0 0;transition:transform 1s cubic-bezier(.45,0,.2,1)}#jd-cap{pointer-events:none;position:fixed;z-index:2147483644;left:50%;top:64px;transform:translate(-50%,-16px);opacity:0;max-width:78%;padding:14px 26px;border-radius:999px;background:rgba(18,55,42,.94);color:#FAF4E6;font:600 25px/1.25 'DM Sans',system-ui,sans-serif;text-align:center;transition:all .35s ease;box-shadow:0 10px 30px rgba(0,0,0,.28);border:2px solid #F2A81D}
  #jd-cap.on{opacity:1;transform:translate(-50%,0)}
  #jd-card{position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;padding:60px 120px;background:#12372A;color:#FAF4E6;text-align:center;opacity:0;pointer-events:none;transition:opacity .45s ease;font-family:'Bricolage Grotesque','DM Sans',system-ui,sans-serif}
  #jd-card.on{opacity:1}
  #jd-card .k{font:600 20px 'JetBrains Mono',monospace;letter-spacing:.14em;text-transform:uppercase;color:#F2A81D}
  #jd-card .h{font-weight:800;font-size:62px;line-height:1.08;max-width:1020px}
  #jd-card .h em{font-style:normal;color:#F2A81D}
  #jd-card .s{font:500 28px/1.35 'DM Sans',system-ui,sans-serif;color:#FAF4E6cc;max-width:900px}
  #jd-card .big{font-weight:800;font-size:150px;line-height:1;color:#F2A81D}
  #jd-card .row{display:flex;gap:26px;margin-top:10px}
  #jd-card .chip{padding:14px 26px;border-radius:18px;background:#FAF4E61a;border:2px solid #FAF4E640;font:700 26px 'DM Sans',sans-serif}
  #jd-card .rise>*{animation:jdu .6s ease both}
  #jd-card .rise>*:nth-child(2){animation-delay:.15s}#jd-card .rise>*:nth-child(3){animation-delay:.3s}#jd-card .rise>*:nth-child(4){animation-delay:.45s}
  @keyframes jdu{from{opacity:0;transform:translateY(22px)}to{opacity:1;transform:none}}
  `;
  const boot = () => {
    if (document.getElementById("jd-cur")) return;
    const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
    const cur = document.createElement("div"); cur.id = "jd-cur";
    cur.innerHTML = `<svg width="28" height="28" viewBox="0 0 24 24"><path d="M5 3l14 8-6.2 1.6L9.6 19z" fill="#fff" stroke="#12372A" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
    document.body.appendChild(cur);
    const cap = document.createElement("div"); cap.id = "jd-cap"; document.body.appendChild(cap);
    const card = document.createElement("div"); card.id = "jd-card"; document.body.appendChild(card);
    addEventListener("mousemove", (e) => { cur.style.transform = `translate(${e.clientX - 5}px,${e.clientY - 3}px)`; }, true);
    addEventListener("mousedown", (e) => { const r = document.createElement("div"); r.className = "jd-rip"; r.style.left = e.clientX + "px"; r.style.top = e.clientY + "px"; document.body.appendChild(r); setTimeout(() => r.remove(), 600); }, true);
  };
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", boot); else boot();
  window.__focus = (x, y, z) => { const W = innerWidth, H = innerHeight; const tx = Math.min(0, Math.max(W - z * W, W / 2 - z * x)); const ty = Math.min(0, Math.max(H - z * H, H / 2 - z * y)); document.documentElement.style.setProperty('--jt', `translate(${tx}px,${ty}px) scale(${z})`); };
  window.__cap = (t) => { const c = document.getElementById("jd-cap"); if (!c) return; if (!t) { c.classList.remove("on"); return; } c.textContent = t; c.classList.add("on"); };
  window.__card = (html) => { const c = document.getElementById("jd-card"); if (!c) return; if (html == null) { c.classList.remove("on"); return; } c.innerHTML = `<div class="rise" style="display:contents">${html}</div>`; c.classList.add("on"); };
});

const wait = (ms) => page.waitForTimeout(ms);
const clicks = [];
let cardStart = null;
const focus = async (x, y, z, ms = 700) => { await page.evaluate(([a, b, c]) => window.__focus?.(a, b, c), [x, y, z]); await wait(ms); };
const caps = [];
const cap = async (t, ms = 0) => {
  await page.evaluate((x) => window.__cap?.(x), t);
  if (!t) return;
  const read = t.split(/\s+/).length / 3.4 + 0.8; // seconds a viewer needs to read it
  caps.push([tnow(), tnow() + read]);
  if (ms) await wait(Math.max(Math.round(ms * 0.82), Math.round(read * 1000)));
};
const card = async (html, ms) => { if (cardStart === null) cardStart = tnow(); await page.evaluate((x) => window.__card?.(x), html); await wait(ms); await page.evaluate(() => window.__card?.(null)); await wait(500); };

async function glide(x, y, steps = 16) { await page.mouse.move(x, y, { steps }); }
async function point(loc) {
  const b = await loc.boundingBox();
  if (!b) throw new Error("no box");
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  await glide(x, y);
  return [x, y];
}
async function click(loc, pause = 450) { await loc.scrollIntoViewIfNeeded(); await point(loc); await wait(180); clicks.push(tnow()); await loc.click({ delay: 60, timeout: 8000 }); await wait(pause); }
async function say(text, delay = 24) {
  const ta = page.getByLabel("Message jot");
  await click(ta, 200);
  { const a = tnow(); await page.keyboard.type(text, { delay }); fast.push([a + 0.25, tnow(), 3]); }
  await wait(450);
  const reply = page.waitForResponse((r) => r.url().includes("/api/agent/run"), { timeout: 90000 });
  await page.keyboard.press("Enter");
  try { await fastly(reply); } catch (e) { await page.screenshot({ path: path.join(OUT, 'fail.png') }); throw e; }
  await wait(1600);
}

const tnow = () => (Date.now() - T0) / 1000;
const fast = [];
async function fastly(p, grace = 0.5) { const a = tnow() + grace; const r = await p; const b = tnow() - 0.25; if (b - a > 1.2) fast.push([a, b, 24]); return r; }
const inputReady = () => page.waitForFunction(() => { const i = document.querySelector('input[aria-label="Debtor\'s reply"]'); return i && !i.disabled; }, null, { timeout: 90000 });

try {
// ---------- Act 1: the story ----------
const f0 = tnow();
await page.goto(BASE + "/", { waitUntil: "networkidle" });
await page.waitForSelector('textarea[aria-label="Message jot"]');
fast.push([0, tnow(), 24]);
await card(`<div class="k">A market day in Mile 12, Lagos</div><div class="h">Meet <em>Mama Sade</em>.</div><div class="s">Fourteen years selling provisions. Everything she knows is in her head and one tired notebook.</div>`, 3300);
await card(`<div class="k">Every evening</div><div class="h">"Who owes me? <em>I don't know.</em>"</div><div class="s">Credit sales scribbled on loose pages. Debts forgotten, or chased with calls she keeps putting off.</div>`, 3300);
await card(`<div class="k">What it costs her</div><div class="row"><div class="chip">Lost debts</div><div class="chip">Wrong credit decisions</div><div class="chip">No proof of income</div></div><div class="s">The bank says "Show us your records". She has none, so the loan goes to someone else.</div>`, 3000);
await card(`<div class="k">Meet</div><div class="big">jot</div><div class="h" style="font-size:54px">Just say it. <em>Jot am down.</em></div><div class="s">A bookkeeping agent that checks itself, advises on credit, and chases debts for her.</div>`, 3200);

// ---------- Act 2: say it ----------
await focus(640, 360, 1.0);
await cap("A credit sale, in Pidgin. No forms.", 0);
await say("I sell 2 jerrycan oil to Baba Ibeji, 38k, him go pay Friday");
await cap("Sale, stock and debt booked. No AI guessing.", 2300);
await focus(1090, 330, 1.5);
await cap("Every step is traced, live.", 2200);
await focus(640, 360, 1.0);

// ---------- Act 3: self-check ----------
await cap("A slip of the finger: sugar for ₦500?", 0);
await say("Sold 1 sugar 500 naira");
await cap("jot checks itself, and asks first.", 2300);
await click(page.getByRole("button", { name: "No, fix it", exact: true }), 300);
await fastly(page.waitForSelector("text=Tell me the right price", { timeout: 90000 }));
await wait(1500);
await say("Sold 1 sugar 12500 naira", 30);

// ---------- Act 4: voice ----------
await cap("Hands full? Just say it.", 1500);
const mic = page.getByLabel(/Record a voice note/);
if (await mic.count()) {
  await click(mic, 200);
  await cap("🎙 Listening…", 3800);
  const stop = page.getByLabel("Stop recording and send");
  const vr = page.waitForResponse((r) => r.url().includes("/api/agent/run"), { timeout: 90000 }).catch(() => {});
  if (await stop.count()) await click(stop, 300);
  await fastly(vr); await cap(null); await wait(1800);
}

// ---------- Act 5: the notebook photo ----------
await focus(640, 360, 1.0);
await cap("Old notebook? Snap it. jot checks the total.", 1400);
const chooser = page.waitForEvent("filechooser");
await click(page.getByLabel("Snap or upload a notebook page"), 200);
const fc = await chooser;
await fc.setFiles(path.join(here, "..", "tests", "fixtures", "notebook-page1.jpg"));
await fastly(page.waitForSelector("text=/Confirm .* rows/i", { timeout: 90000 }));
await wait(3000);
const confirm = page.getByRole("button", { name: /^Confirm .* rows/i }).first();
if (await confirm.count()) { await click(confirm, 200).catch(() => {}); await fastly(page.waitForSelector("text=Check before booking", { state: "detached", timeout: 90000 }).catch(() => {})); await wait(1200); }
await cap("Years of paper, booked in seconds.", 1600);
await wait(600);

// ---------- Act 6: credit advice ----------
await cap(null);
await focus(500, 360, 1.0);
await click(page.locator('section[aria-label="Books"] button', { hasText: "Baba Ibeji" }).first(), 1200);
await focus(1056, 380, 1.22);
await cap("More credit for Baba Ibeji? jot checks his history.", 600);
await click(page.getByRole("button", { name: /Credit advice/i }).first(), 300);
await fastly(page.waitForSelector("text=Based only on your own records", { timeout: 90000 }));
await wait(600);
await cap("A clear answer, from real numbers.", 3200);

// ---------- Act 7: reminder ----------
await cap(null);
await click(page.getByRole("button", { name: /Send reminder/i }).first(), 600);
await cap("Chasing money: a reminder in Pidgin or English.", 1300);
await click(page.locator('[role="radiogroup"][aria-label="Language"] >> text=Pidgin').first(), 300);
await click(page.getByRole("button", { name: /Write the reminder/i }), 400);
await fastly(page.waitForSelector("text=Send on WhatsApp", { timeout: 90000 }));
await wait(700);
await cap("One tap: WhatsApp or SMS. Polite, exact amount.", 3200);

// ---------- Act 8: the phone call ----------
await cap(null);
await click(page.getByRole("button", { name: /Call \(demo\)/ }), 700);
await focus(640, 360, 1.3);
await cap("jot calls, says it is automated. She approves each call.", 3000);
await click(page.getByRole("button", { name: /Browser demo|Approve call/ }), 500);
await cap(null);
await fastly(inputReady());
const inp = page.locator('input[aria-label="Debtor\'s reply"]');
async function reply(t) {
  await click(inp, 200);
  { const a = tnow(); await page.keyboard.type(t, { delay: 22 }); fast.push([a + 0.25, tnow(), 3]); }
  await wait(250);
  await page.keyboard.press("Enter");
  await wait(1000);
}
await reply("Ah madam, I never forget. I will pay all of it by Friday");
await fastly(inputReady());
await cap("It hears the promise, notes date and amount.", 1800);
await cap(null);
if (await inp.isVisible().catch(() => false)) await reply("Thank you, bye").catch(() => {});
await fastly(page.waitForSelector("text=/Promise date|Outcome/", { timeout: 90000 }).catch(() => {}));
await wait(2200);
await cap("Straight into his record. No one forgets.", 2400);
await click(page.getByRole("button", { name: /^Done$/ }), 500).catch(() => {});

// ---------- Act 9: the income record ----------
await cap(null);
await page.goto(BASE + "/report", { waitUntil: "networkidle" });
await cap("Proof of income a bank can read.", 2300);
await focus(640, 260, 1.2);
const dl = page.waitForEvent("download", { timeout: 30000 }).catch(() => null);
await click(page.getByRole("button", { name: /Download PDF/ }), 400);
await dl;
await cap("One tap: a PDF income record.", 1600);
await cap(null);

// ---------- Close ----------
await card(`<div class="k">Kwara AI Summit 2.0 · Build track</div><div class="big">jot</div><div class="h" style="font-size:52px">Say it. Snap it. <em>Get paid.</em></div><div class="s">Voice, photos and text in. Clean books, honest credit advice, and debts chased by WhatsApp, SMS and phone call.</div>`, 5000);

} catch (e) { await page.screenshot({ path: path.join(OUT, 'fail.png') }).catch(() => {}); console.log('FAILED:', String(e.message).split('\n')[0], e.stack.split('\n').find(l=>l.includes('record.mjs'))); await ctx.close(); await browser.close(); process.exit(1); }
const TOTAL = tnow() + 0.3;
await cdp.send("Page.stopScreencast").catch(() => {});
await Promise.all(writes);
await ctx.close();
await browser.close();

// ---------- frames -> raw.mp4 (script clock: raw time = script time - videoStart) ----------
const lines = [];
frameTs.forEach((t, i) => { const d = i + 1 < frameTs.length ? Math.max(0.001, frameTs[i + 1] - t) : 0.5; lines.push("file 'frames/" + i + ".jpg'", "duration " + d.toFixed(4)); });
lines.push("file 'frames/" + (frameTs.length - 1) + ".jpg'");
writeFileSync(path.join(OUT, "frames.txt"), lines.join("\n"));
const videoStart = frameTs[0] - T0 / 1000;
console.log("frames:", frameTs.length, "videoStart:", videoStart.toFixed(2));
execFileSync(ffmpeg, ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", path.join(OUT, "frames.txt"), "-vf", "fps=30,format=yuv420p", "-c:v", "libx264", "-preset", "veryfast", "-crf", "12", path.join(OUT, "raw.mp4")], { stdio: "inherit" });
writeFileSync(path.join(OUT, "meta.json"), JSON.stringify({ fast, total: TOTAL, clicks, cardStart, videoStart, caps }));
await new Promise((r) => setTimeout(r, 300));
execFileSync("node", [path.join(here, "render.mjs")], { stdio: "inherit" });
