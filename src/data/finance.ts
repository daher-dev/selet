import "server-only";

import { Timestamp } from "firebase-admin/firestore";
import { getDb } from "@/lib/firebase-admin";
import type { FinanceTx, PayMethod } from "@/lib/types";
import {
  monthKey,
  readSummaryTx,
  summaryFinance,
  writeSummaryTx,
} from "./summary";

function financeCol(storeId: string) {
  return getDb().collection("stores").doc(storeId).collection("finance");
}

function toTx(id: string, d: FirebaseFirestore.DocumentData): FinanceTx {
  return {
    id,
    label: d.label,
    category: d.category,
    amount: d.amount ?? 0,
    direction: d.direction,
    source: d.source,
    orderId: d.orderId,
    revendaAmount: d.revendaAmount ?? undefined,
    commission: d.commission ?? undefined,
    sellerEmail: d.sellerEmail ?? undefined,
    sellerName: d.sellerName ?? undefined,
    commissionMonth: d.commissionMonth ?? undefined,
    stockItemId: d.stockItemId ?? undefined,
    payMethod: d.payMethod ?? undefined,
    date: d.date?.toDate().toISOString() ?? "",
    competence: d.competence ?? undefined,
    pending: d.pending === true ? true : undefined,
    note: d.note ?? undefined,
    createdBy: d.createdBy ?? undefined,
  };
}

export async function listTransactions(
  storeId: string,
  opts: { since?: Date; until?: Date; limit?: number } = {},
): Promise<FinanceTx[]> {
  let q = financeCol(storeId).orderBy("date", "desc");
  if (opts.since) q = q.where("date", ">=", Timestamp.fromDate(opts.since));
  if (opts.until) q = q.where("date", "<", Timestamp.fromDate(opts.until));
  if (opts.limit) q = q.limit(opts.limit);
  const snap = await q.get();
  return snap.docs.map((doc) => toTx(doc.id, doc.data()));
}

/** Current category of a lançamento (undefined when it doesn't exist). */
export async function getTxCategory(storeId: string, txId: string): Promise<string | undefined> {
  const snap = await financeCol(storeId).doc(txId).get();
  return snap.exists ? (snap.data()!.category as string) : undefined;
}

export interface ManualTxInput {
  label: string;
  category: string;
  amount: number; // centavos, positive
  direction: "in" | "out";
  date: string; // ISO — the vencimento while pending, the payment date once paid
  note?: string;
  /** "YYYY-MM"; omitted = the month of `date`. */
  competence?: string;
  /** Conta a pagar/receber: kept out of the cash summary until settled. */
  pending?: boolean;
  payMethod?: PayMethod;
}

/** Adds (sign 1) or removes (sign -1) a non-pending entry's amount to its cash month. */
function applyCash(
  summary: Parameters<typeof summaryFinance>[0],
  e: { date?: Timestamp | null; direction: "in" | "out"; amount?: number; pending?: boolean },
  sign: 1 | -1,
) {
  if (e.pending || !e.date) return;
  summaryFinance(summary, {
    mk: monthKey(e.date.toDate()),
    direction: e.direction,
    amount: sign * (e.amount ?? 0),
  });
}

function manualFields(input: ManualTxInput, date: Timestamp) {
  return {
    label: input.label,
    category: input.category,
    amount: input.amount,
    direction: input.direction,
    date,
    note: input.note?.trim() || null,
    competence: input.competence ?? null,
    pending: input.pending ? true : null,
    payMethod: input.payMethod ?? null,
  };
}

export async function createManualTx(
  storeId: string,
  input: ManualTxInput,
  by?: string,
): Promise<string> {
  const db = getDb();
  const ref = financeCol(storeId).doc();
  const date = Timestamp.fromDate(new Date(input.date));
  await db.runTransaction(async (tx) => {
    const summary = await readSummaryTx(tx, storeId);
    applyCash(summary, { ...input, date }, 1);
    writeSummaryTx(tx, storeId, summary);
    tx.set(ref, { ...manualFields(input, date), source: "manual", createdBy: by ?? "sistema" });
  });
  return ref.id;
}

/** Only manual transactions can be deleted — automatic mirrors follow their source. */
export async function deleteManualTx(
  storeId: string,
  txId: string,
): Promise<void> {
  const db = getDb();
  const ref = financeCol(storeId).doc(txId);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return;
    const d = snap.data()!;
    if (d.source !== "manual") {
      throw new Error(
        "Lançamentos automáticos são controlados pela sua origem.",
      );
    }
    const summary = await readSummaryTx(tx, storeId);
    applyCash(summary, d as Parameters<typeof applyCash>[1], -1);
    writeSummaryTx(tx, storeId, summary);
    tx.delete(ref);
  });
}

/**
 * Only manual transactions can be edited — automatic mirrors follow their
 * source. Reverses the OLD amount/direction/month's contribution to the
 * summary and applies the NEW one on the same in-memory working copy before
 * the single write, so a direction flip or a month-crossing date edit stays
 * correct (mirrors deleteManualTx's reversal fused with createManualTx's
 * application).
 */
export async function updateManualTx(
  storeId: string,
  txId: string,
  input: ManualTxInput,
): Promise<void> {
  const db = getDb();
  const ref = financeCol(storeId).doc(txId);
  const newDate = Timestamp.fromDate(new Date(input.date));
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new Error("Lançamento não encontrado.");
    const d = snap.data()!;
    if (d.source !== "manual") {
      throw new Error(
        "Lançamentos automáticos são controlados pela sua origem.",
      );
    }
    const summary = await readSummaryTx(tx, storeId);
    applyCash(summary, d as Parameters<typeof applyCash>[1], -1);
    applyCash(summary, { ...input, date: newDate }, 1);
    writeSummaryTx(tx, storeId, summary);
    tx.update(ref, manualFields(input, newDate));
  });
}


/** Settles a conta a pagar/receber: it enters the cash summary on the payment date. */
export async function settleTx(
  storeId: string,
  txId: string,
  input: { date: string; payMethod?: PayMethod },
): Promise<void> {
  const db = getDb();
  const ref = financeCol(storeId).doc(txId);
  const date = Timestamp.fromDate(new Date(input.date));
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new Error("Lançamento não encontrado.");
    const d = snap.data()!;
    if (d.pending !== true) throw new Error("Este lançamento já está pago.");
    const summary = await readSummaryTx(tx, storeId);
    applyCash(summary, { direction: d.direction, amount: d.amount, date }, 1);
    writeSummaryTx(tx, storeId, summary);
    tx.update(ref, {
      pending: null,
      date,
      // The vencimento month stays the competência unless one was set.
      competence: d.competence ?? monthKey((d.date as Timestamp).toDate()),
      ...(input.payMethod ? { payMethod: input.payMethod } : {}),
    });
  });
}

/**
 * Moves the date of a linked row that has no other date owner: legacy stock
 * purchases (moved between cash months) and commission payouts (skipped by
 * the summary; the payment's paidAt follows). Order mirrors stay locked —
 * commission months are derived from their dates.
 */
export async function updateLinkedTxDate(
  storeId: string,
  txId: string,
  isoDate: string,
): Promise<void> {
  const db = getDb();
  const ref = financeCol(storeId).doc(txId);
  const date = Timestamp.fromDate(new Date(isoDate));
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new Error("Lançamento não encontrado.");
    const d = snap.data()!;
    if (d.source === "stock") {
      const summary = await readSummaryTx(tx, storeId);
      applyCash(summary, d as Parameters<typeof applyCash>[1], -1);
      applyCash(summary, { direction: d.direction, amount: d.amount, date }, 1);
      writeSummaryTx(tx, storeId, summary);
    } else if (d.source === "commission") {
      const paymentId = txId.replace(/^commission-/, "");
      tx.update(
        getDb().collection("stores").doc(storeId).collection("commissionPayments").doc(paymentId),
        { paidAt: date },
      );
    } else {
      throw new Error("A data deste lançamento é controlada pela sua origem.");
    }
    tx.update(ref, { date });
  });
}
