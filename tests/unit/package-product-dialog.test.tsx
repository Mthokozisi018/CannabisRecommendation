// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ManagerInventoryProduct } from "@/lib/manager/data";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
const convert = vi.fn(async (input: unknown) => { void input; return { ok: true as const, message: "Packaging conversion saved.",
  result: { reference: "PKG-TEST", sourceProductId: "pre-roll", targetProductId: "packaged", sourceQuantity: 12, targetQuantity: 3 } }; });
vi.mock("@/app/dashboard/manager/inventory/package-actions", () => ({ convertProductPackagingAction: (input: unknown) => convert(input) }));

import { PackageProductDialog } from "@/components/manager/PackageProductDialog";

const product = {
  id: "pre-roll", product_name: "Wedding Cake", category: "Pre-Rolls", subcategory: "Sativa",
  cultivation_type: "Indoor", brand: "Wedding Cake", description: null, thc_per_unit_mg: null,
  thc_per_packet_mg: null, image_bucket: null, image_path: null, image_url: null,
  created_at: "2026-11-27T00:00:00Z", updated_at: "2026-11-27T00:00:00Z",
  price: 25, facet_values: { managerCategory: "Pre-Rolls", managerSubcategory: "Sativa" },
  product_status: "active", is_visible_on_pos: true, inventory_stock: { current_quantity: 15, low_stock_threshold: 2, updated_at: "2026-11-27T00:00:00Z" }
} as ManagerInventoryProduct;
const locations = { "pre-roll": { bank: 4, floor: 10, reserved: 1, total: 15 } };

describe("PackageProductDialog", () => {
  it("uses a manager-entered pack count and previews only unreserved stock", () => {
    const page = render(<PackageProductDialog product={product} products={[product]} locations={locations}
      onClose={vi.fn()} onSuccess={vi.fn()} />);
    expect(screen.getByText("4 pre-rolls")).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox", { name: "Stock location" }), { target: { value: "floor" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Packaging selection" }), { target: { value: "4" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Quantity to convert (packages)" }), { target: { value: "3" } });
    expect(screen.getByText(/Enter a quantity within the available unreserved stock/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Confirm Packaging" }).hasAttribute("disabled")).toBe(true);
    fireEvent.change(screen.getByRole("spinbutton", { name: "Quantity to convert (packages)" }), { target: { value: "2" } });
    expect(screen.getByText(/8 source units become 2 destination units/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Confirm Packaging" }).hasAttribute("disabled")).toBe(false);
    page.unmount();
  });

  it("cancels without submitting a conversion", () => {
    convert.mockClear();
    const close = vi.fn();
    const page = render(<PackageProductDialog product={product} products={[product]} locations={locations}
      onClose={close} onSuccess={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(close).toHaveBeenCalledOnce();
    expect(convert).not.toHaveBeenCalled();
    page.unmount();
  });
});
