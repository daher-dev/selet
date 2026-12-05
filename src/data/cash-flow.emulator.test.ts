import { describe, expect, it } from "vitest";
import { Timestamp } from "firebase-admin/firestore";
import { getDb } from "@/lib/firebase-admin";
import { monthKey } from "@/lib/summary-core";
import { createManualTx, listTransactions, settleTx, updateLinkedTxDate, updateManualTx } from "./finance";
import { closeCashDay, getCashDay } from "./cash-closings";
import { computeSummary, readSummary, refreshSummary } from "./summary";

const hasEmulator = !!process.env.FIRESTORE_EMULATOR_HOST;

/** Stored (incremental) summary must equal a fresh recompute. */
async function expectConsistent(storeId: string) {
  const [stored, fresh] = await Promise.all([readSummary(storeId), computeSummary(storeId)]);
  expect(stored).toEqual(fresh);
  return fresh;
}

const JUL = "2026-07-20T12:00:00.000Z";
const AUG = "2026-08-05T12:00:00.000Z";

describe.skipIf(!hasEmulator)("cash flow: competência, pending, linked dates (emulator)", () => {
  it("a pending conta stays out of the summary until settled, then lands on the payment month", async () => {
    const storeId = `test-cf-pending-${Date.now()}`;
    const id = await createManualTx(storeId, {
      label: "Luz",
      category: "outros",
      amount: 61240,
      direction: "out",
      date: AUG, // vencimento
      competence: "2026-07",
      pending: true,
    });
    let s = await expectConsistent(storeId);
    expect(s.months["2026-08"]?.out ?? 0).toBe(0);

    await settleTx(storeId, id, { date: JUL, payMethod: "pix" });
    s = await expectConsistent(storeId);
    expect(s.months["2026-07"].out).toBe(61240);

    const [tx] = await listTransactions(storeId);
    expect(tx).toMatchObject({ pending: undefined, competence: "2026-07", payMethod: "pix", date: JUL });
    await expect(settleTx(storeId, id, { date: JUL })).rejects.toThrow("já está pago");
  });

  it("editing paid → pending → paid keeps the summary consistent", async () => {
    const storeId = `test-cf-toggle-${Date.now()}`;
    const base = { label: "Aluguel", category: "outros", amount: 420000, direction: "out" as const, date: JUL };
    const id = await createManualTx(storeId, base);
    expect((await expectConsistent(storeId)).months["2026-07"].out).toBe(420000);
    await updateManualTx(storeId, id, { ...base, pending: true });
    expect((await expectConsistent(storeId)).months["2026-07"]?.out ?? 0).toBe(0);
    await updateManualTx(storeId, id, { ...base, date: AUG });
    const s = await expectConsistent(storeId);
    expect(s.months["2026-08"].out).toBe(420000);
  });

  it("moves a legacy stock row between months and a commission payout's paidAt", async () => {
    const storeId = `test-cf-linked-${Date.now()}`;
    const store = getDb().collection("stores").doc(storeId);
    await store.collection("finance").doc("stock-1").set({
      label: "Entrada de estoque",
      category: "compras",
      amount: 103760,
      direction: "out",
      source: "stock",
      date: Timestamp.fromDate(new Date(JUL)),
    });
    await store.collection("commissionPayments").doc("p1").set({
      sellerEmail: "a@b.c",
      sellerName: "Marina",
      month: "2026-07",
      amount: 32200,
      paidAt: Timestamp.fromDate(new Date(AUG)),
    });
    await store.collection("finance").doc("commission-p1").set({
      label: "Comissão · Marina",
      category: "comissoes",
      amount: 32200,
      direction: "out",
      source: "commission",
      commissionMonth: "2026-07",
      date: Timestamp.fromDate(new Date(AUG)),
    });
    // Seed the summary from the collections, then edit incrementally.
    await refreshSummary(storeId);

    await updateLinkedTxDate(storeId, "stock-1", AUG);
    const s = await expectConsistent(storeId);
    expect(s.months["2026-08"].out).toBe(103760);

    await updateLinkedTxDate(storeId, "commission-p1", JUL);
    const paid = (await store.collection("commissionPayments").doc("p1").get()).data()!;
    expect(monthKey(paid.paidAt.toDate())).toBe("2026-07");
    await expectConsistent(storeId);

    await store.collection("finance").doc("order-x").set({ source: "order", direction: "in", amount: 1, date: Timestamp.now() });
    await expect(updateLinkedTxDate(storeId, "order-x", JUL)).rejects.toThrow();
  });

  it("closes a day with server-computed expected amounts and carries Dinheiro to the next day", async () => {
    const storeId = `test-cf-close-${Date.now()}`;
    await createManualTx(storeId, { label: "Venda", category: "outros", amount: 5000, direction: "in", date: "2026-08-04T15:00:00.000Z", payMethod: "dinheiro" });
    await createManualTx(storeId, { label: "Gelo", category: "outros", amount: 700, direction: "out", date: "2026-08-04T15:00:00.000Z", payMethod: "dinheiro" });
    await createManualTx(storeId, { label: "Pix", category: "outros", amount: 3000, direction: "in", date: "2026-08-04T15:00:00.000Z", payMethod: "pix" });

    const day = await getCashDay(storeId, "2026-08-04");
    expect(day.txs).toHaveLength(3);
    await closeCashDay(
      storeId,
      { day: "2026-08-04", opening: 20000, counted: { dinheiro: 24000, pix: 3000, cartao: 0 } },
      "Júlia",
    );
    const closed = await getCashDay(storeId, "2026-08-04");
    expect(closed.closing?.expected).toEqual({ dinheiro: 24300, pix: 3000, cartao: 0 });
    await expect(
      closeCashDay(storeId, { day: "2026-08-04", opening: 0, counted: { dinheiro: 0, pix: 0, cartao: 0 } }, "x"),
    ).rejects.toThrow("já foi fechado");

    expect((await getCashDay(storeId, "2026-08-05")).suggestedOpening).toBe(24000);
  });
});
