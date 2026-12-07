import { expect, it } from "vitest";
import { existingPackageWeights, isValidPackageWeight, packageFamilyName, packageWeightLabel, packagingStickerLabel } from "@/lib/manager/package-sizes";

it("recognizes current and legacy packaged variant names", () => {
  for (const divider of ["-", "\u2013", "\u00e2\u20ac\u201c"]) {
    expect(packageFamilyName({ category: "Flower", product_name: `Blue Dream ${divider} 5g` })).toBe("Blue Dream");
    expect(packageFamilyName({ category: "Pre-Rolls", product_name: `Wedding Cake ${divider} 4 pack` })).toBe("Wedding Cake");
  }
});

it("deduplicates stored Flower weights and formats decimal labels", () => {
  const weights = existingPackageWeights([
    { category: "Flower", package_size_grams: 5 },
    { category: "Flower", package_size_grams: 2.5 },
    { category: "Flower", package_size_grams: 2.5 },
    { category: "Accessories", package_size_grams: 8 },
    { category: "Flower", package_size_grams: null }
  ]);
  expect(weights).toEqual([2.5, 5]);
  expect(packageWeightLabel("2.750")).toBe("2.75g package");
});

it("accepts positive decimal grams without rounding stored values", () => {
  expect(isValidPackageWeight("0.125")).toBe(true);
  expect(isValidPackageWeight(5)).toBe(true);
  for (const value of ["", "0", "-1", "2.0001", "Infinity", "1000000.001"]) {
    expect(isValidPackageWeight(value)).toBe(false);
  }
});

it("uses the stored weight for stickers and limits loose labels to Flower", () => {
  expect(packagingStickerLabel("Flower", "2.500")).toBe("2.5g");
  expect(packagingStickerLabel("Flower", null)).toBe("Loose Grams");
  expect(packagingStickerLabel("Accessories", null)).toBeNull();
});
