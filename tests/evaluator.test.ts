import { describe, it, expect } from "vitest";
import { precheckSale, precheckPayment, checkPhotoTotal, type Ctx, type AddSaleAction } from "../lib/agent/evaluator";

const ctx: Ctx = {
  items: [{ name: "rice", stock_qty: 12, last_unit_price: 15000 }, { name: "sugar", stock_qty: 40, last_unit_price: 12500 }],
  customers: [{ id: "1", name: "Sade Tailor", aliases: [] }, { id: "2", name: "Sade Bello", aliases: [] }, { id: "3", name: "Baba Ibeji", aliases: [] }],
  recent: [], now: Date.now(),
};
const sale = (o: Partial<AddSaleAction> = {}): AddSaleAction => ({ tool: "add_sale", customer_name: "Baba Ibeji", lines: [{ item: "rice", qty: 3, unit_price: 15000 }], paid_amount: 25000, raw_input: "sold 3 rice", ...o });

describe("evaluator", () => {
  it("passes a good sale with all checks", () => { const v = precheckSale(sale(), ctx); expect(v.ok).toBe(true); });
  it("rejects overpay", () => expect(precheckSale(sale({ paid_amount: 99999 }), ctx)).toMatchObject({ ok: false, kind: "reject" }));
  it("asks on ambiguous customer", () => expect(precheckSale(sale({ customer_name: "Sade" }), ctx)).toMatchObject({ ok: false, rule: 6, options: ["Sade Tailor", "Sade Bello"] }));
  it("asks for unknown customer", () => expect(precheckSale(sale({ customer_name: "Zed" }), ctx)).toMatchObject({ ok: false, rule: 6 }));
  it("asks 45k total vs each", () => expect(precheckSale(sale({ lines: [{ item: "rice", qty: 3, unit_price: 45000 }], paid_amount: 0 }), ctx)).toMatchObject({ ok: false, rule: 7, options: ["For all", "Each"] }));
  it("asks on absurd price", () => expect(precheckSale(sale({ lines: [{ item: "sugar", qty: 1, unit_price: 500 }], paid_amount: 0 }), ctx)).toMatchObject({ ok: false, rule: 7 }));
  it("asks on negative stock", () => expect(precheckSale(sale({ lines: [{ item: "rice", qty: 20, unit_price: 15000 }], paid_amount: 0 }), ctx)).toMatchObject({ ok: false, rule: 5 }));
  it("negative stock allowed once confirmed", () => expect(precheckSale(sale({ lines: [{ item: "rice", qty: 20, unit_price: 15000 }], paid_amount: 0, confirmed: { allow_negative_stock: true } }), ctx).ok).toBe(true));
  it("asks on duplicate within 2 minutes", () => expect(precheckSale(sale(), { ...ctx, recent: [{ raw_input: "Sold 3 rice", at: ctx.now - 30_000 }] })).toMatchObject({ ok: false, rule: 8 }));
  it("allows same sentence after 2 minutes", () => expect(precheckSale(sale(), { ...ctx, recent: [{ raw_input: "sold 3 rice", at: ctx.now - 300_000 }] }).ok).toBe(true));
  it("asks on bad quantity", () => expect(precheckSale(sale({ lines: [{ item: "rice", qty: 0, unit_price: 15000 }] }), ctx)).toMatchObject({ ok: false, rule: 9 }));
  it("debt with no customer asks who", () => expect(precheckSale(sale({ customer_name: undefined }), ctx)).toMatchObject({ ok: false, rule: 6 }));
  it("photo total mismatch flagged", () => { expect(checkPhotoTotal([{ amount: 5000 }, { amount: 2500 }], 7500).ok).toBe(true); expect(checkPhotoTotal([{ amount: 5000 }, { amount: 2500 }], 12500)).toMatchObject({ ok: false, diff: 5000 }); });
  it("payment more than owed asks", () => expect(precheckPayment({ customer_name: "Baba Ibeji", amount: 50000, outstanding: 20000 }, ctx)).toMatchObject({ ok: false, rule: 3 }));
  it("payment ambiguous name asks", () => expect(precheckPayment({ customer_name: "Sade", amount: 5000, outstanding: 20000 }, ctx)).toMatchObject({ ok: false, rule: 6 }));
});
