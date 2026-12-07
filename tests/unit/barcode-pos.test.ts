import { describe, expect, it } from "vitest";
import { barcodeError, findBarcodeProduct, UNKNOWN_BARCODE_MESSAGE } from "@/lib/barcodes";
import { addScannedProductToCart } from "@/components/receptionist/pos/pos-helpers";
import type { ReceptionistProduct } from "@/lib/receptionist/products";

const base: ReceptionistProduct = {
  id: "loose", name: "Golden Flower", barcode: "06001234567890", categoryName: "Flower", categorySlug: "flower",
  subcategory: "Sativa", cultivationType: "Indoor", description: "", imageUrl: null, imagePath: null,
  sizeLabel: null, strainType: "Sativa", sellingPrice: 50, productStatus: "active", isActive: true,
  isNew: false, quantityAvailable: 3, lowStockThreshold: 1
};
const pack = { ...base, id: "pack-5g", name: "Golden Flower — 5g", barcode: "6001234567891", packageSizeGrams: 5, sizeLabel: "5g", sellingPrice: 180 };

describe("barcode POS cart", () => {
  it("resolves the sellable packaging variant and accepts successive scans in order", () => {
    const products = [base, pack];
    const first = findBarcodeProduct(products, base.barcode!);
    const second = findBarcodeProduct(products, pack.barcode!);
    expect(first?.id).toBe("loose");
    expect(second?.id).toBe("pack-5g");
    let cart = addScannedProductToCart([], first!).cart;
    cart = addScannedProductToCart(cart, first!).cart;
    cart = addScannedProductToCart(cart, second!).cart;
    expect(cart.map(item => [item.productId, item.quantity, item.unitPrice])).toEqual([["loose", 2, 50], ["pack-5g", 1, 180]]);
  });

  it("does not add unavailable stock or exceed Floor Stock", () => {
    expect(addScannedProductToCart([], { ...base, quantityAvailable: 0 }).error).toMatch(/Floor Stock/);
    const cart = addScannedProductToCart([], { ...base, quantityAvailable: 1 }).cart;
    const next = addScannedProductToCart(cart, { ...base, quantityAvailable: 1 });
    expect(next.error).toMatch(/Not enough Floor Stock/);
    expect(next.cart).toBe(cart);
  });

  it("keeps unknown and unregistered barcodes out of the cart", () => {
    expect(findBarcodeProduct([base, { ...pack, barcode: null }], "UNKNOWN-123")).toBeNull();
    expect(findBarcodeProduct([base, { ...pack, barcode: null }], "6001234567891")).toBeNull();
    expect(UNKNOWN_BARCODE_MESSAGE).toBe("Product not found. This barcode is not registered in your store.");
    expect(barcodeError("bad\ncode")).toMatch(/printable/);
  });

  it("does not resolve a deactivated barcode", () => {
    expect(findBarcodeProduct([{ ...pack, barcodeActive: false }, base], pack.barcode!)).toBeNull();
    expect(findBarcodeProduct([{ ...pack, barcodeActive: true }], pack.barcode!)).toMatchObject({ id: pack.id });
  });
});
