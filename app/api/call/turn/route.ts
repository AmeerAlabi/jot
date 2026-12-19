import { callTurn } from "@/lib/call";
import { json, fail } from "@/lib/api-util";
export const maxDuration = 60;
export async function POST(req: Request) { try { return json(await callTurn(await req.json())); } catch (e) { return fail(e); } }
