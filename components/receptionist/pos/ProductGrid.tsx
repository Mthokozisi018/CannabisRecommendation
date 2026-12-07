"use client";

import type { ReceptionistProduct } from "@/lib/receptionist/products";
import { ProductCard } from "@/components/receptionist/pos/ProductCard";

export function ProductGrid({
  products,
  onAddToCart,
  onOpenDescription,
  addedProductId
}: {
  products: ReceptionistProduct[];
  onAddToCart: (product: ReceptionistProduct) => void;
  onOpenDescription: (productId: string) => void;
  addedProductId: string | null;
}) {
  return (
    <div className="gc-pos-product-grid grid grid-cols-2 items-stretch gap-3 md:grid-cols-1 lg:grid-cols-2 xl:grid-cols-3">
      {products.map((product) => (
        <ProductCard key={product.id} product={product} onAddToCart={onAddToCart} onOpenDescription={onOpenDescription} addFeedback={addedProductId === product.id} visualStyle="solid-shading" />
      ))}
    </div>
  );
}
