import { getShop, clearShopCache } from "./store";
import { resetDemo } from "./seed";
export const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
export const fail = (e: unknown, status = 500) => json({ error: (e as Error).message ?? String(e) }, status);
/** First visit: seed the demo shop automatically. */
export async function ensureShop() {
  try { return await getShop(); }
  catch (e) { if ((e as Error).message === "NO_SHOP") { await resetDemo(); clearShopCache(); return getShop(); } throw e; }
}
export { clearShopCache };
