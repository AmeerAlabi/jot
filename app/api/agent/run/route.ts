import { run } from "@/lib/agent/loop";
import { json, fail, ensureShop } from "@/lib/api-util";
export const maxDuration = 60;
export async function POST(req: Request) {
  try {
    const body = await req.json();
    if (!body?.input || typeof body.input !== "string") return json({ error: "input required" }, 400);
    await ensureShop();
    return json(await run({ input: body.input, source: body.source ?? "text", answer: body.answer }));
  } catch (e) { return fail(e); }
}
