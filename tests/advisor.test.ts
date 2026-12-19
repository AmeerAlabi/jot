import { describe, it, expect } from "vitest";
import { computeAdvice } from "../lib/advisor/rules";

const DAY = 86_400_000, NOW = Date.parse("2026-12-18T12:00:00Z");
const ago = (d: number) => new Date(NOW - d * DAY).toISOString();
const dueIn = (soldAgo: number, days: number) => new Date(NOW - (soldAgo - days) * DAY).toISOString().slice(0, 10);
const cust = { id: "c", name: "Test" };

describe("advisor bands", () => {
  it("NEW when no history", () => { const a = computeAdvice(cust, [], [], 0, NOW); expect(a.band).toBe("NEW"); expect(a.suggested_limit).toBe(10000); });
  it("OK for two on-time credit sales", () => {
    const sales = [{ id: "1", total: 20000, created_at: ago(20), due_date: dueIn(20, 7) }, { id: "2", total: 10000, created_at: ago(10), due_date: dueIn(10, 7) }];
    const pays = [{ sale_id: "1", amount: 20000, created_at: ago(15) }, { sale_id: "2", amount: 10000, created_at: ago(5) }];
    const a = computeAdvice(cust, sales, pays, 0, NOW);
    expect(a.band).toBe("OK"); expect(a.stats.on_time_rate).toBe(1); expect(a.stats.credit_sales).toBe(2);
  });
  it("CAUTION when something is overdue", () => {
    const a = computeAdvice(cust, [{ id: "1", total: 30000, created_at: ago(20), due_date: dueIn(20, 7) }], [], 30000, NOW);
    expect(a.band).toBe("CAUTION"); expect(a.suggested_limit).toBeNull(); expect(a.stats.avg_days_late).toBe(13);
  });
  it("PART when only one settled credit sale", () => {
    const a = computeAdvice(cust, [{ id: "1", total: 20000, created_at: ago(10), due_date: dueIn(10, 7) }], [{ sale_id: "1", amount: 20000, created_at: ago(5) }], 0, NOW);
    expect(a.band).toBe("PART");
  });
  it("not-yet-due debt is not judged late", () => {
    const a = computeAdvice(cust, [{ id: "1", total: 18000, created_at: ago(12), due_date: dueIn(12, 15) }], [{ sale_id: "1", amount: 12000, created_at: ago(12) }], 6000, NOW);
    expect(a.band).toBe("PART"); expect(a.stats.on_time_rate).toBeNull();
  });
  it("cash-only regular customer is OK", () => {
    const sales = [1, 2, 3].map((i) => ({ id: String(i), total: 10000 * i, created_at: ago(i * 5), due_date: null }));
    const pays = sales.map((s) => ({ sale_id: s.id, amount: s.total, created_at: s.created_at }));
    expect(computeAdvice(cust, sales, pays, 0, NOW).band).toBe("OK");
  });
});
