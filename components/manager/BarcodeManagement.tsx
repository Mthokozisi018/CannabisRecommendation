"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import JsBarcode from "jsbarcode";
import { Barcode, Check, ChevronLeft, ChevronRight, Pencil, Plus, Printer, ScanBarcode, X } from "lucide-react";
import { generateInternalBarcodeAction, saveProductBarcodeAction, setProductBarcodeActiveAction } from "@/app/dashboard/manager/inventory/manage/actions";
import { ManagerBarcodeScannerTest } from "@/components/manager/ManagerBarcodeScannerTest";
import { barcodeError, normalizeBarcode } from "@/lib/barcodes";
import { isProductCategory, type ProductCategory } from "@/lib/manager/options";
import { packageFamilyName } from "@/lib/manager/package-sizes";
import type { ManagerInventoryProduct } from "@/lib/manager/data";

type Mode = "register" | "generate" | "manage" | "test" | null;
type Status = "active" | "inactive" | "missing";
const PAGE_SIZE = 25;
const button = "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-emerald-300/45 bg-[#0c3522] px-3 py-2 text-sm font-bold text-white transition hover:border-emerald-200 hover:bg-[#155237] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-200 disabled:cursor-not-allowed disabled:opacity-50";
const field = "min-h-10 w-full min-w-0 rounded-lg border border-emerald-300/35 bg-[#081d14] px-3 py-2 text-sm text-white outline-none placeholder:text-white/45 focus:border-emerald-200";
const filterField = `${field} mt-1 px-1.5 text-[11px]`;

export function barcodeProductStatus(product: ManagerInventoryProduct): Status {
  if (!product.barcode) return "missing";
  return product.barcode_active === false ? "inactive" : "active";
}

function packaging(product: ManagerInventoryProduct) {
  if (product.package_size_grams) return `${product.package_size_grams}g`;
  if (product.category === "Flower") return "Loose grams";
  const size = product.facet_values?.packageCount;
  return size ? `${size} per pack` : "Standard";
}

function productGroupKey(product: ManagerInventoryProduct) {
  return JSON.stringify([packageFamilyName(product).toLocaleLowerCase(), product.category, product.subcategory,
    product.cultivation_type, product.thc_per_unit_mg, product.thc_per_packet_mg,
    JSON.stringify({ ...product.facet_values, packageCount: undefined })]);
}

function BarcodePreview({ value }: { value: string }) {
  const svgRef = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (!svgRef.current || !value) return;
    try { JsBarcode(svgRef.current, value, { format: "CODE128", lineColor: "#07170e", background: "#ffffff", height: 64, width: 2, fontSize: 14, margin: 12 }); }
    catch { svgRef.current.replaceChildren(); }
  }, [value]);
  return <div className="max-w-full overflow-x-auto rounded-xl bg-white p-2"><svg ref={svgRef} role="img" aria-label={`Code 128 barcode ${value}`} className="mx-auto max-w-full" /></div>;
}

export function BarcodeManagement({ products, onProductChanged, demo }: {
  products: ManagerInventoryProduct[];
  onProductChanged: (id: string, update: Pick<ManagerInventoryProduct, "barcode" | "barcode_active" | "barcode_source">) => void;
  demo?: { generate: () => string; save: (id: string, barcode: string, source: "manufacturer" | "internal") => { ok: boolean; message: string; barcode: string; barcodeSource: "manufacturer" | "internal" }; setActive: (id: string, active: boolean) => { ok: boolean; message: string } };
}) {
  const sellable = useMemo(() => products.filter(product => product.product_status === "active" && product.is_visible_on_pos !== false), [products]);
  const [mode, setMode] = useState<Mode>(null);
  const [managedId, setManagedId] = useState("");
  const [category, setCategory] = useState<ProductCategory | "">("");
  const [subcategory, setSubcategory] = useState("");
  const [productKey, setProductKey] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [barcode, setBarcode] = useState("");
  const [generated, setGenerated] = useState("");
  const [filterCategory, setFilterCategory] = useState("");
  const [filterSubcategory, setFilterSubcategory] = useState("");
  const [filterProductKey, setFilterProductKey] = useState("");
  const [filterPackaging, setFilterPackaging] = useState("");
  const [status, setStatus] = useState("all");
  const [sort, setSort] = useState("name");
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const printRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const selected = sellable.find(product => product.id === (mode === "manage" ? managedId : selectedId));
  const groups = useMemo(() => [...new Map(sellable.map(product => {
    const key = productGroupKey(product);
    return [key, { key, name: packageFamilyName(product), category: product.category, subcategory: product.subcategory, cultivationType: product.cultivation_type }] as const;
  })).values()].sort((a, b) => a.name.localeCompare(b.name)), [sellable]);
  const categories = [...new Set(groups.map(group => group.category))].sort();
  const subcategories = [...new Set(groups.filter(group => group.category === category).map(group => group.subcategory || "__none__"))].sort();
  const registerGroups = groups.filter(group => group.category === category && (group.subcategory || "__none__") === subcategory);
  const variants = sellable.filter(product => productGroupKey(product) === productKey);
  const selectionReady = Boolean(category && subcategory);
  const registerSelectionValid = mode !== "register" && mode !== "generate" || Boolean(selectionReady && registerGroups.some(group => group.key === productKey) && variants.some(product => product.id === selectedId));
  const filterSubcategories = [...new Set(groups.filter(group => !filterCategory || group.category === filterCategory).map(group => group.subcategory || "__none__"))].sort();
  const filterGroups = groups.filter(group => (!filterCategory || group.category === filterCategory) && (!filterSubcategory || (group.subcategory || "__none__") === filterSubcategory));
  const filterVariants = sellable.filter(product => (!filterCategory || product.category === filterCategory) && (!filterSubcategory || (product.subcategory || "__none__") === filterSubcategory) && (!filterProductKey || productGroupKey(product) === filterProductKey));
  const filterPackagings = [...new Set(filterVariants.map(packaging))].sort();
  const filtered = useMemo(() => {
    return sellable.filter(product => (status === "all" || barcodeProductStatus(product) === status)
      && (!filterCategory || product.category === filterCategory)
      && (!filterSubcategory || (product.subcategory || "__none__") === filterSubcategory)
      && (!filterProductKey || productGroupKey(product) === filterProductKey)
      && (!filterPackaging || packaging(product) === filterPackaging))
      .sort((a, b) => sort === "category" ? a.category.localeCompare(b.category) || a.product_name.localeCompare(b.product_name)
        : sort === "status" ? barcodeProductStatus(a).localeCompare(barcodeProductStatus(b)) || a.product_name.localeCompare(b.product_name)
        : a.product_name.localeCompare(b.product_name) || packaging(a).localeCompare(packaging(b)));
  }, [sellable, filterCategory, filterSubcategory, filterProductKey, filterPackaging, status, sort]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const visible = filtered.slice((Math.min(page, pageCount) - 1) * PAGE_SIZE, Math.min(page, pageCount) * PAGE_SIZE);
  const registered = sellable.filter(product => barcodeProductStatus(product) === "active").length;

  useEffect(() => {
    if (!mode) return;
    dialogRef.current?.querySelector<HTMLButtonElement>("button[aria-label='Close barcode dialog']")?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setMode(null); return; }
      if (event.key !== "Tab" || !dialogRef.current) return;
      const focusable = [...dialogRef.current.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), select:not(:disabled)")];
      const first = focusable[0], last = focusable.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => { document.removeEventListener("keydown", onKeyDown); previousFocus.current?.focus(); };
  }, [mode]);

  function open(nextMode: Exclude<Mode, null>, product?: ManagerInventoryProduct) {
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setMode(nextMode);
    setManagedId(product?.id ?? "");
    setCategory(product && isProductCategory(product.category) ? product.category : "");
    setSubcategory(product ? product.subcategory || "__none__" : "");
    setProductKey(product ? productGroupKey(product) : "");
    setSelectedId(product?.id ?? "");
    setBarcode(product?.barcode ?? "");
    setGenerated("");
    setNotice(null);
  }

  function save() {
    if (!selected) { setNotice({ ok: false, text: "Select a product and packaging variant." }); return; }
    if (!registerSelectionValid) { setNotice({ ok: false, text: "Complete the category, subcategory, product and packaging selections." }); return; }
    const value = normalizeBarcode(mode === "generate" ? generated : barcode);
    const problem = barcodeError(value);
    if (problem) { setNotice({ ok: false, text: problem }); return; }
    startTransition(async () => {
      const source = mode === "generate" || (mode === "manage" && value === selected.barcode && selected.barcode_source === "internal") ? "internal" : "manufacturer";
      const result = demo ? demo.save(selected.id, value, source) : await saveProductBarcodeAction(selected.id, value, source);
      setNotice({ ok: result.ok, text: result.ok && mode === "register" ? "Barcode successfully assigned to the selected product." : result.message });
      if (result.ok) {
        onProductChanged(selected.id, { barcode: result.barcode, barcode_active: true, barcode_source: result.barcodeSource });
        if (mode !== "generate") setMode("manage");
        setManagedId(selected.id);
        setBarcode(result.barcode);
      }
    });
  }

  function changeActive(active: boolean) {
    if (!selected) return;
    startTransition(async () => {
      const result = demo ? demo.setActive(selected.id, active) : await setProductBarcodeActiveAction(selected.id, active);
      setNotice({ ok: result.ok, text: result.message });
      if (result.ok) onProductChanged(selected.id, { barcode: selected.barcode, barcode_active: active, barcode_source: selected.barcode_source });
    });
  }

  function generate() {
    startTransition(async () => {
      const result = demo ? { ok: true, barcode: demo.generate(), message: "Demonstration barcode generated." } : await generateInternalBarcodeAction();
      if (result.ok) { setGenerated(result.barcode); setNotice(null); }
      else setNotice({ ok: false, text: result.message });
    });
  }

  function printLabel() {
    if (!selected || !selected.barcode || !printRef.current) return;
    document.body.classList.add("barcode-label-printing");
    const cleanup = () => document.body.classList.remove("barcode-label-printing");
    window.addEventListener("afterprint", cleanup, { once: true });
    window.print();
    setTimeout(cleanup, 1000);
  }

  return <section aria-label="Barcode Management" className="min-w-0 rounded-2xl border border-emerald-300/25 bg-[#031b12]/90 p-3 shadow-[0_20px_55px_rgba(0,0,0,0.25)] sm:p-5">
    <style>{`@media print { body.barcode-label-printing * { visibility: hidden !important; } body.barcode-label-printing #greenchoice-barcode-print, body.barcode-label-printing #greenchoice-barcode-print * { visibility: visible !important; } body.barcode-label-printing #greenchoice-barcode-print { position: fixed !important; inset: 0 auto auto 0; width: 80mm; padding: 5mm; color: #07170e !important; background: white !important; } body.barcode-label-printing #greenchoice-barcode-print svg { max-width: 100%; } }`}</style>
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-extrabold text-white">Barcode Management</h2><p className="text-sm text-white/60">Manage identifiers for sellable product variants in this store.</p></div>
      <div className="flex flex-wrap gap-2"><button className={button} onClick={() => open("register")}><Plus size={16} />Register Barcode</button><button className={button} onClick={() => open("generate")}><Barcode size={16} />Generate Barcode</button><button className={button} onClick={() => open("test")}><ScanBarcode size={16} />Test Scanner</button></div></div>
    <div className="mt-4 grid grid-cols-1 gap-2 min-[600px]:grid-cols-3" aria-label="Barcode metrics">
      {[["Registered Barcodes", registered], ["Products Without Barcodes", sellable.length - registered], ["Total Products", sellable.length]].map(([label, value]) => <div key={label} className="min-w-0 rounded-xl border border-emerald-300/25 bg-[linear-gradient(145deg,rgba(13,75,44,.72),rgba(4,31,19,.82))] px-3 py-3 shadow-inner sm:px-4"><p className="text-xs font-bold uppercase tracking-wide text-white/65 max-[850px]:text-[11px]">{label}</p><p className="mt-1 text-2xl font-extrabold text-lime-200 max-[850px]:text-xl">{value}</p></div>)}</div>
    <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-6" aria-label="Barcode filters">
      <label className="min-w-0 text-xs font-semibold">Category<select className={filterField} value={filterCategory} onChange={e => { setFilterCategory(e.target.value); setFilterSubcategory(""); setFilterProductKey(""); setFilterPackaging(""); setPage(1); }}><option value="">All categories</option>{categories.map(item => <option key={item}>{item}</option>)}</select></label>
      <label className="min-w-0 text-xs font-semibold">Subcategory<select className={filterField} value={filterSubcategory} onChange={e => { setFilterSubcategory(e.target.value); setFilterProductKey(""); setFilterPackaging(""); setPage(1); }}><option value="">All subcategories</option>{filterSubcategories.map(item => <option key={item} value={item}>{item === "__none__" ? "No subcategory" : item}</option>)}</select></label>
      <label className="min-w-0 text-xs font-semibold">Product<select className={filterField} value={filterProductKey} onChange={e => { setFilterProductKey(e.target.value); setFilterPackaging(""); setPage(1); }}><option value="">All products</option>{filterGroups.map(group => <option key={group.key} value={group.key}>{group.name}{group.cultivationType ? ` (${group.cultivationType})` : ""}</option>)}</select></label>
      <label className="min-w-0 text-xs font-semibold">Packaging Variant<select className={filterField} value={filterPackaging} onChange={e => { setFilterPackaging(e.target.value); setPage(1); }}><option value="">All variants</option>{filterPackagings.map(item => <option key={item}>{item}</option>)}</select></label>
      <label className="min-w-0 text-xs font-semibold">Status<select className={filterField} value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}><option value="all">All statuses</option><option value="active">Active barcodes</option><option value="missing">Products Without Barcodes</option><option value="inactive">Inactive barcodes</option></select></label>
      <label className="min-w-0 text-xs font-semibold">Sort By<select className={filterField} value={sort} onChange={e => { setSort(e.target.value); setPage(1); }}><option value="name">Product</option><option value="category">Category</option><option value="status">Status</option></select></label>
    </div>
    <div className="mt-3 max-w-full overflow-x-auto rounded-xl border border-emerald-300/20"><table className="w-full min-w-[690px] border-collapse text-left text-sm"><thead className="bg-[#0b4730] text-white"><tr>{["Product", "Category", "Packaging", "Barcode", "Status", "Action"].map(label => <th key={label} className="px-3 py-2.5 font-bold">{label}</th>)}</tr></thead><tbody>{visible.map(product => { const currentStatus = barcodeProductStatus(product); return <tr key={product.id} className="border-t border-emerald-300/15 text-white/90"><td className="px-3 py-2 font-semibold">{product.product_name}</td><td className="px-3 py-2">{product.category}</td><td className="px-3 py-2">{packaging(product)}</td><td className="px-3 py-2 font-mono text-xs">{product.barcode || "Not Assigned"}</td><td className="px-3 py-2"><span className={`rounded-full px-2 py-1 text-xs font-bold ${currentStatus === "active" ? "bg-emerald-700/65 text-emerald-100" : currentStatus === "inactive" ? "bg-amber-700/40 text-amber-100" : "bg-white/10 text-white/65"}`}>{currentStatus === "active" ? "Active" : currentStatus === "inactive" ? "Inactive" : "Missing"}</span></td><td className="px-3 py-1.5"><button className={`${button} min-h-8 py-1 text-xs`} onClick={() => open(currentStatus === "missing" ? "register" : "manage", product)}>{currentStatus === "missing" ? "Assign Barcode" : "Manage"}</button></td></tr>; })}</tbody></table>{!visible.length && <p className="px-4 py-8 text-center text-sm text-white/60">No products match these barcode filters.</p>}</div>
    <div className="mt-3 flex items-center justify-between gap-2 text-sm text-white/65"><span>{filtered.length} products</span><div className="flex items-center gap-2"><button className={button} disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Previous barcode page"><ChevronLeft size={16} /></button><span>Page {Math.min(page, pageCount)} of {pageCount}</span><button className={button} disabled={page >= pageCount} onClick={() => setPage(page + 1)} aria-label="Next barcode page"><ChevronRight size={16} /></button></div></div>
    {mode && <div className="fixed inset-0 z-[90] flex items-center justify-center overflow-y-auto bg-black/75 p-3 backdrop-blur-sm" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) setMode(null); }}><section ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="barcode-dialog-title" className="my-auto w-full max-w-xl rounded-[20px] border border-emerald-300/35 bg-[linear-gradient(145deg,#0c3020,#06160f)] p-5 text-white shadow-[0_30px_80px_rgba(0,0,0,.6)] sm:p-6"><div className="flex items-center justify-between gap-2"><h3 id="barcode-dialog-title" className="text-xl font-extrabold">{mode === "test" ? "Test Your Barcode Scanner" : mode === "generate" ? "Generate Barcode" : mode === "manage" ? "Manage Barcode" : "Register Barcode"}</h3><button className={button} onClick={() => setMode(null)} aria-label="Close barcode dialog"><X size={18} /></button></div>
      {mode === "test" ? <ManagerBarcodeScannerTest demoLookup={demo ? barcode => { const product = products.find(item => item.barcode === barcode && item.barcode_active !== false); return product ? { ok: true, barcode, productName: product.product_name, category: product.category, packageSizeGrams: product.package_size_grams ?? null, message: "Demonstration barcode found." } : { ok: false, barcode, message: "Barcode not found in demonstration inventory." }; } : undefined} /> : <div className="mt-4 space-y-4">
        {mode === "register" || mode === "generate" ? <>
          <label className="block text-sm font-semibold">Select Category
            <select className={`${field} mt-1`} value={category} onChange={e => { setCategory(e.target.value as ProductCategory | ""); setSubcategory(""); setProductKey(""); setSelectedId(""); setBarcode(""); setGenerated(""); setNotice(null); }}>
              <option value="">Select category</option>{categories.map(item => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
          <label className="block text-sm font-semibold">Select Subcategory
            <select className={`${field} mt-1`} value={subcategory} disabled={!category} onChange={e => { setSubcategory(e.target.value); setProductKey(""); setSelectedId(""); setBarcode(""); setGenerated(""); setNotice(null); }}>
              <option value="">Select subcategory</option>
              {subcategories.map(item => <option key={item} value={item}>{item === "__none__" ? "No subcategory" : item}</option>)}
            </select>
          </label>
          <label className="block text-sm font-semibold">Select Product
            <select className={`${field} mt-1`} value={productKey} disabled={!selectionReady} onChange={e => { const nextKey = e.target.value; const matching = sellable.filter(product => productGroupKey(product) === nextKey); setProductKey(nextKey); setSelectedId(matching.length === 1 ? matching[0].id : ""); setBarcode(""); setGenerated(""); setNotice(null); }}>
              <option value="">Select product</option>{registerGroups.map(group => <option key={group.key} value={group.key}>{group.name}{group.cultivationType ? ` (${group.cultivationType})` : ""}</option>)}
            </select>
          </label>
          {selectionReady && registerGroups.length === 0 && <p className="text-sm text-white/60">No sellable products match these classifications.</p>}
          {productKey && <label className="block text-sm font-semibold">Select Packaging Variant
            <select className={`${field} mt-1`} value={selectedId} onChange={e => { setSelectedId(e.target.value); setBarcode(""); setGenerated(""); setNotice(null); }}>
              <option value="">Select packaging variant</option>{variants.map(product => <option key={product.id} value={product.id}>{packaging(product)}{product.barcode ? ` — ${product.barcode_active === false ? "Inactive" : "Assigned"}` : ""}</option>)}
            </select>
          </label>}
        </> : <div className="rounded-xl border border-emerald-300/20 bg-white/5 p-3"><p className="font-bold">{selected?.product_name}</p><p className="text-sm text-white/60">{selected?.category} · {selected ? packaging(selected) : ""} · {selected?.barcode_source === "internal" ? "GreenChoice internal" : "Manufacturer"}</p><p className="mt-1 text-xs font-semibold text-emerald-200">{selected?.barcode_active === false ? "Inactive" : "Active"}</p></div>}
        {mode === "generate" ? <div><button className={button} disabled={pending || !selected || !registerSelectionValid} onClick={generate}><Plus size={16} />Generate unique Code 128</button>{generated && <div className="mt-3"><BarcodePreview value={generated} /><p className="mt-1 text-center font-mono text-sm text-white/75">{generated}</p></div>}</div> : <label className="block text-sm font-semibold">Product Barcode<input className={`${field} mt-1 font-mono`} value={barcode} disabled={mode === "register" && !selected} maxLength={128} autoComplete="off" spellCheck={false} onChange={e => setBarcode(e.target.value)} onKeyDown={e => { if (e.key === "Enter") e.preventDefault(); }} placeholder="Scan or enter barcode" />{mode === "register" && <span className="mt-1 block text-xs font-normal text-white/55">Focus this field to scan with a USB or Bluetooth scanner, or enter the code manually.</span>}</label>}
        {mode === "manage" && selected?.barcode && <BarcodePreview value={selected.barcode} />}
        {notice && <p role={notice.ok ? "status" : "alert"} className={`rounded-lg border px-3 py-2 text-sm ${notice.ok ? "border-emerald-300/40 bg-emerald-800/30 text-emerald-100" : "border-amber-300/40 bg-amber-900/25 text-amber-100"}`}>{notice.text}</p>}
        <div className={`flex flex-wrap gap-2 ${mode === "register" ? "justify-end border-t border-emerald-300/20 pt-4" : ""}`}><button className={mode === "register" ? `${button} bg-emerald-600 px-5 hover:bg-emerald-500` : button} disabled={pending || !selected || !registerSelectionValid || (mode === "generate" && !generated)} aria-busy={pending} onClick={save}>{mode === "generate" ? <Check size={16} /> : <Pencil size={16} />}{mode === "register" ? "Assign Barcode to Product" : mode === "generate" ? "Confirm Assignment" : "Save Barcode"}</button>{mode === "manage" && selected?.barcode && <><button className={button} disabled={pending} onClick={() => changeActive(selected.barcode_active === false)}>{selected.barcode_active === false ? "Reactivate" : "Deactivate"}</button><button className={button} onClick={printLabel}><Printer size={16} />Print Barcode</button></>}{mode === "generate" && selected?.barcode === generated && <button className={button} onClick={printLabel}><Printer size={16} />Print Barcode</button>}</div>
      </div>}
    </section></div>}
    {selected?.barcode && <div id="greenchoice-barcode-print" ref={printRef} className="hidden print:block"><p className="font-bold">{selected.product_name}</p><p>{packaging(selected)}</p><BarcodePreview value={selected.barcode} /><p className="font-mono">{selected.barcode}</p></div>}
  </section>;
}
