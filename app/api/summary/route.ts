import { getSummary } from "@/lib/services";
import { json, fail, ensureShop } from "@/lib/api-util";
export async function GET() { try { await ensureShop(); return json(await getSummary()); } catch (e) { return fail(e); } }
