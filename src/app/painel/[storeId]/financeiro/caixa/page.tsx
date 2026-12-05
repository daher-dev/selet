import { requireAccess } from "@/lib/access";
import { getCashDay, listCashClosings } from "@/data/cash-closings";
import { todayDateInput } from "../finance-shared";
import { CaixaClient } from "./caixa-client";

export default async function CaixaPage({
  params,
  searchParams,
}: {
  params: Promise<{ storeId: string }>;
  searchParams: Promise<{ dia?: string }>;
}) {
  const { storeId } = await params;
  const { dia } = await searchParams;
  await requireAccess(storeId, "financeiro");

  const today = todayDateInput();
  const day = dia && /^\d{4}-\d{2}-\d{2}$/.test(dia) && dia <= today ? dia : today;
  const [cashDay, history] = await Promise.all([getCashDay(storeId, day), listCashClosings(storeId)]);

  return <CaixaClient storeId={storeId} today={today} cashDay={cashDay} history={history} />;
}
