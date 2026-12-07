// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, fireEvent, within } from "@testing-library/react";
import type { ManagerInventoryProduct } from "@/lib/manager/data";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/app/dashboard/manager/actions", () => ({
  archiveProductAction: vi.fn(), updateProductCardAction: vi.fn(), updateProductPosVisibilityAction: vi.fn()
}));
vi.mock("@/components/manager/StockTransferDialog", () => ({
  StockTransferDialog: ({ initialLocation }: { initialLocation: string }) =>
    <div role="dialog">transfer {initialLocation}</div>
}));
vi.mock("@/components/manager/StockCountReviewDialog", () => ({
  StockCountReviewDialog: ({ location, count }: { location: string; count: number }) =>
    <div role="dialog">review {location} {count}</div>
}));
vi.mock("@/components/manager/StockMovementHistoryDialog", () => ({
  StockMovementHistoryDialog: ({ onClose }: { onClose: () => void }) =>
    <div role="dialog" aria-label="Movement History">Movement History<button onClick={onClose}>Close history</button></div>
}));

import { ManagerInventoryBrowser } from "@/components/manager/ManagerInventoryBrowser";

afterEach(cleanup);

const product = { id: "product-a", product_name: "Golden Flower", category: "Flower", subcategory: "Sativa",
  cultivation_type: "Indoor", product_status: "active", price: 140, inventory_stock: { current_quantity: 7, low_stock_threshold: 8 } } as ManagerInventoryProduct;
const noop = vi.fn(async () => ({ ok: true, message: "Saved." }));

describe("manager inventory sections", () => {
  it("previews Bank and reserved-inclusive Floor differences while counting without saving", () => {
    render(<ManagerInventoryBrowser products={[product]} locations={{ "product-a": { bank: 30, floor: 5, reserved: 2, total: 37 } }}
      stockFeaturesEnabled backHref="/dashboard/manager" storeName="Test" updateAction={noop} visibilityAction={noop} archiveAction={noop} />);
    fireEvent.click(screen.getByRole("button", { name: "Stock Taking" }));
    const table = screen.getByRole("table", { name: "Stock taking inventory" });
    expect(within(table).getAllByRole("columnheader").map(header => header.textContent)).toEqual([
      "Product", "Bank", "Floor Available", "Reserved", "Total", "Counted Quantity", "Difference", "Last Counted"
    ]);
    const difference = within(table).getByRole("cell", { name: "Difference for Golden Flower" });
    expect(within(table).getByRole("button", { name: "Count Bank" }).closest("td")?.nextElementSibling).toBe(difference);
    expect(difference.lastElementChild?.textContent).toBe("—");
    fireEvent.click(screen.getByRole("button", { name: "Count Bank" }));
    expect(screen.getByText("Counting Bank").className).toContain("text-emerald-200");
    expect(difference.lastElementChild?.textContent).toBe("-30");
    expect(difference.lastElementChild?.className).toContain("text-red-200");
    const plus = screen.getByRole("button", { name: "Increase bank count for Golden Flower" });
    for (let index = 0; index < 10; index += 1) fireEvent.click(plus);
    expect((screen.getByLabelText("Bank physical count for Golden Flower") as HTMLInputElement).value).toBe("10");
    expect(difference.lastElementChild?.textContent).toBe("-20");
    fireEvent.change(screen.getByLabelText("Bank physical count for Golden Flower"), { target: { value: "30" } });
    expect(difference.lastElementChild?.textContent).toBe("0");
    expect(difference.lastElementChild?.className).toContain("text-emerald-200");
    fireEvent.change(screen.getByLabelText("Bank physical count for Golden Flower"), { target: { value: "32" } });
    expect(difference.lastElementChild?.textContent).toBe("+2");
    expect(difference.lastElementChild?.className).toContain("text-amber-200");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(difference.lastElementChild?.textContent).toBe("—");
    expect(screen.queryByText("Counting Bank")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Count Floor" }));
    expect(screen.getByText("Counting Floor").className).toContain("text-teal-200");
    expect(difference.lastElementChild?.textContent).toBe("-7");
    fireEvent.change(screen.getByLabelText("Floor physical count for Golden Flower"), { target: { value: "5" } });
    expect(difference.lastElementChild?.textContent).toBe("-2");
    fireEvent.change(screen.getByLabelText("Floor physical count for Golden Flower"), { target: { value: "7" } });
    expect(difference.lastElementChild?.textContent).toBe("0");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Count Bank" }));
    expect(difference.lastElementChild?.textContent).toBe("-30");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("fills transfer buttons while keeping unavailable source stock disabled and history accessible", () => {
    const empty = { ...product, id: "empty", product_name: "Empty Flower" } as ManagerInventoryProduct;
    render(<ManagerInventoryBrowser products={[product, empty]} locations={{
      "product-a": { bank: 4, floor: 2, reserved: 1, total: 7 },
      empty: { bank: 0, floor: 0, reserved: 3, total: 3 }
    }} stockFeaturesEnabled backHref="/dashboard/manager" storeName="Test" updateAction={noop} visibilityAction={noop} archiveAction={noop} />);
    fireEvent.click(screen.getByRole("button", { name: "Bank & Floor" }));
    const rows = screen.getAllByRole("row");
    const emptyRow = rows.find(row => row.textContent?.includes("Empty Flower"))!;
    const fullRow = rows.find(row => row.textContent?.includes("Golden Flower"))!;
    const emptyBank = within(emptyRow).getByRole("button", { name: /Bank.*Floor/ }) as HTMLButtonElement;
    const emptyFloor = within(emptyRow).getByRole("button", { name: /Floor.*Bank/ }) as HTMLButtonElement;
    expect(emptyBank.disabled).toBe(true);
    expect(emptyFloor.disabled).toBe(true);
    expect(emptyBank.className).toContain("disabled:bg-[#174b38]");
    expect(emptyFloor.className).toContain("disabled:bg-[#17504c]");
    const bank = within(fullRow).getByRole("button", { name: /Bank.*Floor/ }) as HTMLButtonElement;
    const floor = within(fullRow).getByRole("button", { name: /Floor.*Bank/ }) as HTMLButtonElement;
    const history = within(fullRow).getByRole("button", { name: "Movement History" });
    expect(bank.disabled).toBe(false);
    expect(floor.disabled).toBe(false);
    expect(bank.className).toContain("bg-[#059669]");
    expect(floor.className).toContain("bg-[#0D9488]");
    expect(history.className).toContain("bg-[#991B1B]");
    expect(history.className).toContain("inline-flex");
    fireEvent.click(history);
    expect(screen.getByRole("dialog", { name: "Movement History" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close history" }));
    fireEvent.click(bank);
    expect(screen.getByRole("dialog").textContent).toContain("transfer bank");
  });
  it("keeps an inline count local to its product and location, and never goes below zero", () => {
    const other = { ...product, id: "product-b", product_name: "Berry Flower", package_size_grams: 3 } as ManagerInventoryProduct;
    render(<ManagerInventoryBrowser products={[product, other]} locations={{ "product-a": { bank: 2, floor: 5, reserved: 0, total: 7 }, "product-b": { bank: 1, floor: 2, reserved: 0, total: 3 } }} stockFeaturesEnabled backHref="/dashboard/manager" storeName="Test" updateAction={noop} visibilityAction={noop} archiveAction={noop} />);
    fireEvent.click(screen.getByRole("button", { name: "Stock Taking" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Count Bank" })[0]);
    const first = screen.getByLabelText("Bank physical count for Berry Flower") as HTMLInputElement;
    fireEvent.click(screen.getByRole("button", { name: "Decrease bank count for Berry Flower" }));
    expect(screen.getByRole("button", { name: "Decrease bank count for Berry Flower" }).className).toContain("bg-red-600");
    expect(first.value).toBe("0");
    fireEvent.change(first, { target: { value: "4" } });
    expect(first.value).toBe("4");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Count Floor" })[0]);
    expect((screen.getByLabelText("Floor physical count for Berry Flower") as HTMLInputElement).value).toBe("0");
    fireEvent.click(screen.getAllByRole("button", { name: "Count Bank" })[0]);
    expect((screen.getByLabelText("Bank physical count for Golden Flower") as HTMLInputElement).value).toBe("0");
    fireEvent.change(screen.getByLabelText("Bank physical count for Golden Flower"), { target: { value: "2.5" } });
    expect((screen.getByLabelText("Bank physical count for Golden Flower") as HTMLInputElement).value).toBe("2.5");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("shows Barcode Management alongside stock taking and Bank/Floor tools", () => {
    const page = render(<ManagerInventoryBrowser products={[product]} locations={{ "product-a": { bank: 2, floor: 5, reserved: 0, total: 7 } }}
      stockFeaturesEnabled backHref="/dashboard/manager" storeName="Test" updateAction={noop} visibilityAction={noop} archiveAction={noop} />);
    const group = screen.getByRole("group", { name: "Inventory sections" });
    const buttons = Array.from(group.querySelectorAll("button"));
    expect(buttons.map(button => button.textContent?.replace(/\d+/g, "").trim())).toEqual([
      "Manage Inventory", "Barcode Management", "Low Stock Alerts", "Stock Taking", "Bank & Floor"
    ]);
    expect(screen.queryByRole("link", { name: "Stock Taking History" })).toBeNull();
    fireEvent.click(buttons[1]);
    expect(buttons[1].getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("heading", { name: "Barcode Management" })).toBeTruthy();
    fireEvent.click(buttons[2]);
    expect(buttons[2].getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByRole("link", { name: "Stock Taking History" })).toBeNull();
    fireEvent.click(buttons[3]);
    const stockTaking = screen.getByRole("region", { name: "Physical stock taking" });
    expect(stockTaking).toBeTruthy();
    expect(screen.getByRole("link", { name: "Stock Taking History" }).getAttribute("href"))
      .toBe("/dashboard/manager/inventory/history");
    expect(within(stockTaking).queryByText("Combined total")).toBeNull();
    expect(within(stockTaking).getByRole("table", { name: "Stock taking inventory" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Count Bank" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByLabelText("Bank physical count for Golden Flower")).toHaveProperty("value", "0");
    fireEvent.click(screen.getByRole("button", { name: "Review bank count for Golden Flower" }));
    expect(screen.getByRole("dialog").textContent).toContain("review bank 0");
    fireEvent.click(buttons[4]);
    const bankFloor = screen.getByRole("region", { name: "Bank and Floor inventory" });
    expect(bankFloor).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Stock Taking History" })).toBeNull();
    expect(within(bankFloor).getByText("Combined total")).toBeTruthy();
    fireEvent.click(within(bankFloor).getByRole("button", { name: /Bank.*Floor/ }));
    expect(screen.getByRole("dialog").textContent).toContain("transfer bank");
    fireEvent.click(buttons[0]);
    expect(buttons[0].getAttribute("aria-pressed")).toBe("true");
    page.unmount();
  });

  it("switches filtered products between cards and a table and remembers the selected view", () => {
    const storageKey = "greenchoice.manager.inventory.displayMode";
    window.localStorage.removeItem(storageKey);
    const props = { products: [product], locations: { "product-a": { bank: 2, floor: 5, reserved: 2, total: 9 } },
      stockFeaturesEnabled: true, backHref: "/dashboard/manager", storeName: "Test",
      updateAction: noop, visibilityAction: noop, archiveAction: noop };
    const page = render(<ManagerInventoryBrowser {...props} />);
    const viewButtons = screen.getByRole("group", { name: "Inventory display mode" });
    expect(within(viewButtons).getByRole("button", { name: "Block View" }).getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "Flower" }));
    fireEvent.click(screen.getByRole("button", { name: /Sativa/ }));
    fireEvent.click(screen.getByRole("button", { name: /Indoor/ }));
    expect(screen.getByRole("article").textContent).toContain("Golden Flower");
    expect(screen.getByRole("article").textContent).not.toContain("Reserved");

    fireEvent.click(within(viewButtons).getByRole("button", { name: "List View" }));
    expect(within(viewButtons).getByRole("button", { name: "List View" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("table").textContent).toContain("Golden Flower");
    expect(window.localStorage.getItem(storageKey)).toBe("list");
    const row = within(screen.getByRole("table", { name: "Manage inventory list" })).getByRole("row", { name: /Golden Flower/ });
    expect(within(row).getAllByRole("button")).toHaveLength(1);
    fireEvent.click(within(row).getByRole("button", { name: "Manage Product" }));
    const popup = screen.getByRole("dialog", { name: "Manage Product: Golden Flower" });
    expect(popup.textContent).not.toContain("Reserved");
    expect(popup.textContent).toContain("Floor");
    expect(within(popup).getByAltText("Golden Flower product image")).toBeTruthy();
    expect(within(popup).getByText("Packaging:")).toBeTruthy();
    expect(within(popup).getByText("Bank")).toBeTruthy();
    for (const name of ["Edit Product", "Package Product", "Remove from POS", "Delete Product"]) {
      expect(within(popup).getByRole("button", { name })).toBeTruthy();
    }
    fireEvent.click(within(popup).getByRole("button", { name: "Package Product" }));
    expect(screen.queryByRole("dialog", { name: "Manage Product: Golden Flower" })).toBeNull();
    expect(screen.getByRole("dialog", { name: "Package Product" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close packaging" }));
    fireEvent.click(within(row).getByRole("button", { name: "Manage Product" }));
    const reopened = screen.getByRole("dialog", { name: "Manage Product: Golden Flower" });
    fireEvent.click(within(reopened).getByRole("button", { name: "Remove from POS" }));
    const visibility = screen.getByRole("dialog", { name: "Remove from POS" });
    fireEvent.click(within(visibility).getByRole("button", { name: "Cancel" }));
    fireEvent.click(within(reopened).getByRole("button", { name: "Delete Product" }));
    const deletion = screen.getByRole("dialog", { name: "Delete Product" });
    fireEvent.click(within(deletion).getByRole("button", { name: "Cancel" }));
    fireEvent.click(within(reopened).getByRole("button", { name: "Edit Product" }));
    expect(screen.queryByRole("dialog", { name: "Manage Product: Golden Flower" })).toBeNull();
    expect(screen.getByRole("dialog", { name: "Edit Product" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close edit product modal" }));
    page.unmount();

    const returnPage = render(<ManagerInventoryBrowser {...props} />);
    expect(screen.getByRole("button", { name: "List View" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Block View" }));
    expect(window.localStorage.getItem(storageKey)).toBe("block");
    window.localStorage.removeItem(storageKey);
    returnPage.unmount();
  });

  it("keeps list stock quantities and actions clear across healthy, low and empty products", () => {
    window.localStorage.removeItem("greenchoice.manager.inventory.displayMode");
    const items = [
      { ...product, id: "healthy", product_name: "Rainbow Sherbert – 3g", package_size_grams: 3,
        inventory_stock: { current_quantity: 21, low_stock_threshold: 5 } },
      { ...product, id: "low", product_name: "Low Flower", package_size_grams: 5,
        inventory_stock: { current_quantity: 4, low_stock_threshold: 8 } },
      { ...product, id: "empty", product_name: "Empty Flower", package_size_grams: 10,
        inventory_stock: { current_quantity: 0, low_stock_threshold: 5 } }
    ] as ManagerInventoryProduct[];
    const page = render(<ManagerInventoryBrowser products={items} locations={{
      healthy: { bank: 10, floor: 10, reserved: 1, total: 21 },
      low: { bank: 1, floor: 1, reserved: 2, total: 4 },
      empty: { bank: 0, floor: 0, reserved: 0, total: 0 }
    }} backHref="/dashboard/manager" storeName="Test" updateAction={noop} visibilityAction={noop} archiveAction={noop} />);
    fireEvent.click(screen.getByRole("button", { name: "Flower" }));
    fireEvent.click(screen.getByRole("button", { name: /Sativa/ }));
    fireEvent.click(screen.getByRole("button", { name: /Indoor/ }));
    fireEvent.click(screen.getByRole("button", { name: "List View" }));
    const table = screen.getByRole("table", { name: "Manage inventory list" });
    const healthy = within(table).getByRole("row", { name: /Rainbow Sherbert/ });
    const low = within(table).getByRole("row", { name: /Low Flower/ });
    const empty = within(table).getByRole("row", { name: /Empty Flower/ });
    expect(healthy.textContent).toContain("3g");
    expect(healthy.textContent).toContain("10");
    expect(healthy.textContent).not.toContain("reserved");
    expect(healthy.textContent).toContain("Healthy stock");
    expect(low.textContent).toContain("Low stock");
    expect(empty.textContent).toContain("Out of stock");
    for (const row of [healthy, low, empty]) {
      expect(within(row).getAllByRole("button")).toHaveLength(1);
      expect(within(row).getByRole("button", { name: "Manage Product" })).toBeTruthy();
    }
    page.unmount();
    window.localStorage.removeItem("greenchoice.manager.inventory.displayMode");
  });

  it("omits packaging for an ineligible product inside the management popup", () => {
    const edible = { ...product, id: "edible-a", product_name: "Berry Gummies", category: "Edibles", subcategory: "Gummies" } as ManagerInventoryProduct;
    const page = render(<ManagerInventoryBrowser products={[edible]}
      locations={{ "edible-a": { bank: 2, floor: 3, reserved: 0, total: 5 } }}
      backHref="/dashboard/manager" storeName="Test" updateAction={noop} visibilityAction={noop} archiveAction={noop} />);
    fireEvent.click(screen.getByRole("button", { name: "Edibles" }));
    fireEvent.click(screen.getByRole("button", { name: /^Gummies/ }));
    fireEvent.click(screen.getByRole("button", { name: "List View" }));
    const row = within(screen.getByRole("table", { name: "Manage inventory list" })).getByRole("row", { name: /Berry Gummies/ });
    expect(within(row).getAllByRole("button")).toHaveLength(1);
    fireEvent.click(within(row).getByRole("button", { name: "Manage Product" }));
    const popup = screen.getByRole("dialog", { name: "Manage Product: Berry Gummies" });
    expect(within(popup).queryByRole("button", { name: "Package Product" })).toBeNull();
    expect(within(popup).getByRole("button", { name: "Edit Product" })).toBeTruthy();
    page.unmount();
  });

  it("shows genuine latest counts, an uncounted badge, and unchanged stock actions", () => {
    const page = render(<ManagerInventoryBrowser products={[product, { ...product, id: "product-b", product_name: "Uncounted Flower" }]}
      locations={{ "product-a": { bank: 2, floor: 4, reserved: 1, total: 7 }, "product-b": { bank: 0, floor: 0, reserved: 0, total: 0 } }}
      latestCounts={{ "product-a": { product_id: "product-a", completed_at: "2026-11-27T12:30:00Z", location: "bank", actor_name_snapshot: "Msizi" } }}
      stockFeaturesEnabled backHref="/dashboard/manager" storeName="Test" updateAction={noop} visibilityAction={noop} archiveAction={noop} />);
    fireEvent.click(screen.getByRole("button", { name: "Stock Taking" }));
    const table = screen.getByRole("table", { name: "Stock taking inventory" });
    expect(within(table).getAllByRole("columnheader").map(cell => cell.textContent)).toEqual([
      "Product", "Bank", "Floor Available", "Reserved", "Total", "Counted Quantity", "Difference", "Last Counted"
    ]);
    const counted = within(table).getByRole("row", { name: /Golden Flower/ });
    const uncounted = within(table).getByRole("row", { name: /Uncounted Flower/ });
    expect(counted.textContent).toContain("27 Nov 2026");
    expect(counted.textContent).toContain("Bank · Counted by Msizi");
    expect(counted.textContent).toContain("2");
    expect(counted.textContent).toContain("4");
    expect(counted.textContent).toContain("1");
    expect(counted.textContent).toContain("7");
    expect(uncounted.textContent).toContain("Never Counted");
    fireEvent.click(within(counted).getByRole("button", { name: "Count Floor" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByLabelText("Floor physical count for Golden Flower")).toHaveProperty("value", "0");
    page.unmount();
  });
});
