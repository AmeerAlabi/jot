import { getPhoneLog } from "@/lib/phone";
import { json, fail } from "@/lib/api-util";
export async function GET(req: Request) {
  try { const id = new URL(req.url).searchParams.get("id"); if (!id) return json({ error: "id required" }, 400); return json(await getPhoneLog(id)); } catch (e) { return fail(e); }
}
