// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { buildSupplyReport, parseSupplyFilters } from "@/lib/manager/supply-report-model";
import { supplySource } from "@/tests/fixtures/supply-report";
import type { SupplyOverviewResult } from "@/lib/manager/supply-overview";

const refresh = vi.fn();
vi.mock("@/app/dashboard/manager/suppliers/actions", () => ({ refreshSupplyOverview: (...args: unknown[]) => refresh(...args) }));
import { SupplyManagementOverview } from "@/components/manager/SupplyManagementOverview";

const report = buildSupplyReport(supplySource, parseSupplyFilters({ month: "all" }));
const initialResult: SupplyOverviewResult = {
  filters: { period: "all", supplier: "all", recordedBy: "all", category: "all", page: 1 },
  transactions: report.transactions, total: 14, totalPages: 2,
  suppliers: report.suppliers.map(({ id, name }) => ({ id, name })), recorders: report.recorders,
};
afterEach(() => { cleanup(); refresh.mockReset(); });

describe("supply management overview", () => {
  it("shows only the date and time in compact transaction rows", () => {
    render(<SupplyManagementOverview initialResult={initialResult} onViewSupplier={vi.fn()} />);
    const row = screen.getAllByRole("button", { name: /^Expand supply/ })[0];
    const transaction = initialResult.transactions[0];
    const dateCell = row.querySelector(":scope > span:first-child");
    expect(dateCell?.textContent).toContain(transaction.dateTime);
    expect(dateCell?.textContent).not.toContain(transaction.reference);
    expect(row.className).toContain("min-h-12");
    expect(row.className).toContain("md:grid-cols-3");
    expect(row.className).toContain("[&>span]:lg:py-1.5");
  });

  it("puts filters in heading cells and preserves full expanded product details", () => {
    const viewProfile = vi.fn();
    render(<SupplyManagementOverview initialResult={initialResult} onViewSupplier={viewProfile} />);
    const table = screen.getByRole("region", { name: "Supply transactions" });
    expect(within(table).getAllByRole("button", { name: /^Filter / })).toHaveLength(4);
    for (const [heading, selection] of [["Date & Time", "All History"], ["Supplier", "All Suppliers"],
      ["Recorded By", "All Managers"], ["Category", "All Categories"]]) {
      expect(within(table).getByRole("button", { name: `Filter ${heading}: ${selection}` })).toBeTruthy();
    }
    expect(screen.queryByRole("region", { name: "Supply history filters" })).toBeNull();
    const expand = within(table).getAllByRole("button", { name: /^Expand supply/ })[0];
    fireEvent.click(expand);
    const details = document.getElementById(expand.getAttribute("aria-controls")!);
    expect(details).toBeTruthy();
    expect(within(details!).getByRole("columnheader", { name: "Total Cost" })).toBeTruthy();
    expect(details!.querySelector("tfoot")).toBeNull();
  });

  it("combines heading filters, resets the page and closes the menu", async () => {
    refresh.mockImplementation(async (filters) => ({ ok: true, result: { ...initialResult, filters, total: 0, transactions: [], totalPages: 1 } }));
    render(<SupplyManagementOverview initialResult={{ ...initialResult, filters: { ...initialResult.filters, page: 2 } }} onViewSupplier={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Filter Date & Time: All History" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "This Week" }));
    expect(refresh).toHaveBeenCalledWith(expect.objectContaining({ period: "week", page: 1 }));
    expect(screen.getByRole("button", { name: "Filter Date & Time: This Week" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Filter Date & Time: This Week" }).textContent).toMatch(/Week [1-6]/);
    expect(screen.queryByRole("menu")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Filter Category: All Categories" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("shows yearly selection and keeps other applied filters when changing categories", async () => {
    refresh.mockImplementation(async (filters) => ({ ok: true, result: { ...initialResult, filters, total: 2, totalPages: 1 } }));
    render(<SupplyManagementOverview initialResult={initialResult} onViewSupplier={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Filter Date & Time: All History" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "This Year" }));
    expect(screen.getByRole("button", { name: "Filter Date & Time: This Year" }).textContent).toContain(new Intl.DateTimeFormat("en-US", { year: "numeric", timeZone: "Africa/Johannesburg" }).format(new Date()));
    await waitFor(() => expect(screen.getByText("2 transactions")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Filter Category: All Categories" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Flower" }));
    expect(refresh).toHaveBeenLastCalledWith(expect.objectContaining({ period: "year", category: "Flower", page: 1 }));
    expect(screen.getByRole("button", { name: "Filter Category: Flower" })).toBeTruthy();
  });

  it("shows database supplied names with complete-name tooltips", () => {
    const supplier = initialResult.suppliers[0];
    const recorder = initialResult.recorders[0];
    render(<SupplyManagementOverview initialResult={{ ...initialResult,
      filters: { ...initialResult.filters, supplier: supplier.id, recordedBy: recorder.id } }} onViewSupplier={vi.fn()} />);
    expect(screen.getByRole("button", { name: `Filter Supplier: ${supplier.name}` })).toBeTruthy();
    expect(screen.getByRole("button", { name: `Filter Recorded By: ${recorder.name}` })).toBeTruthy();
    expect(within(screen.getByRole("button", { name: `Filter Supplier: ${supplier.name}` })).getByTitle(supplier.name)).toBeTruthy();
    expect(within(screen.getByRole("button", { name: `Filter Recorded By: ${recorder.name}` })).getByTitle(recorder.name)).toBeTruthy();
    expect(within(screen.getByRole("button", { name: `Filter Supplier: ${supplier.name}` })).getByTitle(supplier.name).className).toContain("border-[#a6f57d]");
    expect(within(screen.getByRole("button", { name: "Filter Category: All Categories" })).getByTitle("All Categories").className).toContain("bg-[#173b25]");
  });

  it("shows the current month detail only for the monthly date filter", () => {
    render(<SupplyManagementOverview initialResult={initialResult} onViewSupplier={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Filter Date & Time: All History" }).textContent).not.toMatch(/Week \d|\b20\d\d\b/);
    cleanup();
    render(<SupplyManagementOverview initialResult={{ ...initialResult, filters: { ...initialResult.filters, period: "month" } }} onViewSupplier={vi.fn()} />);
    const month = new Intl.DateTimeFormat("en-ZA", { month: "short", timeZone: "Africa/Johannesburg" }).format(new Date());
    expect(screen.getByRole("button", { name: "Filter Date & Time: This Month" }).textContent).toContain(month);
  });
});
