// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { SupplierOverview, SupplierSoldRow } from "@/lib/manager/supplier-dashboard";
import { buildSupplyReport, parseSupplyFilters } from "@/lib/manager/supply-report-model";
import { supplySource } from "@/tests/fixtures/supply-report";

const mocks = vi.hoisted(() => ({ directory: vi.fn(), tab: vi.fn(), payment: vi.fn(), openSales: vi.fn(), salePayments: vi.fn(), profile: vi.fn(), share: vi.fn() }));
vi.mock("@/app/dashboard/manager/suppliers/management-actions", () => ({
  searchSupplierDirectoryAction: mocks.directory,
  loadSupplierTabAction: mocks.tab,
  recordSupplierSalesPaymentAction: mocks.payment,
  loadSupplierOutstandingSalesAction: mocks.openSales,
  loadSupplierSalePaymentsAction: mocks.salePayments,
  loadSupplierCustomerShareAction: mocks.share
}));
vi.mock("@/app/dashboard/manager/suppliers/actions", () => ({ loadManagerSupplierProfile: mocks.profile }));
vi.mock("@/components/manager/SupplierManagement", () => ({ SupplierEditor: () => null }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import { SupplierDirectory } from "@/components/manager/SupplierDirectory";
import { SupplierDashboard } from "@/components/manager/SupplierDashboard";

const overview: SupplierOverview = {
  supplier: { id: "supplier-1", name: "BudHouse", phone: "0123456789",
    email: "bud@example.com", contact_person: "Kea", status: "active" },
  received: { grams: 0, packages: 10, units: 0 },
  sold: { grams: 0, packages: 1, units: 0 },
  remaining: { grams: 0, packages: 9, units: 0 },
  liabilities: 100, paid: 0, outstanding: 100, credit: 0
};
const sale: SupplierSoldRow = {
  id: "allocation-1", sale_id: "sale-1", sold_at: "2026-11-14T09:00:00Z",
  product_name: "Wedding Cake", image_url: null, category: "Flower",
  package_size_grams: 2.5, unit: "packages", quantity: 1,
  supply_type: "consignment", supplier_unit_cost: 100, selling_price: 150,
  supplier_amount: 100, net_liability: 100, allocated_payment: 0,
  payment_status: "Unpaid", customer_name: "Customer One", customer_phone: null,
  receptionist: "Staff One", refunded_amount: 0
};
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("supplier management pages", () => {
  it("shows compact supplier cards, restores history, and searches suppliers", async () => {
    mocks.directory.mockResolvedValue({ ok: true, result: { rows: [], total: 0 } });
    const report = buildSupplyReport(supplySource, parseSupplyFilters({ month: "all" }));
    const initialReport = { filters: { period: "all" as const, supplier: "all" as const, recordedBy: "all" as const,
      category: "all" as const, page: 1 }, transactions: report.transactions, total: report.summary.transactions,
      totalPages: report.totalPages, suppliers: report.suppliers, recorders: report.recorders };
    render(<SupplierDirectory initialResult={{ rows: [
      { id: "supplier-1", name: "BudHouse", phone: null, email: null,
        status: "active", supply_type: "Both", products_supplied: 3 }
    ], total: 1 }} initialReport={initialReport} canRequestSupply={false} />);
    expect(screen.getByRole("link", { name: /View Supply Management/ }).closest("article")?.textContent).toContain("BudHouse");
    expect(screen.getByRole("link", { name: /View Supply Management/ }).getAttribute("href"))
      .toBe("/dashboard/manager/suppliers/supplier-1");
    expect(screen.queryByText("Amount Owed to Suppliers")).toBeNull();
    expect(screen.queryByText("Consignment Stock Received")).toBeNull();
    expect(screen.getByRole("heading", { name: "Supply Management Overview" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /Expand supply/ })).toHaveLength(4);
    expect(screen.queryByText("Contact Number")).toBeNull();
    expect(screen.queryByText("Products Supplied")).toBeNull();
    fireEvent.change(screen.getByRole("textbox", { name: "Search suppliers" }), { target: { value: "Cape" } });
    await waitFor(() => expect(mocks.directory).toHaveBeenCalledWith(expect.objectContaining({ search: "Cape", page: 1 })));
    await waitFor(() => expect(screen.getByText("No suppliers match these filters.")).toBeTruthy());
  });

  it("records an individual partial payment after review and refreshes KPIs", async () => {
    mocks.tab.mockResolvedValue({ ok: true, result: { rows: [{ ...sale, allocated_payment: 60, payment_status: "Partially Paid" }], total: 1 } });
    mocks.payment.mockResolvedValue({ ok: true, overview: { ...overview, paid: 60, outstanding: 40 } });
    render(<SupplierDashboard supplierId="supplier-1" supplyType="Both" initialOverview={overview}
      options={{ categories: ["Flower"], packaging: [2.5] }} initialTab={{ rows: [sale], total: 1 }} />);
    expect(screen.getByText("Outstanding Consignment Balance").parentElement?.textContent).toContain("100");
    expect(screen.getByRole("table").textContent).toContain("2.5g");
    expect(screen.getByRole("table").textContent).toContain("Unpaid");
    fireEvent.click(screen.getAllByRole("button", { name: "Record Supplier Payment" })[1]);
    const payment = screen.getByRole("dialog", { name: "Individual supplier payment" });
    fireEvent.change(within(payment).getByLabelText("Payment amount (ZAR)"), { target: { value: "60" } });
    expect(payment.textContent).toContain("40");
    fireEvent.click(within(payment).getByRole("button", { name: "Review Payment" }));
    expect(payment.textContent).toContain("Allocate");
    fireEvent.click(within(payment).getByRole("button", { name: "Confirm Supplier Payment" }));
    await waitFor(() => expect(mocks.payment).toHaveBeenCalledWith(expect.objectContaining({
      supplierId: "supplier-1", allocationIds: ["allocation-1"], amount: 60, method: "EFT"
    })));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Individual supplier payment" })).toBeNull());
    expect(screen.getByText("Outstanding Consignment Balance").parentElement?.textContent).toContain("40");
    fireEvent.click(screen.getByRole("button", { name: "Payment History" }));
    await waitFor(() => expect(mocks.tab).toHaveBeenCalledWith("supplier-1", "payments", expect.objectContaining({ page: 1 })));
  });

  it("offers bulk selection and preserves direct purchase sale details", async () => {
    const second = { ...sale, id: "allocation-2", product_name: "Another Product", net_liability: 50 };
    const direct = { ...sale, id: "allocation-3", supply_type: "purchase" as const, payment_status: "Not Applicable" as const };
    mocks.openSales.mockResolvedValue({ ok: true, rows: [sale, second] });
    mocks.tab.mockResolvedValue({ ok: true, result: { rows: [sale, direct], total: 2 } });
    render(<SupplierDashboard supplierId="supplier-1" supplyType="Both" initialOverview={overview}
      options={{ categories: ["Flower"], packaging: [2.5] }} initialTab={{ rows: [sale, direct], total: 2 }} />);
    fireEvent.click(screen.getByRole("button", { name: "View Sale Details" }));
    expect(within(screen.getByRole("dialog", { name: "Supplier record details" })).getByText("Customer One")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close details" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Record Supplier Payment" })[0]);
    await waitFor(() => expect(within(screen.getByRole("dialog", { name: "Bulk supplier payment" })).getByText("2 outstanding sales")).toBeTruthy());
    const payment = screen.getByRole("dialog", { name: "Bulk supplier payment" });
    fireEvent.click(within(payment).getByLabelText("Select all outstanding sales"));
    expect((within(payment).getByLabelText("Payment amount (ZAR)") as HTMLInputElement).value).toBe("150.00");
    fireEvent.click(within(payment).getByRole("button", { name: "Review Payment" }));
    expect(payment.textContent).toContain("Another Product");
  });

  it("opens Customer Share beside Payment History without resetting the selected tab", async () => {
    mocks.tab.mockResolvedValue({ ok: true, result: { rows: [], total: 0 } });
    mocks.share.mockResolvedValue({ ok: true, result: { rows: [
      { customer_id: "customer-1", product_id: "product-1", customer_name: "John Smith", category: "Flower", product_name: "Golden Flower" }
    ], total: 26, categories: ["Flower", "Edibles"], unattributed_count: 2, excluded_partial_count: 1 } });
    render(<SupplierDashboard supplierId="supplier-1" supplyType="Both" initialOverview={overview}
      options={{ categories: ["Flower"], packaging: [2.5] }} initialTab={{ rows: [], total: 0 }} />);
    const sections = screen.getByRole("navigation", { name: "Supplier sections" });
    expect(within(sections).getAllByRole("button").map(button => button.textContent)).toEqual([
      "Stock Sold", "Stock Received", "Remaining Stock", "Payment History", "Customer Share"
    ]);
    fireEvent.click(within(sections).getByRole("button", { name: "Payment History" }));
    fireEvent.click(within(sections).getByRole("button", { name: "Customer Share" }));
    expect(within(sections).getByRole("button", { name: "Payment History" }).getAttribute("aria-current")).toBe("page");
    const dialog = screen.getByRole("dialog", { name: "Customer Share" });
    expect(within(dialog).getByText("BudHouse")).toBeTruthy();
    await waitFor(() => expect(mocks.share).toHaveBeenCalledWith("supplier-1", expect.objectContaining({ page: 1 })));
    expect(within(dialog).getAllByRole("columnheader").map(header => header.textContent)).toEqual([
      "Customer Name & Surname", "Product Category", "Product Name"
    ]);
    expect(within(dialog).getByRole("row", { name: /John Smith/ }).textContent).toContain("Golden Flower");
    expect(within(dialog).getByText(/2 completed sale lines/)).toBeTruthy();
    expect(within(dialog).getByText(/1 partially refunded sale/)).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText("Search customers and products"), { target: { value: "John" } });
    await waitFor(() => expect(mocks.share).toHaveBeenCalledWith("supplier-1", expect.objectContaining({ search: "John", page: 1 })));
    fireEvent.change(within(dialog).getByLabelText("Product category"), { target: { value: "Flower" } });
    fireEvent.change(within(dialog).getByLabelText("Purchase start date"), { target: { value: "2026-11-01" } });
    fireEvent.change(within(dialog).getByLabelText("Purchase end date"), { target: { value: "2026-11-30" } });
    await waitFor(() => expect(mocks.share).toHaveBeenCalledWith("supplier-1", expect.objectContaining({
      search: "John", category: "Flower", startDate: "2026-11-01", endDate: "2026-11-30", page: 1
    })));
    fireEvent.click(within(dialog).getByRole("button", { name: "Next Customer Share page" }));
    await waitFor(() => expect(mocks.share).toHaveBeenCalledWith("supplier-1", expect.objectContaining({ search: "John", page: 2 })));
    fireEvent.click(within(dialog).getByRole("button", { name: "Close Customer Share" }));
    expect(screen.queryByRole("dialog", { name: "Customer Share" })).toBeNull();
    expect(within(sections).getByRole("button", { name: "Payment History" }).getAttribute("aria-current")).toBe("page");
  });
});
