// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { createManualTxAction } from "@/actions/finance";
import type { FinanceTx } from "@/lib/types";
import { ManualTxSheet } from "./manual-tx-sheet";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: React.PropsWithChildren<{ href: string }>) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("@/actions/finance", () => ({
  createManualTxAction: vi.fn().mockResolvedValue({ ok: true }),
  updateManualTxAction: vi.fn().mockResolvedValue({ ok: true }),
  deleteManualTxAction: vi.fn().mockResolvedValue({ ok: true }),
  updateLinkedTxDateAction: vi.fn().mockResolvedValue({ ok: true }),
}));

function financeTx(overrides: Partial<FinanceTx>): FinanceTx {
  return {
    id: "tx-1",
    label: "Aluguel · Vila Velha",
    category: "aluguel",
    amount: 420000,
    direction: "out",
    source: "manual",
    date: "2026-07-25T12:00:00.000Z",
    ...overrides,
  };
}

describe("ManualTxSheet", () => {
  it("create mode: no editingTx → 'Novo lançamento', no Excluir", () => {
    render(<ManualTxSheet storeId="s1" open onOpenChange={() => {}} />);
    expect(screen.getByText("Novo lançamento")).toBeInTheDocument();
    expect(screen.queryByText("Excluir")).not.toBeInTheDocument();
    expect(screen.getByText("Cancelar")).toBeInTheDocument();
    expect(screen.getByText("Salvar")).toBeInTheDocument();
  });

  it("edit mode: manual source → 'Editar lançamento', shows author, has Excluir", () => {
    const tx = financeTx({ createdBy: "Júlia" });
    render(
      <ManualTxSheet storeId="s1" open editingTx={tx} onOpenChange={() => {}} />,
    );
    expect(screen.getByText("Editar lançamento")).toBeInTheDocument();
    expect(screen.getByText(/Avulso · criado em/)).toHaveTextContent("por Júlia");
    expect(screen.getByText("Excluir")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Aluguel · Vila Velha")).toBeInTheDocument();
  });

  it("edit mode: gracefully omits the author clause when createdBy is absent", () => {
    const tx = financeTx({ createdBy: undefined });
    render(
      <ManualTxSheet storeId="s1" open editingTx={tx} onOpenChange={() => {}} />,
    );
    expect(screen.getByText(/Avulso · criado em/)).not.toHaveTextContent("por");
  });

  it("read-only mode: order source → 'Lançamento vinculado', Origem links to the order, no Salvar/Excluir", () => {
    const tx = financeTx({
      id: "order-o1",
      source: "order",
      orderId: "orderXYZ123",
      direction: "in",
      label: "Pedido #XYZ1 · Ana Beatriz",
    });
    render(
      <ManualTxSheet storeId="s1" open editingTx={tx} onOpenChange={() => {}} />,
    );
    expect(screen.getByText("Lançamento vinculado")).toBeInTheDocument();
    expect(screen.getByText("Gerado automaticamente · somente leitura")).toBeInTheDocument();
    expect(screen.queryByText("Salvar")).not.toBeInTheDocument();
    expect(screen.queryByText("Excluir")).not.toBeInTheDocument();
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "/painel/s1/pedidos?order=orderXYZ123");
  });

  it("read-only mode: stock source → Origem links to the stock item using the resolved name", () => {
    const tx = financeTx({
      id: "stock-s1",
      source: "stock",
      stockItemId: "item-9",
      label: "Compra · Shake Morango 550g",
    });
    render(
      <ManualTxSheet
        storeId="s1"
        open
        editingTx={tx}
        stockItemNames={{ "item-9": "Shake Morango 550g" }}
        onOpenChange={() => {}}
      />,
    );
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "/painel/s1/estoque?item=item-9");
    expect(link).toHaveTextContent("Shake Morango 550g");
  });

  it("read-only mode: a stock tx whose item id can't be resolved shows a non-link fallback", () => {
    const tx = financeTx({ id: "stock-s2", source: "stock", stockItemId: undefined });
    render(
      <ManualTxSheet storeId="s1" open editingTx={tx} onOpenChange={() => {}} />,
    );
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByText("Item removido")).toBeInTheDocument();
  });

  it("pending entry: Data becomes Vencimento and the action gets pending, competência and forma", async () => {
    const tx = financeTx({ date: "2026-08-10T12:00:00.000Z", competence: "2026-07" });
    render(<ManualTxSheet storeId="s1" open editingTx={null} onOpenChange={() => {}} />);
    fireEvent.change(screen.getByLabelText("Descrição"), { target: { value: "Contador" } });
    fireEvent.change(screen.getByLabelText("Valor"), { target: { value: "450,00" } });
    fireEvent.click(screen.getByRole("button", { name: "Pendente" }));
    expect(screen.getByLabelText("Vencimento")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Vencimento"), { target: { value: tx.date.slice(0, 10) } });
    fireEvent.click(screen.getByRole("button", { name: "Pix" }));
    await act(async () => {
      fireEvent.click(screen.getByText("Salvar"));
    });
    expect(createManualTxAction).toHaveBeenCalledWith(
      expect.objectContaining({ pending: true, payMethod: "pix", competence: undefined }),
    );
  });

  it("commission payout: only the date is editable", () => {
    const tx = financeTx({ id: "commission-p1", source: "commission", commissionMonth: "2026-07" });
    render(<ManualTxSheet storeId="s1" open editingTx={tx} onOpenChange={() => {}} />);
    expect(screen.getByText("Gerado automaticamente · só a data muda aqui")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Ajustar data"));
    expect(screen.getByText("Salvar data")).toBeInTheDocument();
    expect(screen.queryByText("Excluir")).not.toBeInTheDocument();
  });
});
