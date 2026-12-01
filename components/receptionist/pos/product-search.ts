import type { ReceptionistProduct } from "@/lib/receptionist/products";

export function indexPOSProducts(products: ReceptionistProduct[]) {
  return products.map(product => ({ product, name: product.name.toLowerCase() }));
}

export function searchPOSProducts(index: ReturnType<typeof indexPOSProducts>, query: string) {
  const term = query.trim().toLowerCase();
  return term ? index.filter(item => item.name.includes(term)).map(item => item.product) : [];
}
