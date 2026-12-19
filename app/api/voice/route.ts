import { transcribe } from "@/lib/audio";
import { json, fail } from "@/lib/api-util";
import { getCtx } from "@/lib/store";
export const maxDuration = 60;
export async function POST(req: Request) {
  try {
    const f = (await req.formData()).get("audio");
    if (!(f instanceof Blob) || f.size < 800) return json({ error: "No audio received", text: "" }, 400);
    if (f.size > 8_000_000) return json({ error: "Audio too long" }, 413);
    const ctx = await getCtx().catch(() => null);
    const hints = ctx ? [...ctx.customers.map((c) => c.name), ...ctx.items.map((i) => i.name)] : [];
    const r = await transcribe(Buffer.from(await f.arrayBuffer()), f.type || "audio/webm", hints);
    return json({ text: r.text, model: r.model, latency_ms: r.ms });
  } catch (e) { return fail(e); }
}
