import { json, fail } from "@/lib/api-util";
import { lastUndoable, applyUndo, logEvent } from "@/lib/store";
export async function POST() {
  try {
    const u = await lastUndoable();
    if (!u) return json({ ok: false, message: "Nothing to undo." });
    await applyUndo(u.undo);
    await logEvent({ run_id: crypto.randomUUID(), step: 0, kind: "result", label: "undone", payload: { undoes: u.event_id }, ok: true, latency_ms: 0 });
    return json({ ok: true, message: "Done. Last entry undone." });
  } catch (e) { return fail(e); }
}
