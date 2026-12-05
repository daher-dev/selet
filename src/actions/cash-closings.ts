"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAccess } from "@/lib/access";
import { closeCashDay } from "@/data/cash-closings";
import type { ActionResult } from "./products";

const centavos = z.number().int().min(-1_000_000_000).max(1_000_000_000); // PIX/Cartão can net negative
const closeSchema = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida."),
  opening: centavos,
  counted: z.object({ pix: centavos, cartao: centavos, dinheiro: centavos }),
  note: z.string().trim().max(500).optional(),
});

export async function closeCashDayAction(
  storeId: string,
  input: z.input<typeof closeSchema>,
): Promise<ActionResult> {
  try {
    const data = closeSchema.parse(input);
    const user = await requireAccess(storeId, "financeiro");
    await closeCashDay(storeId, data, user.name);
    revalidatePath(`/painel/${storeId}/financeiro/caixa`);
    return { ok: true };
  } catch (err) {
    if (err instanceof z.ZodError) {
      return { ok: false, error: err.issues[0]?.message ?? "Dados inválidos." };
    }
    return { ok: false, error: err instanceof Error ? err.message : "Algo deu errado." };
  }
}
