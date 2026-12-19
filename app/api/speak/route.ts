// Text to speech through YarnGPT. 204 means "unavailable, use the browser voice".
const cache = new Map<string, ArrayBuffer>();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export async function POST(req: Request) {
  const key = process.env.YARNGPT_API_KEY;
  try {
    const { text, voice } = await req.json();
    const t = String(text ?? "").slice(0, 400).trim();
    if (!key || !t) return new Response(null, { status: 204 });
    const v = typeof voice === "string" && /^[a-z]+$/.test(voice) ? voice : "idera";
    const ck = v + "|" + t;
    const hit = cache.get(ck);
    if (hit) return new Response(hit, { headers: { "Content-Type": "audio/mpeg", "X-Jot-Cache": "hit" } });
    const H = { Authorization: `Bearer ${key}` };
    const job = await fetch("https://api.yarngpt.ai/api/v1/tts", { method: "POST", headers: { ...H, "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() }, body: JSON.stringify({ text: t, voice: v, output_format: "mp3" }), signal: AbortSignal.timeout(8000) });
    if (!job.ok) return new Response(null, { status: 204 });
    const { job_id } = await job.json();
    const deadline = Date.now() + 14_000;
    while (Date.now() < deadline) {
      await sleep(900);
      const s = await (await fetch(`https://api.yarngpt.ai/api/v1/status/${job_id}`, { headers: H, signal: AbortSignal.timeout(8000) })).json();
      if (s.status === "completed" && s.audio_url) {
        const a = await (await fetch(s.audio_url, { signal: AbortSignal.timeout(10_000) })).arrayBuffer();
        if (cache.size > 60) cache.clear();
        cache.set(ck, a);
        return new Response(a, { headers: { "Content-Type": "audio/mpeg" } });
      }
      if (s.status === "failed" || s.status === "error") break;
    }
    return new Response(null, { status: 204 });
  } catch { return new Response(null, { status: 204 }); }
}
