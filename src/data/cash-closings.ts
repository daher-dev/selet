import "server-only";

import { Timestamp } from "firebase-admin/firestore";
import { getDb } from "@/lib/firebase-admin";
import { zonedTimeToUtc } from "@/lib/timezone";
import {
  expectedByMethod,
  type ByMethod,
  type CashClosing,
  type CashDay,
} from "@/lib/cash-closing";
import { listTransactions } from "./finance";

function closingsCol(storeId: string) {
  return getDb().collection("stores").doc(storeId).collection("cashClosings");
}

/** [start, end) of a store-local "YYYY-MM-DD". */
function dayRange(day: string): { start: Date; end: Date } {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) throw new Error("Data inválida.");
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return { start: zonedTimeToUtc(y, mo, d), end: zonedTimeToUtc(y, mo, d + 1) };
}

function toClosing(d: FirebaseFirestore.DocumentData): CashClosing {
  return {
    day: d.day,
    opening: d.opening ?? 0,
    expected: d.expected,
    counted: d.counted,
    note: d.note ?? undefined,
    closedBy: d.closedBy ?? "",
    closedAt: d.closedAt?.toDate().toISOString() ?? "",
  };
}

async function previousCounted(storeId: string, day: string): Promise<number> {
  const snap = await closingsCol(storeId).where("day", "<", day).orderBy("day", "desc").limit(1).get();
  return snap.docs[0]?.data().counted?.dinheiro ?? 0;
}

export async function getCashDay(storeId: string, day: string): Promise<CashDay> {
  const { start, end } = dayRange(day);
  const [txs, snap, suggestedOpening] = await Promise.all([
    listTransactions(storeId, { since: start, until: end }),
    closingsCol(storeId).doc(day).get(),
    previousCounted(storeId, day),
  ]);
  return { day, txs, closing: snap.exists ? toClosing(snap.data()!) : null, suggestedOpening };
}

export async function listCashClosings(storeId: string, limit = 30): Promise<CashClosing[]> {
  const snap = await closingsCol(storeId).orderBy("day", "desc").limit(limit).get();
  return snap.docs.map((doc) => toClosing(doc.data()));
}

/**
 * Closes a day. `expected` is recomputed here from the day's lançamentos —
 * never trusted from the client. A closed day can't be closed again.
 */
export async function closeCashDay(
  storeId: string,
  input: { day: string; opening: number; counted: ByMethod; note?: string },
  by: string,
): Promise<void> {
  const { start, end } = dayRange(input.day);
  if (start > new Date()) throw new Error("Não dá para fechar um dia futuro.");
  const txs = await listTransactions(storeId, { since: start, until: end });
  const expected = expectedByMethod(txs, input.opening);
  // create() fails if the doc exists, so two people closing at once can't overwrite each other.
  await closingsCol(storeId)
    .doc(input.day)
    .create({
      day: input.day,
      opening: input.opening,
      expected,
      counted: input.counted,
      note: input.note?.trim() || null,
      closedBy: by,
      closedAt: Timestamp.now(),
    })
    .catch((err: { code?: number }) => {
      if (err.code === 6) throw new Error("Este dia já foi fechado.");
      throw err;
    });
}
