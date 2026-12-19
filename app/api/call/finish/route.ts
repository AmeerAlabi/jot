import { callFinish } from "@/lib/call";
import { json, fail } from "@/lib/api-util";
export const maxDuration = 60;
export async function POST(req: Request) { try { const b = await req.json(); return json(await callFinish(b.customer_id, b.transcript ?? [])); } catch (e) { return fail(e); } }
