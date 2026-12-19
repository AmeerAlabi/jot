import { getState } from "@/lib/store";
import { json, fail, ensureShop } from "@/lib/api-util";
export async function GET() { try { await ensureShop(); return json(await getState()); } catch (e) { return fail(e); } }
