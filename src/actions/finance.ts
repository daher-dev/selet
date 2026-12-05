"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAccess } from "@/lib/access";
import {
  createManualTx,
  deleteManualTx,
  getTxCategory,
  settleTx,
  updateLinkedTxDate,
  updateManualTx,
} from "@/data/finance";
import { PAY_METHODS, type PayMethod } from "@/lib/types";
import { getFinanceSettings } from "@/data/settings";
import type { ActionResult } from "./products";

const manualTxSchema = z.object({
  storeId: z.string().min(1),
  label: z.string().trim().min(1, "Descreva o lançamento."),
  category: z.string().min(1, "Escolha a categoria."),
  amount: z.number().int().positive("Valor deve ser maior que zero."),
  direction: z.enum(["in", "out"]),
  date: z.iso.datetime({ offset: true }),
  note: z.string().trim().max(500).optional(),
  competence: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Competência inválida.").optional(),
  pending: z.boolean().optional(),
  payMethod: z.enum(PAY_METHODS).optional(),
});

const dateSchema = z.iso.datetime({ offset: true });

export type ManualTxFormInput = z.input<typeof manualTxSchema>;

/** Category must be one of the store's own, for the lançamento's direction. */
async function assertCategory(
  storeId: string,
  category: string,
  direction: "in" | "out",
  unchangedFrom?: string,
) {
  if (unchangedFrom !== undefined && category === unchangedFrom) return; // legacy key left as is
  const { categories } = await getFinanceSettings(storeId);
  if (!categories.some((c) => c.id === category && c.direction === direction)) {
    throw new Error("Categoria inválida.");
  }
}

async function run(fn: () => Promise<void>): Promise<ActionResult> {
  try {
    await fn();
    return { ok: true };
  } catch (err) {
    if (err instanceof z.ZodError) {
      return { ok: false, error: err.issues[0]?.message ?? "Dados inválidos." };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Algo deu errado.",
    };
  }
}

export async function createManualTxAction(
  input: ManualTxFormInput,
): Promise<ActionResult> {
  return run(async () => {
    const { storeId, ...data } = manualTxSchema.parse(input);
    const user = await requireAccess(storeId, "financeiro");
    await assertCategory(storeId, data.category, data.direction);
    await createManualTx(storeId, data, user.name);
    revalidatePath(`/painel/${storeId}/financeiro`);
    revalidatePath(`/painel/${storeId}/financeiro/movimentacoes`);
    revalidatePath(`/painel/${storeId}`);
  });
}

export async function updateManualTxAction(
  txId: string,
  input: ManualTxFormInput,
): Promise<ActionResult> {
  return run(async () => {
    const { storeId, ...data } = manualTxSchema.parse(input);
    await requireAccess(storeId, "financeiro");
    await assertCategory(storeId, data.category, data.direction, await getTxCategory(storeId, txId));
    await updateManualTx(storeId, txId, data);
    revalidatePath(`/painel/${storeId}/financeiro`);
    revalidatePath(`/painel/${storeId}/financeiro/movimentacoes`);
    revalidatePath(`/painel/${storeId}`);
  });
}

export async function deleteManualTxAction(
  storeId: string,
  txId: string,
): Promise<ActionResult> {
  return run(async () => {
    await requireAccess(storeId, "financeiro");
    await deleteManualTx(storeId, txId);
    revalidatePath(`/painel/${storeId}/financeiro`);
    revalidatePath(`/painel/${storeId}/financeiro/movimentacoes`);
    revalidatePath(`/painel/${storeId}`);
  });
}

function revalidateFinance(storeId: string) {
  revalidatePath(`/painel/${storeId}/financeiro`);
  revalidatePath(`/painel/${storeId}/financeiro/movimentacoes`);
  revalidatePath(`/painel/${storeId}`);
}

/** "Marcar como pago/recebido" on a conta a pagar/receber. */
export async function settleTxAction(
  storeId: string,
  txId: string,
  input: { date: string; payMethod?: PayMethod },
): Promise<ActionResult> {
  return run(async () => {
    await requireAccess(storeId, "financeiro");
    const date = dateSchema.parse(input.date);
    const payMethod = input.payMethod ? z.enum(PAY_METHODS).parse(input.payMethod) : undefined;
    await settleTx(storeId, txId, { date, payMethod });
    revalidateFinance(storeId);
  });
}

/** "Ajustar data" on a commission payout or a legacy stock row. */
export async function updateLinkedTxDateAction(
  storeId: string,
  txId: string,
  date: string,
): Promise<ActionResult> {
  return run(async () => {
    await requireAccess(storeId, "financeiro");
    await updateLinkedTxDate(storeId, txId, dateSchema.parse(date));
    revalidateFinance(storeId);
  });
}
