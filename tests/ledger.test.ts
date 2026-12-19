import { describe, it, expect } from "vitest";
import { parseAmount } from "../lib/ledger/money";
import { computeSale, allocatePayment, outstanding, stockAfter, invertMoves } from "../lib/ledger/engine";

describe("parseAmount", () => {
  it.each([["45k",45000],["2.5k",2500],["45,000",45000],["₦45,000",45000],["N12500",12500],["forty-five thousand",45000],["two thousand five hundred",2500],["1.5m",1500000],["12500",12500]])("%s", (i,o)=>expect(parseAmount(i as string)).toBe(o));
  it.each(["abc","","k","-5","1.2345k x"])("rejects %s", (i)=>expect(parseAmount(i)).toBeNull());
});
describe("computeSale", () => {
  it("totals lines and debt", () => {
    const s = computeSale([{item:"rice",qty:3,unit_price:15000}], 25000);
    expect(s.total).toBe(45000); expect(s.debt).toBe(20000);
  });
  it("rejects overpay and bad qty", () => {
    expect(()=>computeSale([{item:"rice",qty:1,unit_price:100}],200)).toThrow();
    expect(()=>computeSale([{item:"rice",qty:0,unit_price:100}],0)).toThrow();
    expect(()=>computeSale([{item:"rice",qty:1.5,unit_price:100}],0)).toThrow();
  });
});
describe("payments", () => {
  const sales = [{id:"b",total:30000,paid:0,created_at:"2026-12-02"},{id:"a",total:20000,paid:5000,created_at:"2026-12-01"}];
  it("pays oldest first, partial, leftover", () => {
    const r = allocatePayment(sales, 20000);
    expect(r.allocations).toEqual([{sale_id:"a",amount:15000},{sale_id:"b",amount:5000}]);
    expect(r.leftover).toBe(0);
    expect(allocatePayment(sales, 60000).leftover).toBe(15000);
  });
  it("outstanding", ()=>expect(outstanding(sales)).toBe(45000));
});
describe("stock + undo", () => {
  it("flags negative", ()=>expect(stockAfter(2,-3)).toEqual({next:-1,negative:true}));
  it("inverts", ()=>expect(invertMoves([{item:"rice",delta:-3}])[0].delta).toBe(3));
});
