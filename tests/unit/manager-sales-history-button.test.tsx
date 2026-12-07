// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { TransactionDetailsButton } from "@/components/receptionist/pos/TransactionWorkspace";

const receiptLookup = vi.fn(async (saleId: string) => ({ ok: true as const, receipt: {
  id: saleId, checkout_id: "RCPT-REFUND", created_at: "2026-10-01T08:00:00Z", subtotal: 125, total: 125,
  payment_method: "card" as const, cash_amount: 0, card_amount: 125, refunded_amount: 25, version: 1,
  payment_provider: null, customer: { full_name: "Test Customer", phone_display: "082 000 0000" }, items: [],
  events: [{ id: "event-1", kind: "refund", reason: "Test refund", actor_name: "Test Manager",
    created_at: "2026-10-02T08:00:00Z", before_payment: { method: "card" as const, cashAmount: 0, cardAmount: 125 },
    after_payment: { method: "card" as const, cashAmount: 0, cardAmount: 100 }, amount: 25 }]
} }));
vi.mock("@/app/dashboard/receptionist/transactions", () => ({
  getPOSReceiptAction: (saleId: string) => receiptLookup(saleId),
  searchPOSTransactionsAction: vi.fn(), amendPOSTransactionAction: vi.fn()
}));

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
});

describe("Sales Overview history action", () => {
  it("uses the red button and opens the existing authorised receipt viewer", async () => {
    render(<TransactionDetailsButton saleId="sale-a" variant="danger" />);
    const button = screen.getByRole("button", { name: "View payment, refunds and audit history" });
    expect(button.className).toContain("bg-red-600");
    expect(button.className).toContain("text-white");
    expect(button.className).toContain("focus-visible:outline");
    fireEvent.click(button);
    await waitFor(() => expect(receiptLookup).toHaveBeenCalledWith("sale-a"));
    await screen.findByText("Test Customer");
    expect(screen.getByText(/Test Manager/)).toBeTruthy();
  });
});
