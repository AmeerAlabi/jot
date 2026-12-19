import { importPhoto } from "@/lib/photo";
import { json, fail, ensureShop } from "@/lib/api-util";
export const maxDuration = 60;
export async function POST(req: Request) {
  try {
    await ensureShop();
    const f = (await req.formData()).get("image");
    if (!(f instanceof Blob) || f.size < 500) return json({ error: "No image received" }, 400);
    if (f.size > 8_000_000) return json({ error: "Image too large" }, 413);
    return json(await importPhoto(Buffer.from(await f.arrayBuffer()), f.type));
  } catch (e) {
    const m = (e as Error).message;
    return fail(m.startsWith("INVALID_MODEL_OUTPUT") ? new Error("I could not read that page clearly. Try a closer, brighter photo.") : e, m.startsWith("INVALID_MODEL_OUTPUT") ? 422 : 500);
  }
}
