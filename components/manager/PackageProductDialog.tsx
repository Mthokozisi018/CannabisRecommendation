"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Package, X } from "lucide-react";
import { convertProductPackagingAction } from "@/app/dashboard/manager/inventory/package-actions";
import { existingPackageWeights } from "@/lib/manager/package-sizes";
import type { ManagerInventoryProduct } from "@/lib/manager/data";
import type { StockLocation } from "@/lib/manager/stock-locations";
import { getProductImage } from "@/lib/product-images";

function packCount(product: ManagerInventoryProduct) {
  const value = Number(product.facet_values?.packageCount);
  return product.category === "Pre-Rolls" && Number.isSafeInteger(value) && value > 1 ? value : null;
}
function baseName(product: ManagerInventoryProduct) {
  return product.category === "Flower"
    ? product.product_name.replace(/\s[–—-]\s\d+(?:\.\d+)?g$/u, "")
    : product.product_name.replace(/\s[–—-]\s\d+\s+pack$/u, "");
}
function sameFamily(a: ManagerInventoryProduct, b: ManagerInventoryProduct) {
  return a.category === b.category && a.subcategory === b.subcategory && a.cultivation_type === b.cultivation_type
    && a.thc_per_unit_mg === b.thc_per_unit_mg
    && a.thc_per_packet_mg === b.thc_per_packet_mg
    && JSON.stringify({ ...a.facet_values, packageCount: undefined }) === JSON.stringify({ ...b.facet_values, packageCount: undefined })
    && baseName(a).toLocaleLowerCase() === baseName(b).toLocaleLowerCase();
}

export function PackageProductDialog({ product, products, locations, onClose, onSuccess }: {
  product: ManagerInventoryProduct;
  products: ManagerInventoryProduct[];
  locations: Record<string, StockLocation>;
  onClose: () => void;
  onSuccess: (message: string) => void;
}) {
  const router = useRouter();
  const [location, setLocation] = useState<"bank" | "floor">("bank");
  const [sizeInput, setSizeInput] = useState("");
  const [quantityInput, setQuantityInput] = useState("");
  const [priceInput, setPriceInput] = useState("");
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const sourceSize = product.category === "Flower" ? product.package_size_grams ?? null : packCount(product);
  const sourcePackaged = sourceSize !== null;
  const flowerWeights = useMemo(() => existingPackageWeights(products), [products]);
  const targetSize = sourcePackaged ? null : Number(sizeInput);
  const packageCount = Number(quantityInput);
  const conversionSize = sourcePackaged ? sourceSize : targetSize;
  const sourceQuantity = sourcePackaged ? packageCount : packageCount * (targetSize ?? 0);
  const targetQuantity = sourcePackaged ? packageCount * sourceSize : packageCount;
  const available = locations[product.id]?.[location] ?? 0;
  const validSize = sourcePackaged || (product.category === "Flower"
    ? flowerWeights.includes(targetSize ?? 0)
    : Number.isSafeInteger(targetSize) && (targetSize ?? 0) >= 2 && (targetSize ?? 0) <= 100000);
  const validQuantity = Number.isSafeInteger(packageCount) && packageCount > 0 && packageCount <= 100000
    && Number.isSafeInteger(sourceQuantity) && Number.isSafeInteger(targetQuantity)
    && sourceQuantity <= available && targetQuantity <= 1000000;
  const targetName = sourcePackaged ? baseName(product) : `${baseName(product)} – ${conversionSize}${product.category === "Flower" ? "g" : " pack"}`;
  const existingTarget = products.find(candidate => candidate.id !== product.id && sameFamily(candidate, product)
    && (product.category === "Flower" ? candidate.package_size_grams ?? null : packCount(candidate)) === targetSize);
  const needsPrice = !existingTarget;
  const suggestedPrice = sourcePackaged ? Number((product.price / sourceSize).toFixed(2)) : Number((product.price * (targetSize || 1)).toFixed(2));
  const enteredPrice = priceInput === "" ? suggestedPrice : Number(priceInput);
  const validPrice = !needsPrice || (Number.isFinite(enteredPrice) && enteredPrice >= 0 && enteredPrice <= 1000000 && Math.round(enteredPrice * 100) === enteredPrice * 100);
  const canSubmit = validSize && validQuantity && validPrice && !pending;
  const field = "min-h-11 w-full rounded-xl border border-emerald-300/35 bg-[#071d12] px-3 py-2 text-sm text-white outline-none focus:border-emerald-200 focus:ring-2 focus:ring-emerald-300/20";

  function submit() {
    if (!canSubmit) return;
    setError("");
    startTransition(async () => {
      const result = await convertProductPackagingAction({ requestId, sourceProductId: product.id,
        targetPackageSize: targetSize, packageCount, location, newVariantPrice: needsPrice ? enteredPrice : null });
      if (!result.ok) { setError(result.message); setRequestId(crypto.randomUUID()); return; }
      onSuccess(`${result.message} Reference ${result.result.reference}.`);
      onClose();
      if (!products.some(item => item.id === result.result.targetProductId)) {
        window.setTimeout(() => window.location.reload(), 1200);
      } else {
        router.refresh();
      }
    });
  }

  return <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/80 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Package Product">
    <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-emerald-300/45 bg-[linear-gradient(145deg,rgba(11,44,27,0.98),rgba(4,20,12,0.98))] p-5 text-white shadow-[0_30px_90px_rgba(0,0,0,0.7)] backdrop-blur-xl sm:p-6">
      <div className="flex items-start gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={getProductImage(product)} alt="" className="size-20 shrink-0 rounded-xl border border-emerald-300/40 bg-[#08170e] object-cover sm:size-24" />
        <div className="min-w-0 flex-1"><h2 className="break-words text-2xl font-extrabold">{product.product_name}</h2><div className="mt-2 flex flex-wrap gap-2 text-xs font-bold"><span className="rounded-full border border-emerald-300/40 bg-emerald-700/45 px-2.5 py-1">{product.category}</span><span className="rounded-full border border-emerald-300/40 bg-emerald-700/30 px-2.5 py-1">{product.subcategory}</span></div><p className="mt-2 text-sm text-emerald-100/75">Current packaging: {sourcePackaged ? `${sourceSize}${product.category === "Flower" ? "g" : " per pack"}` : product.category === "Flower" ? "Loose grams" : "Individual pre-rolls"}</p></div>
        <button type="button" onClick={onClose} aria-label="Close packaging" className="rounded-lg border border-white/25 p-2 hover:bg-white/10"><X size={20} /></button>
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm font-semibold">Stock location<select className={field} value={location} onChange={event => { setLocation(event.target.value as "bank" | "floor"); setRequestId(crypto.randomUUID()); }}><option value="bank">Bank</option><option value="floor">Floor</option></select></label>
        <div className="rounded-xl border border-emerald-300/25 bg-[#123a25] p-3"><p className="text-xs font-semibold uppercase text-emerald-100/70">Available inventory</p><p className="mt-1 text-xl font-extrabold text-lime-200">{available} {sourcePackaged ? "packages" : product.category === "Flower" ? "grams" : "pre-rolls"}</p><p className="text-xs text-emerald-100/60">Reserved stock is excluded.</p></div>
        {sourcePackaged ? <div className="rounded-xl border border-emerald-300/25 bg-[#123a25] p-3 text-sm"><p className="font-semibold text-emerald-100/70">Packaging selection</p><p className="mt-1 font-bold">Convert to loose {product.category === "Flower" ? "grams" : "pre-rolls"}</p></div> : <label className="grid gap-1.5 text-sm font-semibold">Packaging selection{product.category === "Flower" ? <select className={field} value={sizeInput} onChange={event => { setSizeInput(event.target.value); setRequestId(crypto.randomUUID()); }}><option value="">Select package size</option>{flowerWeights.map(weight => <option key={weight} value={weight}>{weight}g package</option>)}</select> : <input className={field} type="number" min="2" max="100000" step="1" value={sizeInput} onChange={event => { setSizeInput(event.target.value); setRequestId(crypto.randomUUID()); }} placeholder="Pre-rolls per package" />}</label>}
        <label className="grid gap-1.5 text-sm font-semibold">Quantity to convert (packages)<input className={field} type="number" min="1" max="100000" step="1" value={quantityInput} onChange={event => { setQuantityInput(event.target.value); setRequestId(crypto.randomUUID()); }} /></label>
        {needsPrice && validSize && <label className="grid gap-1.5 text-sm font-semibold">New variant selling price<input className={field} type="number" min="0" max="1000000" step="0.01" value={priceInput} onChange={event => setPriceInput(event.target.value)} placeholder={String(suggestedPrice)} /><span className="text-xs font-normal text-emerald-100/65">Suggested from the source price. Review before creating the variant.</span></label>}
      </div>
      {!sourcePackaged && product.category === "Flower" && flowerWeights.length === 0 && <p className="mt-3 rounded-lg border border-amber-300/30 bg-amber-900/20 p-3 text-sm text-amber-100">No supported Flower package sizes exist yet. Create a package variant through Add Stock first.</p>}
      {validSize && <div className="mt-5 rounded-xl border border-emerald-300/30 bg-[#103221] p-4"><h3 className="flex items-center gap-2 font-bold"><Package size={18} />Inventory conversion preview</h3><p className="mt-3 break-words text-sm text-emerald-100/80">{product.product_name} <ArrowRight size={15} className="inline" /> {existingTarget?.product_name ?? targetName}</p><div className="mt-3 grid gap-2 text-sm sm:grid-cols-2"><p>Source: <strong>{available} → {validQuantity ? available - sourceQuantity : "—"}</strong></p><p>Destination: <strong>{existingTarget ? locations[existingTarget.id]?.[location] ?? 0 : 0} → {validQuantity ? (existingTarget ? locations[existingTarget.id]?.[location] ?? 0 : 0) + targetQuantity : "—"}</strong></p></div><p className="mt-2 text-xs text-emerald-100/65">{validQuantity ? `${sourceQuantity} source units become ${targetQuantity} destination units at the same stock location.` : "Enter a quantity within the available unreserved stock."}</p></div>}
      {error && <p role="alert" className="mt-4 rounded-lg border border-red-300/40 bg-red-950/60 p-3 text-sm text-red-100">{error}</p>}
      <div className="mt-5 flex justify-end gap-2 border-t border-emerald-300/20 pt-4"><button type="button" onClick={onClose} className="rounded-xl border border-white/30 px-4 py-2.5 font-semibold hover:bg-white/10">Cancel</button><button type="button" disabled={!canSubmit} onClick={submit} className="inline-flex items-center gap-2 rounded-xl border border-emerald-300/50 bg-emerald-600 px-5 py-2.5 font-extrabold hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40"><Package size={17} />{pending ? "Packaging…" : "Confirm Packaging"}</button></div>
    </div>
  </div>;
}
