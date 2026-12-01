import { describe, expect, it } from "vitest";
import { indexPOSProducts, searchPOSProducts } from "@/components/receptionist/pos/product-search";
import type { ReceptionistProduct } from "@/lib/receptionist/products";

const product = (id: string, name: string, categoryName: string) => ({ id, name, categoryName }) as ReceptionistProduct;

describe("POS catalog search", () => {
  it("finds products across categories including packaged Flower without altering catalog data", () => {
    const products = [product("loose", "Golden Flower", "Flower"),
      product("pack", "Golden Flower 2g Pack", "Flower"),
      product("vape", "Golden Vape", "Vape Cartridges"),
      product("edible", "Berry Gummy", "Edibles")];
    const index = indexPOSProducts(products);
    expect(searchPOSProducts(index, "GOLDEN").map(item => item.id)).toEqual(["loose", "pack", "vape"]);
    expect(searchPOSProducts(index, "2g pack")).toEqual([products[1]]);
    expect(searchPOSProducts(index, "berry")).toEqual([products[3]]);
    expect(products).toHaveLength(4);
  });

  it("filters a representative large catalog well below the response target", () => {
    const index = indexPOSProducts(Array.from({ length: 5000 }, (_, i) => product(String(i), `Product ${i} Flower Pack`, "Flower")));
    const start = performance.now();
    for (let i = 0; i < 50; i++) searchPOSProducts(index, "flower pack");
    expect((performance.now() - start) / 50).toBeLessThan(300);
  });
});
