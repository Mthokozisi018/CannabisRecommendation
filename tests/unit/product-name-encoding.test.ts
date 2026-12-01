import { describe, expect, it } from "vitest";
import { formatPackagedProductName, normalizeProductName } from "@/lib/manager/product-names";
import { productEditSchema, productFormBaseSchema } from "@/lib/manager/validation";

const brokenName = "Rainbow Sherbert \u00e2\u20ac\u201d 3g";
const correctedName = "Rainbow Sherbert \u2013 3g";
const baseProduct = { category: "Flower", subcategory: "Sativa", cultivationType: "Indoor",
  price: "100", productStatus: "active" };

describe("product name encoding", () => {
  it("formats new 3g, 5g and 10g package names with one Unicode separator", () => {
    for (const grams of [3, 5, 10]) {
      expect(formatPackagedProductName("Rainbow Sherbert", grams)).toBe(`Rainbow Sherbert \u2013 ${grams}g`);
    }
  });

  it("repairs only the known broken package separator and preserves real special characters", () => {
    expect(normalizeProductName(brokenName)).toBe(correctedName);
    expect(normalizeProductName("Wedding Cake \u2014 5g")).toBe("Wedding Cake \u2014 5g");
    expect(normalizeProductName("Caf\u00e9 \u2013 10g")).toBe("Caf\u00e9 \u2013 10g");
    expect(normalizeProductName("Cr\u00e8me Br\u00fbl\u00e9e")).toBe("Cr\u00e8me Br\u00fbl\u00e9e");
  });

  it("normalizes names in Add Stock and Edit Product validation", () => {
    expect(productFormBaseSchema.parse({ ...baseProduct, productName: brokenName }).productName).toBe(correctedName);
    expect(productEditSchema.parse({ ...baseProduct, productId: "dba5cf68-06dd-421a-8871-6c0a9a2aa8cc",
      productName: brokenName }).productName).toBe(correctedName);
  });
});
