// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { supplier } from "@/tests/fixtures/supplier-history";

const mocks = vi.hoisted(() => ({ remove: vi.fn(), save: vi.fn() }));
vi.mock("@/app/dashboard/manager/suppliers/actions", () => ({
  deleteSupplierAction: mocks.remove, saveSupplierAction: mocks.save,
  loadManagerSupplierProfile: vi.fn(), loadSupplierCustomerPurchasesAction: vi.fn(),
  recordConsignmentPaymentAction: vi.fn(), refreshManagerSupplyReport: vi.fn()
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import { SupplierEditor } from "@/components/manager/SupplierManagement";

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("supplier deletion confirmation", () => {
  it("centres a separate confirmation, wraps long names, and cancels without deleting", () => {
    const longName = "Very Long Supplier Name ".repeat(10);
    render(<SupplierEditor supplier={supplier("supplier-1", longName)} onClose={vi.fn()} onSaved={vi.fn()} />);
    expect(screen.getByLabelText(/Supplier Name/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Delete Supplier" }));
    const dialog = screen.getByRole("alertdialog", { name: "Delete Supplier" });
    expect(dialog.parentElement).toBe(document.body);
    expect(within(dialog).getByText(new RegExp(longName.trim().slice(0, 25)))).toBeTruthy();
    expect(dialog.textContent).toContain("Historical supply records and completed transactions will be preserved.");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it("shows an outstanding balance error and reports success only after deletion", async () => {
    const onDeleted = vi.fn();
    mocks.remove.mockResolvedValueOnce({ ok: false, message: "Settle outstanding consignment payments or credits before deleting this supplier." })
      .mockResolvedValueOnce({ ok: true, message: "Supplier deleted. Historical records were preserved." });
    render(<SupplierEditor supplier={supplier("supplier-1", "BudHouse")} onClose={vi.fn()} onSaved={vi.fn()} onDeleted={onDeleted} />);
    fireEvent.click(screen.getByRole("button", { name: "Delete Supplier" }));
    const dialog = screen.getByRole("alertdialog", { name: "Delete Supplier" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete Supplier" }));
    await waitFor(() => expect(within(dialog).getByRole("alert").textContent).toContain("outstanding consignment"));
    expect(onDeleted).not.toHaveBeenCalled();
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Delete Supplier" }).hasAttribute("disabled")).toBe(false));
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete Supplier" }));
    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith("Supplier deleted. Historical records were preserved."));
    expect(mocks.remove).toHaveBeenCalledTimes(2);
  });
});
