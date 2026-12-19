// Gemini client with fallback chain, backoff on 429/5xx, and schema-validated JSON (retry once with the error).
import type { ZodType } from "zod";

export type Part = { text: string } | { inlineData: { mimeType: string; data: string } };
const BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const models = () => [process.env.GEMINI_MODEL || "gemini-2.5-flash", process.env.GEMINI_FALLBACK_MODEL || "gemini-3.1-flash-lite"];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// concurrency 1 on the free tier
let chain: Promise<unknown> = Promise.resolve();
const serial = <T>(fn: () => Promise<T>): Promise<T> => { const p = chain.then(fn, fn); chain = p.catch(() => {}); return p; };

export class LlmBusy extends Error {}

async function rawCall(model: string, system: string, parts: Part[], json: boolean, temperature: number, signal?: AbortSignal) {
  const body: Record<string, unknown> = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts }],
    generationConfig: { temperature, ...(json ? { responseMimeType: "application/json" } : {}), ...(model.includes("2.5") ? { thinkingConfig: { thinkingBudget: 0 } } : {}) },
  };
  const res = await fetch(`${BASE}/${model}:generateContent?key=${process.env.GEMINI_API_KEY}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
  if (!res.ok) { const t = await res.text(); const e = new Error(`${res.status} ${t.slice(0, 200)}`) as Error & { status: number }; e.status = res.status; throw e; }
  const j = await res.json();
  const text = j?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
  if (!text) throw new Error("empty model response");
  return text as string;
}

/** Try each model, with backoff on 429/5xx. Returns text and which model answered. */
export async function generate(system: string, parts: Part[], opts: { json?: boolean; temperature?: number; onBusy?: (m: string) => void } = {}) {
  return serial(async () => {
    let lastErr: unknown;
    for (const model of models()) {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const t0 = Date.now();
          const text = await rawCall(model, system, parts, !!opts.json, opts.temperature ?? 0.1, AbortSignal.timeout(25_000));
          return { text, model, ms: Date.now() - t0 };
        } catch (e) {
          lastErr = e; const st = (e as { status?: number }).status;
          if (st === 429 || (st && st >= 500) || (e as Error).name === "TimeoutError") { opts.onBusy?.(model); await sleep(700 * (attempt + 1)); continue; }
          break; // 400/403 etc: try next model
        }
      }
    }
    throw new LlmBusy(`All models failed: ${(lastErr as Error)?.message ?? "unknown"}`);
  });
}

export async function generateJSON<T>(system: string, parts: Part[], schema: ZodType<T>, opts: { temperature?: number; onBusy?: (m: string) => void } = {}) {
  let lastErr = "", lastRaw = "";
  for (let i = 0; i < 2; i++) {
    const p: Part[] = i === 0 ? parts : [...parts, { text: `\nYour previous output was invalid: ${lastErr}\nReturn ONLY valid JSON that matches the schema.` }];
    const r = await generate(system, p, { json: true, ...opts }); lastRaw = r.text;
    try {
      const raw = JSON.parse(r.text.replace(/^```json\s*|```$/g, "").trim());
      const parsed = schema.safeParse(raw);
      if (parsed.success) return { data: parsed.data, model: r.model, ms: r.ms, retried: i > 0 };
      lastErr = parsed.error.issues.slice(0, 3).map((x) => `${x.path.join(".")}: ${x.message}`).join("; ");
    } catch (e) { lastErr = (e as Error).message; }
  }
  throw new Error("INVALID_MODEL_OUTPUT: " + lastErr + " RAW: " + lastRaw.slice(0, 400));
}
