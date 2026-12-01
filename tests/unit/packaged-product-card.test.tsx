import { renderToStaticMarkup } from "react-dom/server";
import type { ComponentProps } from "react";
import { expect, it, vi } from "vitest";
import { ProductCard } from "@/components/receptionist/pos/ProductCard";

vi.mock("@/app/actions", () => ({ logoutGreenChoiceStaffAction: vi.fn() }));

const product: ComponentProps<typeof ProductCard>["product"] = {
    id: "decimal-flower", name: "Decimal Flower — 2.75g", categoryName: "Flower", categorySlug: "flower",
    subcategory: "Indica", cultivationType: "Indoor", description: "", imageUrl: null, imagePath: null,
    sizeLabel: "2.75g", packageSizeGrams: 2.75, strainType: "Indica", sellingPrice: 120,
    productStatus: "active", isActive: true, isNew: false, quantityAvailable: 4, lowStockThreshold: 2
};

function renderCard(cardProduct = product) {
  return renderToStaticMarkup(<ProductCard product={cardProduct} onAddToCart={() => undefined} onOpenDescription={() => undefined} />);
}

it("shows a decimal weight in the top-left image sticker across shared card views", () => {
  const markup = renderCard();
  expect(markup).toContain('aria-label="2.75g package"');
  expect(markup).toMatch(/gc-packaging-sticker[^"\n]*absolute left-2 top-2/);
  expect(markup).toContain("More Info");
  expect(markup).toContain("2.75g");
  expect(markup).toContain("4 packages");
  expect(markup).not.toContain("/gram");
});

it("labels loose Flower and hides the sticker for products without packaging", () => {
  expect(renderCard({ ...product, packageSizeGrams: null, sizeLabel: null })).toContain("Loose Grams");
  expect(renderCard({ ...product, categoryName: "Accessories", categorySlug: "accessories", packageSizeGrams: null, sizeLabel: null })).not.toContain("gc-packaging-sticker");
});
