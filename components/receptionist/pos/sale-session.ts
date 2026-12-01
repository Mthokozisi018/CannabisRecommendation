import type { ReceptionistProduct } from "@/lib/receptionist/products";
import { getPOSProductCartDetails } from "@/components/receptionist/pos/product-display";
import type { CartItem } from "@/components/receptionist/pos/pos-types";

const KEY = "greenchoice:receptionist-active-sale";
type SaleSnapshot = {
  ownerId: string;
  storeId: string;
  checkoutId: string;
  customerId: string | null;
  items: { productId: string; quantity: number }[];
};

export function clearSaleSnapshot() {
  if (typeof window !== "undefined") window.sessionStorage.removeItem(KEY);
}

export function readSaleSnapshot(ownerId: string, storeId: string): SaleSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as SaleSnapshot;
    if (value.ownerId !== ownerId || value.storeId !== storeId || !Array.isArray(value.items) ||
      !/^[0-9a-f-]{36}$/i.test(value.checkoutId) ||
      (value.customerId !== null && !/^[0-9a-f-]{36}$/i.test(value.customerId))) {
      clearSaleSnapshot();
      return null;
    }
    return value;
  } catch {
    clearSaleSnapshot();
    return null;
  }
}

export function writeSaleSnapshot(ownerId: string, storeId: string, checkoutId: string, customerId: string | null, cart: CartItem[]) {
  if (typeof window === "undefined") return;
  if (!customerId && cart.length === 0) { clearSaleSnapshot(); return; }
  const value: SaleSnapshot = { ownerId, storeId, checkoutId, customerId,
    items: cart.map(({ productId, quantity }) => ({ productId, quantity })) };
  window.sessionStorage.setItem(KEY, JSON.stringify(value));
}

export function restoreSaleCart(items: SaleSnapshot["items"], products: ReceptionistProduct[]): CartItem[] {
  const byId = new Map(products.map(product => [product.id, product]));
  const seen = new Set<string>();
  return items.flatMap(({ productId, quantity }) => {
    if (seen.has(productId) || !Number.isFinite(quantity) || quantity <= 0) return [];
    seen.add(productId);
    const product = byId.get(productId);
    if (!product) return [];
    return [{ productId, ...getPOSProductCartDetails(product), quantity }];
  });
}
