import { getReport } from "@/lib/services";
import { json, fail, ensureShop } from "@/lib/api-util";
export async function GET(req: Request) {
  try { await ensureShop(); const d = Number(new URL(req.url).searchParams.get("days") ?? 30); return json(await getReport([7, 30, 90].includes(d) ? d : 30)); } catch (e) { return fail(e); }
}
