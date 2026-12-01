"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { Route } from "next";
import { receiveStockBatchAction } from "@/app/dashboard/manager/inventory/manage/batch-actions";
import { CULTIVATION_TYPES, PRODUCT_CATEGORIES, PRODUCT_SUBCATEGORIES, type ProductCategory } from "@/lib/manager/options";
import type { AddStockSupplier } from "@/lib/manager/add-stock-suppliers";
import type { ManagerInventoryProduct } from "@/lib/manager/data";
import { existingPackageWeights, isValidPackageWeight, MAX_PACKAGE_WEIGHT_GRAMS, packageWeightLabel } from "@/lib/manager/package-sizes";
import { formatPackagedProductName, normalizeProductName } from "@/lib/manager/product-names";
import { SupplierRegistration } from "@/components/manager/forms/AddStockForm";

type Row = { id: string; category: ProductCategory | ""; subcategory: string; cultivationType: string;
  productId: string; productName: string; packageSizeGrams: string; customPackaging: boolean; quantity: string;
  sellingPrice: string; unitCost: string; acquisitionType: "purchase" | "consignment";
  thcPerUnitMg: string; thcPerPacketMg: string };
const newRow = (): Row => ({ id: crypto.randomUUID(), category: "", subcategory: "", cultivationType: "", productId: "", productName: "", packageSizeGrams: "", customPackaging: false, quantity: "", sellingPrice: "", unitCost: "", acquisitionType: "purchase", thcPerUnitMg: "", thcPerPacketMg: "" });
const field = "min-h-10 w-full rounded-lg border border-emerald-300/35 bg-[#0b2115] px-3 py-2 text-white outline-none focus:border-lime-300";
const label = "grid min-w-0 gap-1 text-xs font-semibold text-white/80";
const decimal = (value: string) => /^\d+(\.\d{1,2})?$/.test(value) && Number(value) <= 1000000;
const validPackaging = (row: Row, packageWeights: number[]) => row.category !== "Flower" || Boolean(row.productId) ||
  (row.customPackaging ? isValidPackageWeight(row.packageSizeGrams) && !packageWeights.includes(Number(row.packageSizeGrams)) :
    row.packageSizeGrams === "" || packageWeights.includes(Number(row.packageSizeGrams)));
function reviewProductName(row: Row, products: ManagerInventoryProduct[]) {
  if (row.productId) return products.find(item => item.id === row.productId)?.product_name ?? row.productName;
  return row.packageSizeGrams ? formatPackagedProductName(row.productName, row.packageSizeGrams) : normalizeProductName(row.productName);
}

export function BatchAddStockForm({ products, suppliers, storeName, backHref }: {
  products: ManagerInventoryProduct[]; suppliers: AddStockSupplier[]; storeName: string; backHref: Route;
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [supplierId, setSupplierId] = useState("");
  const [localSuppliers, setLocalSuppliers] = useState(suppliers);
  const [supplierDialog, setSupplierDialog] = useState(false);
  const [rows, setRows] = useState<Row[]>([newRow()]);
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [review, setReview] = useState(false);
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const supplier = localSuppliers.find(item => item.id === supplierId);
  const packageWeights = useMemo(() => existingPackageWeights(products), [products]);
  const valid = Boolean(supplier && rows.length && rows.every(row => row.category && row.subcategory &&
    (row.productId || row.productName.trim()) && (/^[1-9]\d*$/.test(row.quantity)) &&
    decimal(row.sellingPrice) && decimal(row.unitCost) &&
    (!["Flower", "Pre-Rolls"].includes(row.category) || row.cultivationType) &&
    validPackaging(row, packageWeights)));
  const update = (id: string, patch: Partial<Row>) => { setMessage(""); setRows(current => current.map(row => row.id === id ? { ...row, ...patch } : row)); };
  const totalCost = useMemo(() => rows.reduce((sum, row) => sum + (Number(row.quantity) || 0) * (Number(row.unitCost) || 0), 0), [rows]);

  function submit() {
    if (!valid || !formRef.current) return;
    const form = new FormData(formRef.current);
    form.set("receipt", JSON.stringify({ requestId, supplierId, rows: rows.map(row => ({
      productId: row.productId || null, productName: row.productName.trim(), category: row.category,
      subcategory: row.subcategory, cultivationType: row.cultivationType || null,
      packageSizeGrams: row.packageSizeGrams ? Number(row.packageSizeGrams) : null,
      quantity: Number(row.quantity), sellingPrice: Number(row.sellingPrice), unitCost: Number(row.unitCost),
      acquisitionType: row.acquisitionType, thcPerUnitMg: row.thcPerUnitMg ? Number(row.thcPerUnitMg) : null,
      thcPerPacketMg: row.thcPerPacketMg ? Number(row.thcPerPacketMg) : null
    })) }));
    start(async () => {
      const result = await receiveStockBatchAction(form);
      setMessage(result.message); setReview(false);
      if (result.ok) { setRows([newRow()]); setRequestId(crypto.randomUUID()); formRef.current?.reset(); router.refresh(); }
    });
  }

  return <main className="min-h-screen bg-[#030a06] p-4 text-white sm:p-7">
    <div className="mx-auto max-w-6xl"><div className="mb-5 flex flex-wrap items-center justify-between gap-3"><Link href={backHref} className="rounded-lg border border-emerald-300/40 px-4 py-2">← Back to Dashboard</Link><span className="text-sm text-white/60">{storeName}</span></div>
      <h1 className="text-3xl font-extrabold text-lime-200">Add Stock</h1><p className="mt-1 text-white/65">Receive several products from one supplier in a single transaction. New receipts enter Bank stock.</p>
      <form ref={formRef} onSubmit={event => { event.preventDefault(); if (valid) setReview(true); }} className="mt-6 grid gap-4">
        <section className="rounded-xl border border-emerald-300/30 bg-[#0a170e] p-5"><h2 className="mb-4 text-lg font-bold">1. Select Supplier</h2><label className={label}>Supplier *<select className={field} value={supplierId} onChange={event => setSupplierId(event.target.value)} required><option value="">Select supplier</option>{localSuppliers.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><div className="mt-3 flex flex-wrap items-center gap-3"><button type="button" onClick={() => setSupplierDialog(true)} className="rounded-lg border border-lime-300/50 px-3 py-2 text-sm font-bold">New Supplier</button><p className="text-xs text-white/55">Manage existing records in <Link href="/dashboard/manager/suppliers" className="text-lime-200 underline">Supplier Management</Link>.</p></div></section>
        {supplier && <section className="grid gap-4"><div className="flex items-center justify-between"><h2 className="text-lg font-bold">2. Products and quantities</h2><button type="button" onClick={() => setRows(current => [...current, newRow()])} className="rounded-lg border border-lime-300/50 px-3 py-2 text-sm font-bold">+ Add Product</button></div>
          {rows.map((row, index) => { const matching = products.filter(product => product.category === row.category && (!row.subcategory || product.subcategory === row.subcategory) && (!row.cultivationType || product.cultivation_type === row.cultivationType)); return <article key={row.id} className="rounded-xl border border-emerald-300/30 bg-[#0a170e] p-5"><div className="mb-4 flex items-center justify-between"><h3 className="font-bold">Product {index + 1}</h3><button type="button" disabled={rows.length === 1} onClick={() => setRows(current => current.filter(item => item.id !== row.id))} className="text-sm text-red-200 disabled:opacity-40">Remove</button></div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"><label className={label}>Category *<select className={field} value={row.category} onChange={event => update(row.id, { category: event.target.value as ProductCategory, subcategory: "", cultivationType: "", productId: "", packageSizeGrams: "", customPackaging: false })} required><option value="">Select category</option>{PRODUCT_CATEGORIES.map(item => <option key={item}>{item}</option>)}</select></label>
              <label className={label}>Product Type *<select className={field} value={row.subcategory} onChange={event => update(row.id, { subcategory: event.target.value, productId: "" })} disabled={!row.category} required><option value="">Select type</option>{row.category && PRODUCT_SUBCATEGORIES[row.category].map(item => <option key={item}>{item}</option>)}</select></label>
              {["Flower", "Pre-Rolls"].includes(row.category) && <label className={label}>Cultivation Type *<select className={field} value={row.cultivationType} onChange={event => update(row.id, { cultivationType: event.target.value, productId: "" })} required><option value="">Select type</option>{CULTIVATION_TYPES.map(item => <option key={item}>{item}</option>)}</select></label>}
              <label className={label}>Existing Product or New<select className={field} value={row.productId} onChange={event => { const product = products.find(item => item.id === event.target.value); update(row.id, { productId: event.target.value, productName: product?.product_name ?? "", sellingPrice: product ? String(product.price) : "", packageSizeGrams: product?.package_size_grams ? String(product.package_size_grams) : "", customPackaging: false }); }}><option value="">Create new product</option>{matching.map(product => <option key={product.id} value={product.id}>{product.product_name}{product.package_size_grams ? ` · ${product.package_size_grams}g` : ""}</option>)}</select></label>
              {!row.productId && <label className={label}>Product Name *<input className={field} maxLength={160} value={row.productName} onChange={event => update(row.id, { productName: event.target.value })} required /></label>}
              {row.category === "Flower" && <div className="grid gap-2"><label className={label}>Packaging<select className={field} disabled={Boolean(row.productId)} value={row.customPackaging ? "custom" : row.packageSizeGrams} onChange={event => update(row.id, { customPackaging: event.target.value === "custom", packageSizeGrams: event.target.value === "custom" ? "" : event.target.value })}><option value="">Loose grams</option>{packageWeights.map(weight => <option key={weight} value={weight}>{packageWeightLabel(weight)}</option>)}<option value="custom">Custom weight</option></select></label>{row.customPackaging && !row.productId && <label className={label}>Custom packaging weight (g) *<input className={field} type="number" min="0.001" max={MAX_PACKAGE_WEIGHT_GRAMS} step="any" value={row.packageSizeGrams} onChange={event => update(row.id, { packageSizeGrams: event.target.value })} />{isValidPackageWeight(row.packageSizeGrams) && !packageWeights.includes(Number(row.packageSizeGrams)) && <span>{packageWeightLabel(row.packageSizeGrams)}</span>}{packageWeights.includes(Number(row.packageSizeGrams)) && <span>This size already exists. Select it above.</span>}</label>}</div>}
              {row.category === "Edibles" && !row.productId && <><label className={label}>THC per unit (mg)<input className={field} type="number" min="0" value={row.thcPerUnitMg} onChange={event => update(row.id, { thcPerUnitMg: event.target.value })} /></label><label className={label}>THC per pack (mg)<input className={field} type="number" min="0" value={row.thcPerPacketMg} onChange={event => update(row.id, { thcPerPacketMg: event.target.value })} /></label></>}
              <label className={label}>Quantity ({row.category === "Flower" && !row.packageSizeGrams ? "grams" : "packages or units"}) *<input className={field} type="number" min="1" step="1" value={row.quantity} onChange={event => update(row.id, { quantity: event.target.value })} required /></label>
              <label className={label}>Selling Price (ZAR) *<input className={field} type="number" min="0" step="0.01" value={row.sellingPrice} onChange={event => update(row.id, { sellingPrice: event.target.value })} required /></label>
              <label className={label}>Supplier Unit Cost (ZAR) *<input className={field} type="number" min="0" step="0.01" value={row.unitCost} onChange={event => update(row.id, { unitCost: event.target.value })} required /></label>
              <label className={label}>Supply Arrangement<select className={field} value={row.acquisitionType} onChange={event => update(row.id, { acquisitionType: event.target.value as Row["acquisitionType"] })}><option value="purchase">Ordinary purchase</option><option value="consignment">Consignment</option></select></label>
              <label className={label}>Product Picture (optional)<input className={field} name={`image-${index}`} type="file" accept="image/png,image/jpeg,image/webp" /></label>
            </div>
          </article>; })}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-300/30 bg-[#0a170e] p-5"><p className="font-bold">{rows.length} product{rows.length === 1 ? "" : "s"} · Supplier cost R {totalCost.toFixed(2)}</p><button type="submit" disabled={!valid || pending} className="rounded-lg bg-lime-400 px-6 py-3 font-extrabold text-black disabled:opacity-50">Review Stock Entry</button></div></section>}
        {message && <p role="status" className="rounded-lg border border-emerald-300/30 bg-[#0a170e] p-3">{message}</p>}
      </form>
    </div>
    {review && <div role="dialog" aria-modal="true" aria-label="Review stock entry" className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-4"><div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border border-lime-300/50 bg-[#0b190f] p-6"><h2 className="text-xl font-bold">Review Stock Entry</h2><p className="mt-2">Supplier: {supplier?.name}</p><p>Destination: Bank</p><ul className="mt-3 list-inside list-disc space-y-1 text-sm">{rows.map(row => <li key={row.id}>{reviewProductName(row, products)} · {row.quantity} {row.category === "Flower" && !row.packageSizeGrams ? "grams" : "units"} · R {row.sellingPrice} retail · {row.acquisitionType}</li>)}</ul><p className="mt-3 font-bold">Supplier cost: R {totalCost.toFixed(2)}</p><div className="mt-5 flex gap-2"><button onClick={submit} disabled={pending} className="rounded bg-lime-400 px-4 py-2 font-bold text-black">{pending ? "Saving..." : "Confirm and Save"}</button><button onClick={() => setReview(false)} disabled={pending} className="rounded border border-white/30 px-4 py-2">Back</button></div></div></div>}
    {supplierDialog && <SupplierRegistration category="" subcategory="" onClose={() => setSupplierDialog(false)} onSaved={created => { setLocalSuppliers(current => [...current.filter(item => item.id !== created.id), created]); setSupplierId(created.id); setSupplierDialog(false); }} />}
  </main>;
}
