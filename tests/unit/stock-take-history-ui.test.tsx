// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { StockTakeHistoryResult } from "@/lib/manager/stock-take-history";

const mocks = vi.hoisted(() => ({ search: vi.fn() }));
vi.mock("@/app/dashboard/manager/inventory/history/actions", () => ({
  searchStockTakeHistoryAction: mocks.search
}));

import { StockTakeHistoryPage, calendarPeriod } from "@/components/manager/StockTakeHistoryPage";

const row = {
  id: "entry-1", session_id: "session-1", product_id: "product-1", product_name_snapshot: "Golden Flower",
  product_image_snapshot: null, category_snapshot: "Flower", subcategory_snapshot: null, cultivation_type_snapshot: null, package_size_grams_snapshot: 2.5,
  unit_snapshot: "units" as const, location: "bank" as const, previous_quantity: 5,
  counted_quantity: 3, difference: -2, discrepancy_reason: null, notes: null,
  loss_value: 40, completed_at: "2026-11-25T10:00:00Z", reference: "ST-20261125-12345678",
  actor_id: "actor-1", actor_name_snapshot: "Manager One", session_reason: null, session_notes: null
};
const result: StockTakeHistoryResult = { rows: [row], page: 1, pageSize: 25, summary: {
  total_stock_takes: 1, products_counted: 1, stock_losses: 1, stock_gains: 0,
  accurate_counts: 0, inventory_loss_value: 40, unknown_cost_losses: 0,
  last_stock_take: "2026-11-25T10:00:00Z"
} };
const options = {
  categories: ["Flower", "Edibles"], packaging: [2.5], actors: [{ id: "actor-1", name: "Manager One" }], reasons: [],
  products: [
    { name: "Golden Flower", category: "Flower", subcategory: "Sativa", cultivationType: "Indoor", count: 1 },
    { name: "Old Edible", category: "Edibles", subcategory: "Gummies", cultivationType: null, count: 1 }
  ]
};

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("stock taking history", () => {
  it("uses Johannesburg calendar boundaries for the week, month and year", () => {
    const localSaturday = new Date("2026-11-27T23:30:00Z");
    expect(calendarPeriod("week", localSaturday)).toEqual({ startDate: "2026-11-23", endDate: "2026-11-29" });
    expect(calendarPeriod("month", localSaturday)).toEqual({ startDate: "2026-11-01", endDate: "2026-11-30" });
    expect(calendarPeriod("year", localSaturday)).toEqual({ startDate: "2026-01-01", endDate: "2026-12-31" });
    expect(calendarPeriod("month", new Date("2026-12-31T23:30:00Z"))).toEqual({ startDate: "2027-01-01", endDate: "2027-01-31" });
  });
  it("shows historical snapshots and opens a focused reason preview from the only action", () => {
    render(<StockTakeHistoryPage initialResult={result} options={options} />);
    const table = screen.getByRole("table");
    expect(table.textContent).toContain("Golden Flower");
    expect(table.textContent).toContain("2.5g");
    expect(table.textContent).toContain("-2 units");
    expect(screen.queryByRole("region", { name: "Stock taking summary" })).toBeNull();
    expect(screen.queryByText("Inventory Loss Value")).toBeNull();
    const actions = within(table).getByRole("columnheader", { name: "Actions" });
    expect(actions.className).toContain("text-center");
    expect(actions.className).toContain("w-[145px]");
    const record = within(table).getByRole("row", { name: /Golden Flower/ });
    const buttons = within(record).getAllByRole("button");
    expect(buttons).toHaveLength(1);
    expect(buttons[0].textContent).toBe("View Reason");
    expect(buttons[0].className).toContain("bg-emerald-600");
    expect(buttons[0].querySelector(".lucide-file-text")).toBeTruthy();
    expect(within(record).queryByRole("button", { name: "View Details" })).toBeNull();
    buttons[0].focus();
    fireEvent.click(buttons[0]);
    const reason = screen.getByRole("dialog", { name: /stock taking reason/i });
    expect(document.activeElement).toBe(within(reason).getByRole("button", { name: "Close reason" }));
    expect(within(reason).getByRole("img", { name: "Golden Flower" }).getAttribute("src")).toBe("/placeholder-images/Flower.png");
    expect(within(reason).getByText("No reason was recorded for this stock count.")).toBeTruthy();
    expect(within(reason).queryByText("Counted by")).toBeNull();
    expect(within(reason).getByRole("region", { name: "Stock Count Summary" })).toBeTruthy();
    expect(within(reason).getByText("5 units")).toBeTruthy();
    expect(within(reason).getByText("3 units")).toBeTruthy();
    expect(within(reason).getByText("−2 units")).toBeTruthy();
    expect(within(reason).getByText("Loss")).toBeTruthy();
    expect(within(reason).getByRole("region", { name: "Reason for Loss" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close reason" }));
    expect(screen.queryByRole("dialog", { name: /stock taking reason/i })).toBeNull();
    expect(document.activeElement).toBe(buttons[0]);
  });

  it("shows the historical reason and product image snapshot without empty fields", () => {
    render(<StockTakeHistoryPage initialResult={{ ...result, rows: [{ ...row, reference: "ST-LEGACY-001", product_image_snapshot: "/products/golden-flower.png", discrepancy_reason: "Bad Count" }] }} options={options} />);
    fireEvent.click(screen.getByRole("button", { name: "View Reason" }));
    const dialog = screen.getByRole("dialog", { name: /stock taking reason/i });
    expect(within(dialog).getByRole("img", { name: "Golden Flower" }).getAttribute("src")).toBe("/products/golden-flower.png");
    expect(within(dialog).getByText("Bad Count")).toBeTruthy();
    expect(within(dialog).queryByText("Historical reason")).toBeNull();
    expect(within(dialog).queryByText("No reason was recorded for this stock count.")).toBeNull();
  });

  it.each([
    ["Indoor", "/images/flower-placeholders/indoor.png"],
    ["Greenhouse", "/images/flower-placeholders/greenhouse.png"],
    ["Outdoor", "/images/flower-placeholders/outdoor.png"]
  ])("uses the %s image and recorded classification badges", (cultivation, image) => {
    render(<StockTakeHistoryPage initialResult={{ ...result, rows: [{ ...row, subcategory_snapshot: "Sativa", cultivation_type_snapshot: cultivation, package_size_grams_snapshot: null }] }} options={options} />);
    fireEvent.click(screen.getByRole("button", { name: "View Reason" }));
    const dialog = screen.getByRole("dialog", { name: /stock taking reason/i });
    expect(within(dialog).getByRole("img", { name: "Golden Flower" }).getAttribute("src")).toBe(image);
    for (const badge of ["Category: Flower", "Strain type: Sativa", `Cultivation type: ${cultivation}`, "Packaging: Loose grams"]) {
      expect(within(dialog).getByLabelText(badge)).toBeTruthy();
    }
  });

  it("uses an uploaded product image and omits classifications that do not apply", () => {
    render(<StockTakeHistoryPage initialResult={{ ...result, rows: [{ ...row, category_snapshot: "Edibles", subcategory_snapshot: "Gummies", cultivation_type_snapshot: null, product_image_snapshot: "/products/uploaded.png", package_size_grams_snapshot: null }] }} options={options} />);
    fireEvent.click(screen.getByRole("button", { name: "View Reason" }));
    const dialog = screen.getByRole("dialog", { name: /stock taking reason/i });
    expect(within(dialog).getByRole("img", { name: "Golden Flower" }).getAttribute("src")).toBe("/products/uploaded.png");
    expect(within(dialog).getByLabelText("Category: Edibles")).toBeTruthy();
    expect(within(dialog).queryByLabelText(/Strain type:|Cultivation type:|Packaging:/)).toBeNull();
  });

  it("uses the existing Pre-Roll cultivation and edible subtype placeholders", () => {
    const variants = [
      { category_snapshot: "Pre-Rolls", subcategory_snapshot: "Hybrid", cultivation_type_snapshot: "Outdoor", image: "/images/product-placeholders/pre-rolls/preroll-outdoor.png" },
      { category_snapshot: "Edibles", subcategory_snapshot: "Gummies", cultivation_type_snapshot: null, image: "/placeholder-images/gummies.png" }
    ];
    for (const variant of variants) {
      const view = render(<StockTakeHistoryPage initialResult={{ ...result, rows: [{ ...row, ...variant, product_image_snapshot: null }] }} options={options} />);
      fireEvent.click(screen.getByRole("button", { name: "View Reason" }));
      const dialog = screen.getByRole("dialog", { name: /stock taking reason/i });
      expect(within(dialog).getByRole("img", { name: "Golden Flower" }).getAttribute("src")).toBe(variant.image);
      if (variant.category_snapshot === "Pre-Rolls") {
        expect(within(dialog).getByLabelText("Strain type: Hybrid")).toBeTruthy();
        expect(within(dialog).getByLabelText("Cultivation type: Outdoor")).toBeTruthy();
      } else {
        expect(within(dialog).queryByLabelText(/Strain type:|Cultivation type:/)).toBeNull();
      }
      view.unmount();
    }
  });

  it("keeps all recorded purpose, discrepancy and notes in one reason section", () => {
    render(<StockTakeHistoryPage initialResult={{ ...result, rows: [{ ...row, session_reason: "Routine audit", discrepancy_reason: "Damaged package", notes: "Long count note", session_notes: "Manager review" }] }} options={options} />);
    fireEvent.click(screen.getByRole("button", { name: "View Reason" }));
    const dialog = screen.getByRole("dialog", { name: /stock taking reason/i });
    for (const value of ["Routine audit", "Damaged package", "Long count note", "Manager review"]) {
      expect(within(dialog).getByText(value)).toBeTruthy();
    }
    expect(within(dialog).getByRole("region", { name: "Reason for Loss" })).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: /stock taking reason/i })).toBeNull();
  });

  it.each([
    { difference: -18, previous_quantity: 48, counted_quantity: 30, heading: "Reason for Loss", status: "Loss", differenceText: "−18g", reason: "Bad Count", icon: ".lucide-arrow-down-right" },
    { difference: 5, previous_quantity: 30, counted_quantity: 35, heading: "Reason for Gain", status: "Gain", differenceText: "+5g", reason: "Found stock", icon: ".lucide-arrow-up-right" },
    { difference: 0, previous_quantity: 30, counted_quantity: 30, heading: "Recorded Reason", status: "Balanced", differenceText: "0g", reason: "Accurate stock count", icon: ".lucide-check" }
  ])("shows the historical $status summary and reason", ({ difference, previous_quantity, counted_quantity, heading, status, differenceText, reason, icon }) => {
    render(<StockTakeHistoryPage initialResult={{ ...result, rows: [{ ...row, unit_snapshot: "grams", package_size_grams_snapshot: null, previous_quantity, counted_quantity, difference, discrepancy_reason: difference === 0 ? null : reason, session_reason: difference === 0 ? reason : null }] }} options={options} />);
    fireEvent.click(screen.getByRole("button", { name: "View Reason" }));
    const dialog = screen.getByRole("dialog", { name: "Stock Taking Reason" });
    const summary = within(dialog).getByRole("region", { name: "Stock Count Summary" });
    expect(within(summary).getAllByText(`${previous_quantity}g`)).toHaveLength(previous_quantity === counted_quantity ? 2 : 1);
    expect(within(summary).getAllByText(`${counted_quantity}g`)).toHaveLength(previous_quantity === counted_quantity ? 2 : 1);
    expect(within(summary).getByText(differenceText)).toBeTruthy();
    expect(within(summary).getByText(status).querySelector(icon)).toBeTruthy();
    expect(within(dialog).getByRole("region", { name: heading })).toBeTruthy();
    expect(within(dialog).getByText(difference === 0 ? "No reason required — stock count was accurate." : reason)).toBeTruthy();
  });

  it("passes combined filters to the server without navigating", async () => {
    mocks.search.mockResolvedValue({ ok: true, result });
    render(<StockTakeHistoryPage initialResult={result} options={options} />);
    fireEvent.click(screen.getByRole("button", { name: "Location filter" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Location options" })).getByRole("button", { name: "Bank" }));
    fireEvent.click(screen.getByRole("button", { name: "Status filter" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Status options" })).getByRole("button", { name: "Loss" }));
    await waitFor(() => expect(mocks.search).toHaveBeenCalledWith(expect.objectContaining({ location: "bank", status: "loss", page: 1, pageSize: 25 })));
    expect(screen.getByRole("button", { name: "Location filter" }).textContent).toContain("Bank");
    expect(screen.getByRole("button", { name: "Status filter" }).textContent).toContain("Loss");
    expect(screen.getByRole("table").textContent).toContain("Golden Flower");
  });

  it("combines product navigation with header filters and resets pagination", async () => {
    mocks.search.mockResolvedValue({ ok: true, result });
    render(<StockTakeHistoryPage initialResult={result} options={options} />);
    expect(screen.queryByRole("button", { name: "All Products" })).toBeNull();
    for (const name of ["Flower", "Pre-Rolls", "Edibles", "Accessories", "Vape Cartridges", "Disposable Vapes", "Concentrates", "Beverages"]) {
      expect(screen.getByRole("button", { name })).toBeTruthy();
    }
    for (const name of ["Sativa", "Indica", "Hybrid", "Indoor", "Greenhouse", "Outdoor"]) {
      expect(screen.getByRole("button", { name: new RegExp(`^${name}`) })).toBeTruthy();
    }
    expect(screen.queryByRole("button", { name: "Category filter" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Location filter" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Location options" })).getByRole("button", { name: "Bank" }));
    fireEvent.click(screen.getByRole("button", { name: /^Flower/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Hybrid/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Outdoor/ }));
    await waitFor(() => expect(mocks.search).toHaveBeenCalledWith(expect.objectContaining({ category: "Flower", subcategory: "Hybrid", cultivationType: "Outdoor", location: "bank", page: 1 })));
    expect(screen.getByRole("button", { name: "Product filter" }).textContent).toContain("All Products");
    fireEvent.click(screen.getByRole("button", { name: "Reset Filters" }));
    await waitFor(() => expect(mocks.search).toHaveBeenCalledWith(expect.objectContaining({ category: "Flower", subcategory: "Sativa", cultivationType: "Indoor", location: "", page: 1 })));
  });
});
