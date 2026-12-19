// Deterministic ledger maths. Integer naira only. The AI never touches these numbers.
export type LineInput = { item: string; qty: number; unit_price: number };
export type Line = LineInput & { line_total: number };
export type SaleDraft = { lines: Line[]; total: number; paid: number; debt: number };

const isInt = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n);

export function computeSale(lines: LineInput[], paid: number): SaleDraft {
  if (!lines.length) throw new Error("A sale needs at least one line");
  const out: Line[] = lines.map((l) => {
    if (!isInt(l.qty) || l.qty <= 0) throw new Error(`Bad quantity for ${l.item}`);
    if (!isInt(l.unit_price) || l.unit_price < 0) throw new Error(`Bad price for ${l.item}`);
    return { ...l, line_total: l.qty * l.unit_price };
  });
  const total = out.reduce((a, l) => a + l.line_total, 0);
  if (!isInt(paid) || paid < 0) throw new Error("Bad paid amount");
  if (paid > total) throw new Error("Paid amount is more than the total");
  return { lines: out, total, paid, debt: total - paid };
}

export type OpenSale = { id: string; total: number; paid: number; created_at: string };
export const owed = (s: OpenSale) => s.total - s.paid;

/** Apply a payment to the oldest open sales first. Returns allocations and any leftover. */
export function allocatePayment(sales: OpenSale[], amount: number) {
  if (!isInt(amount) || amount <= 0) throw new Error("Payment must be a positive whole number");
  let left = amount;
  const allocations: { sale_id: string; amount: number }[] = [];
  for (const s of [...sales].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    if (left <= 0) break;
    const take = Math.min(left, owed(s));
    if (take > 0) { allocations.push({ sale_id: s.id, amount: take }); left -= take; }
  }
  return { allocations, leftover: left };
}

export const outstanding = (sales: OpenSale[]) => sales.reduce((a, s) => a + owed(s), 0);

export function stockAfter(current: number, delta: number) {
  const next = current + delta;
  return { next, negative: next < 0 };
}

/** Undo = inverse deltas. */
export const invertMoves = (moves: { item: string; delta: number }[]) =>
  moves.map((m) => ({ ...m, delta: -m.delta }));
