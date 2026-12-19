import { resetDemo } from "@/lib/seed";
import { json, fail, clearShopCache } from "@/lib/api-util";
export const maxDuration = 60;
export async function POST() { try { await resetDemo(); clearShopCache(); return json({ ok: true }); } catch (e) { return fail(e); } }
