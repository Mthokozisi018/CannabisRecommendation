// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { clearSaleSnapshot, readSaleSnapshot, restoreSaleCart, writeSaleSnapshot } from "@/components/receptionist/pos/sale-session";
import type { CartItem } from "@/components/receptionist/pos/pos-types";
import type { ReceptionistProduct } from "@/lib/receptionist/products";

const checkoutId = "11111111-1111-4111-8111-111111111111";
const customerId = "22222222-2222-4222-8222-222222222222";
const cart = [{ productId: "flower-a", quantity: 2, name: "Private display name", unitPrice: 100 }] as CartItem[];

describe("receptionist active sale persistence", () => {
  beforeEach(() => window.sessionStorage.clear());

  it("stores only sale identifiers and quantities, and isolates receptionist and store", () => {
    writeSaleSnapshot("staff-a", "store-a", checkoutId, customerId, cart);
    const raw = window.sessionStorage.getItem("greenchoice:receptionist-active-sale")!;
    expect(raw).not.toContain("Private display name");
    expect(raw).not.toContain("100");
    expect(readSaleSnapshot("staff-a", "store-a")?.customerId).toBe(customerId);
    expect(readSaleSnapshot("staff-b", "store-a")).toBeNull();
    expect(window.sessionStorage.length).toBe(0);
  });

  it("restores quantities against the current catalog and clears completed sales", () => {
    writeSaleSnapshot("staff-a", "store-a", checkoutId, customerId, cart);
    const saved = readSaleSnapshot("staff-a", "store-a")!;
    const product = { id: "flower-a", name: "Current name", sellingPrice: 125,
      quantityAvailable: 8, categoryName: "Flower", subcategory: "Indoor", imageUrl: null,
      imagePath: null, sizeLabel: null } as ReceptionistProduct;
    const restored = restoreSaleCart(saved.items, [product]);
    expect(restored).toHaveLength(1);
    expect(restored[0].quantity).toBe(2);
    expect(restored[0].unitPrice).toBe(125);
    clearSaleSnapshot();
    expect(readSaleSnapshot("staff-a", "store-a")).toBeNull();
  });
});
