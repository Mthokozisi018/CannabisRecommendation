"use client";

import { X } from "lucide-react";
import type { ManagerInventoryProduct } from "@/lib/manager/data";
import { packagingStickerLabel } from "@/lib/manager/package-sizes";
import { getPreRollCultivationCardImage, getProductImage } from "@/lib/product-images";

export function StockOperationHeader({ product, title, location, onClose }: {
  product: ManagerInventoryProduct;
  title: string;
  location?: "bank" | "floor";
  onClose: () => void;
}) {
  const image = getPreRollCultivationCardImage(product) ?? getProductImage(product);
  const packaging = packagingStickerLabel(product.category, product.package_size_grams);
  const unit = product.category === "Flower" && product.package_size_grams == null ? "grams" : "units";
  return <header className="flex items-start gap-4">
    <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-xl border border-emerald-300/40 bg-[#07190f] sm:size-24">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={image} alt="" className="size-full object-contain p-1" onError={event => {
        const fallback = getProductImage({ category: product.category, subcategory: product.subcategory });
        if (event.currentTarget.src !== new URL(fallback, window.location.href).href) event.currentTarget.src = fallback;
      }} />
    </div>
    <div className="min-w-0 flex-1">
      <p className="text-xs font-bold uppercase tracking-widest text-lime-300">{title}</p>
      <h2 className="mt-1 break-words text-xl font-extrabold leading-tight sm:text-2xl">{product.product_name}</h2>
      <div className="mt-2 flex flex-wrap gap-1.5 text-xs font-semibold">
        {[product.category, product.subcategory, product.cultivation_type, packaging, location ? `${location === "bank" ? "Bank" : "Floor"} location` : null, unit].filter(Boolean).map((label, index) =>
          <span key={`${label}-${index}`} className="rounded-full border border-emerald-300/35 bg-emerald-700/50 px-2.5 py-1 text-emerald-50">{label}</span>)}
      </div>
    </div>
    <button type="button" onClick={onClose} aria-label={`Close ${title.toLowerCase()}`} className="grid size-9 shrink-0 place-items-center rounded-lg border border-emerald-300/25 bg-white/5 text-white/75 transition hover:bg-emerald-600/35 hover:text-white"><X size={18} aria-hidden="true" /></button>
  </header>;
}

export const operationPanelClass = "max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-emerald-300/35 bg-[linear-gradient(150deg,rgba(13,43,28,0.98),rgba(5,20,13,0.98))] p-4 text-white shadow-[0_24px_70px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-xl sm:p-6";
export const operationFieldClass = "min-h-11 w-full rounded-xl border border-emerald-300/35 bg-[#10291b] px-3 py-2 text-sm text-white outline-none transition focus:border-emerald-300 focus:ring-2 focus:ring-emerald-400/25";
export const operationActionClass = "inline-flex min-h-10 items-center justify-center rounded-xl border border-emerald-400/50 bg-emerald-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-45 focus-visible:ring-2 focus-visible:ring-emerald-200";
