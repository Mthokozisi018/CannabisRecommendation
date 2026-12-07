// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ManagerInventoryProduct } from "@/lib/manager/data";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
const convert = vi.fn(async (input: unknown) => { void input; return { ok: true as const, message: "Packaging conversion saved.",
  result: { reference: "PKG-TEST", sourceProductId: "pre-roll", targetProductId: "packaged", sourceQuantity: 12, targetQuantity: 3 } }; });
const save = vi.fn(async (input: unknown) => ({ ok: true as const,
  configuration: { id: "package-5g", name: (input as { name: string }).name, weightGrams: (input as { weightGrams: number }).weightGrams } }));
vi.mock("@/app/dashboard/manager/inventory/package-actions", () => ({
  convertProductPackagingAction: (input: unknown) => convert(input),
  savePackagingConfigurationAction: (input: unknown) => save(input)
}));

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
afterEach(() => { cleanup(); convert.mockClear(); save.mockClear(); });

describe("PackageProductDialog", () => {
  it("uses a manager-entered pack count and previews only unreserved stock", () => {
    const page = render(<PackageProductDialog product={product} products={[product]} locations={locations}
      onClose={vi.fn()} onSuccess={vi.fn()} />);
    expect(screen.getByText("4 pre-rolls")).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox", { name: "Stock location" }), { target: { value: "floor" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Packaging selection" }), { target: { value: "4" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Bags" }), { target: { value: "3" } });
    expect(screen.getByText(/Enter positive whole bags within the available unreserved stock/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Confirm Packaging" }).hasAttribute("disabled")).toBe(true);
    fireEvent.change(screen.getByRole("spinbutton", { name: "Bags" }), { target: { value: "2" } });
    expect(within(screen.getByText("Packaged stock before to after").parentElement!).getByText("0 to 2")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Confirm Packaging" }).hasAttribute("disabled")).toBe(false);
    page.unmount();
  });

  it("saves a store package, selects it, and previews grams and bag price", async () => {
    const loose = { ...product, id: "loose", product_name: "Blue Dream", category: "Flower",
      package_size_grams: null, price: 20 } as ManagerInventoryProduct;
    render(<PackageProductDialog product={loose} products={[loose]} configurations={[]}
      locations={{ loose: { bank: 100, floor: 0, reserved: 0, total: 100 } }} onClose={vi.fn()} onSuccess={vi.fn()} />);
    const selection = screen.getByRole("combobox", { name: "Packaging Selection" });
    expect((selection.lastElementChild as HTMLOptionElement).textContent).toContain("Create New Package");
    fireEvent.change(selection, { target: { value: "__create__" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Package name" }), { target: { value: "Five gram bag" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Weight per package (g)" }), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Package" }));
    await waitFor(() => expect((screen.getByRole("combobox", { name: "Packaging Selection" }) as HTMLSelectElement).value).toBe("5"));
    expect(save).toHaveBeenCalledWith({ name: "Five gram bag", weightGrams: 5 });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Bags" }), { target: { value: "10" } });
    expect(within(screen.getByText("Grams consumed").parentElement!).getByText("50g")).toBeTruthy();
    expect(within(screen.getByText("Remaining loose stock").parentElement!).getByText("50g")).toBeTruthy();
    expect(within(screen.getByText("Packaged stock before to after").parentElement!).getByText("0 to 10")).toBeTruthy();
    expect(within(screen.getByText("Selling price per bag").parentElement!).getByText("R 100,00")).toBeTruthy();
    expect(screen.getByRole("spinbutton", { name: /New bag selling price/ })).toBeTruthy();
  });

  it("uses an existing variant and blocks stock over-conversion and duplicate clicks", async () => {
    const loose = { ...product, id: "loose", product_name: "Blue Dream", category: "Flower",
      package_size_grams: null, price: 20 } as ManagerInventoryProduct;
    const packaged = { ...loose, id: "packaged", product_name: "Blue Dream – 5g",
      package_size_grams: 5, price: 110 } as ManagerInventoryProduct;
    let finish!: (value: Awaited<ReturnType<typeof convert>>) => void;
    convert.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    render(<PackageProductDialog product={loose} products={[loose, packaged]}
      configurations={[{ id: "five", name: "Five gram bag", weightGrams: 5 }]}
      locations={{ loose: { bank: 100, floor: 0, reserved: 0, total: 100 },
        packaged: { bank: 4, floor: 0, reserved: 0, total: 4 } }} onClose={vi.fn()} onSuccess={vi.fn()} />);
    fireEvent.change(screen.getByRole("combobox", { name: "Packaging Selection" }), { target: { value: "5" } });
    expect(screen.queryByRole("spinbutton", { name: "New bag selling price" })).toBeNull();
    fireEvent.change(screen.getByRole("spinbutton", { name: "Bags" }), { target: { value: "21" } });
    expect(screen.getByRole("button", { name: "Confirm Packaging" }).hasAttribute("disabled")).toBe(true);
    fireEvent.change(screen.getByRole("spinbutton", { name: "Bags" }), { target: { value: "10" } });
    expect(within(screen.getByText("Packaged stock before to after").parentElement!).getByText("4 to 14")).toBeTruthy();
    expect(within(screen.getByText("Selling price per bag").parentElement!).getByText("R 110,00")).toBeTruthy();
    const confirm = screen.getByRole("button", { name: "Confirm Packaging" });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(convert).toHaveBeenCalledOnce();
    expect(convert).toHaveBeenCalledWith(expect.objectContaining({ targetPackageSize: 5,
      packageCount: 10, location: "bank", newVariantPrice: null }));
    await act(async () => finish({ ok: true, message: "Packaging conversion saved.", result: {
      reference: "PKG-TEST", sourceProductId: "loose", targetProductId: "packaged", sourceQuantity: 50, targetQuantity: 10
    } }));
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
