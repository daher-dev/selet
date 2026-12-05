import { describe, expect, it } from "vitest";
import { closingDiff, expectedByMethod } from "./cash-closing";
import type { FinanceTx } from "./types";

const tx = (p: Partial<FinanceTx>): FinanceTx => ({
  id: "x",
  label: "x",
  category: "vendas",
  amount: 0,
  direction: "in",
  source: "manual",
  date: "2026-12-04T15:00:00.000Z",
  ...p,
});

describe("expectedByMethod", () => {
  it("nets each method, adds the opening to Dinheiro, skips pending and method-less rows", () => {
    const e = expectedByMethod(
      [
        tx({ amount: 5000, payMethod: "dinheiro", source: "order" }),
        tx({ amount: 1200, payMethod: "dinheiro", direction: "out" }),
        tx({ amount: 3000, payMethod: "pix", source: "order" }),
        tx({ amount: 900, payMethod: "cartao", direction: "out", source: "commission" }),
        tx({ amount: 9999, payMethod: "pix", pending: true }),
        tx({ amount: 7777 }),
      ],
      10000,
    );
    expect(e).toEqual({ dinheiro: 13800, pix: 3000, cartao: -900 });
  });
});

describe("closingDiff", () => {
  it("is counted minus expected", () => {
    const d = closingDiff(
      { dinheiro: 13800, pix: 3000, cartao: 0 },
      { dinheiro: 13500, pix: 3000, cartao: 100 },
    );
    expect(d).toEqual({ byMethod: { dinheiro: -300, pix: 0, cartao: 100 }, total: -200 });
  });
});
