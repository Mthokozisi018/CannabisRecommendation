"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Package, X } from "lucide-react";
import { convertProductPackagingAction, savePackagingConfigurationAction } from "@/app/dashboard/manager/inventory/package-actions";
import { isValidPackageWeight, packageFamilyName } from "@/lib/manager/package-sizes";
import type { PackagingConfiguration } from "@/lib/manager/packaging-configurations";
import type { ManagerInventoryProduct } from "@/lib/manager/data";
import type { StockLocation } from "@/lib/manager/stock-locations";
import { getProductImage } from "@/lib/product-images";

function packCount(product: ManagerInventoryProduct) {
  const value = Number(product.facet_values?.packageCount);
  return product.category === "Pre-Rolls" && Number.isSafeInteger(value) && value > 1 ? value : null;
}
function sameFamily(a: ManagerInventoryProduct, b: ManagerInventoryProduct) {
  return a.category === b.category && a.subcategory === b.subcategory && a.cultivation_type === b.cultivation_type
    && a.thc_per_unit_mg === b.thc_per_unit_mg
    && a.thc_per_packet_mg === b.thc_per_packet_mg
    && JSON.stringify({ ...a.facet_values, packageCount: undefined }) === JSON.stringify({ ...b.facet_values, packageCount: undefined })
    && packageFamilyName(a).toLocaleLowerCase() === packageFamilyName(b).toLocaleLowerCase();
}

export function PackageProductDialog({ product, products, configurations = [], locations, onClose, onSuccess, demo }: {
  product: ManagerInventoryProduct;
  products: ManagerInventoryProduct[];
  configurations?: PackagingConfiguration[];
  locations: Record<string, StockLocation>;
  onClose: () => void;
  onSuccess: (message: string) => void;
  demo?: { savePackage: (name: string, weightGrams: number) => PackagingConfiguration; convert: (input: { sourceProductId: string; targetPackageSize: number | null; packageCount: number; location: "bank" | "floor"; newVariantPrice: number | null }) => { ok: boolean; message: string; targetProductId: string; reference: string } };
}) {
  const router = useRouter();
  const [location, setLocation] = useState<"bank" | "floor">("bank");
  const [sizeInput, setSizeInput] = useState("");
  const [quantityInput, setQuantityInput] = useState("");
  const [priceInput, setPriceInput] = useState("");
  const [savedPackages, setSavedPackages] = useState(configurations);
  const [creatingPackage, setCreatingPackage] = useState(false);
  const [packageName, setPackageName] = useState("");
  const [packageWeight, setPackageWeight] = useState("");
  const [packageError, setPackageError] = useState("");
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const [savingPackage, startSavingPackage] = useTransition();
  const submittingRef = useRef(false);
  const savingRef = useRef(false);
  const sourceSize = product.category === "Flower" ? product.package_size_grams ?? null : packCount(product);
  const sourcePackaged = sourceSize !== null;
  const flowerWeights = useMemo(() => savedPackages.map(item => item.weightGrams), [savedPackages]);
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
  const targetName = sourcePackaged ? packageFamilyName(product) : `${packageFamilyName(product)} - ${conversionSize}${product.category === "Flower" ? "g" : " pack"}`;
  const existingTarget = products.find(candidate => candidate.id !== product.id && sameFamily(candidate, product)
    && (product.category === "Flower" ? candidate.package_size_grams ?? null : packCount(candidate)) === targetSize);
  const needsPrice = !existingTarget;
  const suggestedPrice = sourcePackaged ? Number((product.price / sourceSize).toFixed(2)) : Number((product.price * (targetSize || 1)).toFixed(2));
  const enteredPrice = priceInput === "" ? suggestedPrice : Number(priceInput);
  const validPrice = !needsPrice || (Number.isFinite(enteredPrice) && enteredPrice > 0 && enteredPrice <= 1000000
    && Math.abs(enteredPrice * 100 - Math.round(enteredPrice * 100)) < 0.000001);
  const canSubmit = validSize && validQuantity && validPrice && !pending && !savingPackage && !creatingPackage;
  const destinationBefore = existingTarget ? locations[existingTarget.id]?.[location] ?? 0 : 0;
  const field = "min-h-11 w-full rounded-xl border border-emerald-300/35 bg-[#071d12] px-3 py-2 text-sm text-white outline-none focus:border-emerald-200 focus:ring-2 focus:ring-emerald-300/20";

  function savePackage() {
    if (savingRef.current || savingPackage) return;
    const name = packageName.trim();
    if (!name || name.length > 80 || !isValidPackageWeight(packageWeight)) {
      setPackageError("Enter a package name and a positive weight with up to three decimal places.");
      return;
    }
    const weightGrams = Number(packageWeight);
    if (savedPackages.some(item => item.weightGrams === weightGrams || item.name.toLowerCase() === name.toLowerCase())) {
      setPackageError("That package name or weight is already saved. Select it from the list.");
      return;
    }
    savingRef.current = true;
    setPackageError("");
    startSavingPackage(async () => {
      try {
        const result = demo ? { ok: true as const, configuration: demo.savePackage(name, weightGrams), message: "Package saved." } : await savePackagingConfigurationAction({ name, weightGrams });
        if (!result.ok) { setPackageError(result.message); return; }
        setSavedPackages(current => [...current, result.configuration].sort((a, b) => a.weightGrams - b.weightGrams));
        setSizeInput(String(result.configuration.weightGrams));
        setCreatingPackage(false);
        setPackageName("");
        setPackageWeight("");
        setPriceInput("");
        setRequestId(crypto.randomUUID());
      } finally { savingRef.current = false; }
    });
  }

  function submit() {
    if (!canSubmit || submittingRef.current) return;
    submittingRef.current = true;
    setError("");
    startTransition(async () => {
      try {
        const result = demo ? (() => { const value = demo.convert({ sourceProductId: product.id, targetPackageSize: targetSize, packageCount, location, newVariantPrice: needsPrice ? enteredPrice : null }); return { ...value, result: { targetProductId: value.targetProductId, reference: value.reference } }; })() : await convertProductPackagingAction({ requestId, sourceProductId: product.id,
          targetPackageSize: targetSize, packageCount, location, newVariantPrice: needsPrice ? enteredPrice : null });
        if (!result.ok) { setError(result.message); return; }
        onSuccess(`${result.message} Reference ${result.result.reference}.`);
        onClose();
        if (demo) return;
        if (!products.some(item => item.id === result.result.targetProductId)) {
          window.setTimeout(() => window.location.reload(), 1200);
        } else {
          router.refresh();
        }
      } catch { setError("Packaging could not be completed. Retry to check the same request safely."); }
      finally { submittingRef.current = false; }
    });
  }

  const money = (value: number) => `R ${value.toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const selectedPackage = savedPackages.find(item => item.weightGrams === targetSize);
  const previewValue = (value: number) => validQuantity ? String(value) : "--";
  const previewQuantity = (value: number, unit: string) => validQuantity ? `${value}${unit}` : "--";

  return <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/80 p-2 backdrop-blur-sm sm:p-4" role="dialog" aria-modal="true" aria-label="Package Product">
    <div className="max-h-[94dvh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-emerald-300/45 bg-[linear-gradient(145deg,rgba(11,44,27,0.98),rgba(4,20,12,0.98))] p-4 text-white shadow-[0_30px_90px_rgba(0,0,0,0.7)] sm:p-6">
      <div className="flex items-start gap-3 sm:gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={getProductImage(product)} alt="" className="size-16 shrink-0 rounded-xl border border-emerald-300/40 bg-[#08170e] object-cover sm:size-20" />
        <div className="min-w-0 flex-1"><h2 className="break-words text-xl font-extrabold leading-tight sm:text-2xl">Package Product</h2><p className="mt-1 break-words text-sm font-semibold text-emerald-100">{product.product_name}</p><p className="mt-1 text-xs text-emerald-100/65">{product.category} / {product.subcategory} / {sourcePackaged ? `${sourceSize}${product.category === "Flower" ? "g bag" : " per pack"}` : product.category === "Flower" ? "Loose grams" : "Individual pre-rolls"}</p></div>
        <button type="button" onClick={onClose} aria-label="Close packaging" className="shrink-0 rounded-lg border border-white/25 p-2 hover:bg-white/10"><X size={20} /></button>
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <label className="grid min-w-0 gap-1.5 text-sm font-semibold">Stock location<select className={field} value={location} onChange={event => { setLocation(event.target.value as "bank" | "floor"); setRequestId(crypto.randomUUID()); }}><option value="bank">Bank</option><option value="floor">Floor</option></select></label>
        <div className="rounded-xl border border-emerald-300/25 bg-[#123a25] p-3"><p className="text-xs font-semibold uppercase tracking-wide text-emerald-100/70">Available unreserved stock</p><p className="mt-1 text-xl font-extrabold text-lime-200">{available} {sourcePackaged ? "bags" : product.category === "Flower" ? "grams" : "pre-rolls"}</p><p className="text-xs text-emerald-100/60">Bank and Floor are counted separately.</p></div>
        {sourcePackaged ? <div className="rounded-xl border border-emerald-300/25 bg-[#123a25] p-3 text-sm"><p className="font-semibold text-emerald-100/70">Packaging selection</p><p className="mt-1 font-bold">Convert to loose {product.category === "Flower" ? "grams" : "pre-rolls"}</p></div> : product.category === "Flower" ? <label className="grid min-w-0 gap-1.5 text-sm font-semibold">Packaging Selection<select className={field} value={creatingPackage ? "__create__" : sizeInput} onChange={event => { const create = event.target.value === "__create__"; setCreatingPackage(create); setSizeInput(create ? "" : event.target.value); setPackageError(""); setPriceInput(""); setRequestId(crypto.randomUUID()); }}><option value="">Select a saved package</option>{savedPackages.map(item => <option key={item.id} value={item.weightGrams}>{item.name} / {item.weightGrams}g</option>)}<option value="__create__">+ Create New Package</option></select></label> : <label className="grid min-w-0 gap-1.5 text-sm font-semibold">Packaging selection<input className={field} type="number" min="2" max="100000" step="1" value={sizeInput} onChange={event => { setSizeInput(event.target.value); setRequestId(crypto.randomUUID()); }} placeholder="Pre-rolls per package" /></label>}
        <label className="grid min-w-0 gap-1.5 text-sm font-semibold">Bags<input className={field} type="number" inputMode="numeric" min="1" max="100000" step="1" value={quantityInput} onChange={event => { setQuantityInput(event.target.value); setRequestId(crypto.randomUUID()); }} /></label>
        {needsPrice && validSize && <label className="grid min-w-0 gap-1.5 text-sm font-semibold">{sourcePackaged ? "New loose selling price" : "New bag selling price"}<input className={field} type="number" inputMode="decimal" min="0.01" max="1000000" step="0.01" value={priceInput} onChange={event => { setPriceInput(event.target.value); setRequestId(crypto.randomUUID()); }} placeholder={String(suggestedPrice)} /><span className="text-xs font-normal text-emerald-100/65">{sourcePackaged ? "Price per loose unit." : `Price for one complete bag. Suggested: ${money(suggestedPrice)}.`}</span></label>}
      </div>
      {creatingPackage && <div className="mt-3 rounded-xl border border-emerald-300/30 bg-[#103221] p-3"><h3 className="text-sm font-bold">Create New Package</h3><div className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_auto]"><label className="grid gap-1 text-xs font-semibold">Package name<input className={field} maxLength={80} value={packageName} onChange={event => setPackageName(event.target.value)} placeholder="e.g. 5g bag" /></label><label className="grid gap-1 text-xs font-semibold">Weight per package (g)<input className={field} type="number" inputMode="decimal" min="0.001" max="1000000" step="0.001" value={packageWeight} onChange={event => setPackageWeight(event.target.value)} placeholder="5" /></label><button type="button" disabled={savingPackage} onClick={savePackage} className="self-end rounded-xl border border-emerald-300/50 bg-emerald-600 px-4 py-3 text-sm font-bold hover:bg-emerald-500 disabled:opacity-50">{savingPackage ? "Saving..." : "Save Package"}</button></div>{packageError && <p role="alert" className="mt-2 text-xs text-red-200">{packageError}</p>}</div>}
      {!sourcePackaged && product.category === "Flower" && flowerWeights.length === 0 && !creatingPackage && <p className="mt-3 text-xs text-emerald-100/70">No package sizes saved yet. Select Create New Package to add the first one.</p>}
      <div className="mt-4 rounded-xl border border-emerald-300/30 bg-[#103221] p-3 sm:p-4"><h3 className="flex items-center gap-2 text-sm font-bold"><Package size={17} />Inventory conversion preview</h3><p className="mt-2 break-words text-xs text-emerald-100/75">{product.product_name} <ArrowRight size={14} className="inline" /> {existingTarget?.product_name ?? (validSize ? targetName : "Select a package")}</p><div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
        <PreviewItem label={sourcePackaged ? "Available bags" : "Available loose stock"} value={`${available} ${sourcePackaged ? "bags" : product.category === "Flower" ? "g" : "units"}`} />
        <PreviewItem label="Selected package" value={sourcePackaged ? `${sourceSize}${product.category === "Flower" ? "g" : " per pack"}` : selectedPackage ? `${selectedPackage.name} ? ${selectedPackage.weightGrams}g` : validSize ? `${targetSize} per pack` : "--"} />
        <PreviewItem label="Bags" value={Number.isSafeInteger(packageCount) && packageCount > 0 ? String(packageCount) : "--"} />
        <PreviewItem label={sourcePackaged ? "Loose units created" : "Grams consumed"} value={previewQuantity(sourcePackaged ? targetQuantity : sourceQuantity, product.category === "Flower" ? "g" : " units")} />
        <PreviewItem label={sourcePackaged ? "Bags remaining" : "Remaining loose stock"} value={previewQuantity(available - sourceQuantity, sourcePackaged ? " bags" : product.category === "Flower" ? "g" : " units")} />
        <PreviewItem label={sourcePackaged ? "Loose stock before to after" : "Packaged stock before to after"} value={`${destinationBefore} to ${previewValue(destinationBefore + targetQuantity)}`} />
        <PreviewItem label={sourcePackaged ? "Selling price per loose unit" : "Selling price per bag"} value={validSize ? money(needsPrice ? enteredPrice : existingTarget?.price ?? 0) : "--"} />
      </div>{!validQuantity && quantityInput && <p className="mt-2 text-xs text-amber-100">Enter positive whole bags within the available unreserved stock. Fractional package weights must total whole stock grams.</p>}</div>
      {error && <p role="alert" className="mt-4 rounded-lg border border-red-300/40 bg-red-950/60 p-3 text-sm text-red-100">{error}</p>}
      <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-emerald-300/20 pt-4"><button type="button" onClick={onClose} className="rounded-xl border border-white/30 px-4 py-2.5 font-semibold hover:bg-white/10">Cancel</button><button type="button" disabled={!canSubmit} onClick={submit} className="inline-flex items-center gap-2 rounded-xl border border-emerald-300/50 bg-emerald-600 px-5 py-2.5 font-extrabold hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40"><Package size={17} />{pending ? "Packaging..." : "Confirm Packaging"}</button></div>
    </div>
  </div>;
}

function PreviewItem({ label, value }: { label: string; value: string }) {
  return <div className="min-w-0 rounded-lg border border-emerald-200/15 bg-black/15 px-2.5 py-2"><p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-100/65">{label}</p><p className="mt-1 break-words text-sm font-bold text-white">{value}</p></div>;
}
