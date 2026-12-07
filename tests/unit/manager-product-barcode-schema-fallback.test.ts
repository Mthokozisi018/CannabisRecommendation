import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ selections: [] as string[] }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/cache/redis", () => ({
  cacheGet: vi.fn(async () => null), cacheSet: vi.fn(async () => undefined),
  GREENCHOICE_CACHE_TTLS_SECONDS: { managerProducts: 1 }, managerProductsCacheKey: () => "test"
}));
vi.mock("@/lib/store-scope", () => ({ requireAssignedStoreId: () => "store-a" }));
vi.mock("@/lib/manager/auth", () => ({ requireActiveManager: async () => ({
  profile: { store_id: "store-a" },
  supabase: { from: () => ({ select(selection: string) {
    state.selections.push(selection);
    const chain = {
      eq: () => chain, is: () => chain,
      order: async () => {
        const missing = ["barcode", "barcode_active", "barcode_source"].find(column => selection.includes(`${column}, `));
        return missing ? { data: null, error: { message: `column products.${missing} does not exist` } }
          : { data: [{ id: "product-a", product_name: "Flower", package_size_grams: 3, is_visible_on_pos: true, inventory_stock: null }], error: null };
      }
    };
    return chain;
  } }) }
}) }));

import { listManagerProducts } from "@/lib/manager/data";

describe("manager inventory with a pre-barcode staging schema", () => {
  it("loads existing products after omitting only unavailable barcode columns", async () => {
    state.selections.length = 0;
    const products = await listManagerProducts();
    expect(products).toHaveLength(1);
    expect(products[0]).toMatchObject({ id: "product-a", product_name: "Flower", package_size_grams: 3 });
    expect(state.selections).toHaveLength(4);
    expect(state.selections.at(-1)).not.toContain("barcode");
    expect(state.selections.at(-1)).toContain("is_visible_on_pos");
  });
});
