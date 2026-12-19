import { getTrace } from "@/lib/store";
import { json, fail } from "@/lib/api-util";
export async function GET(req: Request) {
  try {
    const limit = Math.min(200, Number(new URL(req.url).searchParams.get("limit") ?? 60) || 60);
    return json({ events: (await getTrace(limit + 40)).filter((e) => e.label !== "pending").slice(-limit) });
  } catch (e) { return fail(e); }
}
