"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, ChevronLeft, ChevronRight, Package } from "lucide-react";
import { refreshSupplyOverview } from "@/app/dashboard/manager/suppliers/actions";
import { groupedTableStyles } from "@/components/manager/grouped-table-styles";
import { PRODUCT_CATEGORIES } from "@/lib/manager/options";
import { SUPPLIER_CATEGORIES, supplierCategoryLabel } from "@/lib/manager/supplier-options";
import type { OverviewFilters, SupplyOverviewResult } from "@/lib/manager/supply-overview";
import styles from "./SupplyHistoryOverview.module.css";

const grid = "lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.15fr)_minmax(140px,0.9fr)_minmax(96px,0.55fr)]";
const cells = "[&>span]:min-w-0 [&>span]:break-words lg:gap-0 lg:items-stretch [&>span]:lg:flex [&>span]:lg:flex-col [&>span]:lg:justify-center [&>span]:lg:px-4 [&>span]:lg:py-3 [&>span:last-child]:lg:px-0 [&>span+span]:lg:border-l-2 [&>span+span]:lg:border-[#405347]";
const tones: Record<string, string> = { Flower: "bg-[#145f2b]", "Pre-Rolls": "bg-[#504029]", Edibles: "bg-[#774516]", "Vape Cartridges": "bg-[#52306c]", "Disposable Vapes": "bg-[#52306c]", Concentrates: "bg-[#683841]", Accessories: "bg-[#075780]" };
const money = (value: number) => `R ${value.toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/\u00a0/g, " ")}`;
function Badge({ category }: { category: string }) {
  return <span className={`inline-flex rounded px-2 py-1 text-xs font-bold text-white ${tones[category] ?? "bg-[#34483a]"}`}>{supplierCategoryLabel(category)}</span>;
}
type FilterKey = "period" | "supplier" | "recordedBy" | "category";
type Option = { value: string; label: string };
function HeaderFilter({ label, value, options, open, onToggle }: {
  label: string; value: string; options: Option[];
  open: boolean; onToggle: (element: HTMLElement) => void;
}) {
  const selected = options.find(option => option.value === value);
  const selectedLabel = selected?.label ?? value;
  const active = value !== options[0]?.value;
  return <button type="button" aria-label={`Filter ${label}: ${selectedLabel}`} aria-haspopup="menu" aria-expanded={open}
    onClick={event => onToggle(event.currentTarget)}
    className="flex min-h-9 w-full min-w-0 items-center gap-1 rounded-md px-1 text-left transition hover:bg-[#315638] focus:outline-none focus:ring-2 focus:ring-[#72d943]">
    <span className="shrink-0 whitespace-nowrap">{label}</span>
    <span title={selectedLabel} className={`min-w-0 max-w-full truncate rounded-full border px-2 py-1 text-[10px] font-bold leading-tight normal-case tracking-normal ${active ? "border-[#8aee72]/70 bg-[#278248] text-white" : "border-[#72d943]/35 bg-[#245438]/70 text-[#d5f6c8]"}`}>{selectedLabel}</span>
    <ChevronDown aria-hidden size={14} className={`shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
  </button>;
}

export function SupplyManagementOverview({ initialResult, onViewSupplier }: { initialResult: SupplyOverviewResult; onViewSupplier: (id: string) => void }) {
  const [result, setResult] = useState(initialResult);
  const [filters, setFilters] = useState(initialResult.filters);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [openMenu, setOpenMenu] = useState<FilterKey | null>(null);
  const [menuPosition, setMenuPosition] = useState({ top: 0, left: 0, width: 180 });
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const sequence = useRef(0);
  const currentFilters = useRef(filters);
  const appliedFilters = useRef(initialResult.filters);
  const [pending, startTransition] = useTransition();
  const load = useCallback((next: OverviewFilters) => {
    const request = ++sequence.current;
    currentFilters.current = next; setFilters(next); setError(""); setExpandedId(null);
    startTransition(async () => {
      try {
        const response = await refreshSupplyOverview(next);
        if (request !== sequence.current) return;
        if (!response.ok) { setError(response.message); setFilters(appliedFilters.current); currentFilters.current = appliedFilters.current; return; }
        setResult(response.result); setFilters(response.result.filters); currentFilters.current = response.result.filters; appliedFilters.current = response.result.filters;
      } catch { if (request === sequence.current) { setError("Supply overview could not be loaded. Please retry."); setFilters(appliedFilters.current); currentFilters.current = appliedFilters.current; } }
    });
  }, []);
  useEffect(() => {
    if (!openMenu) return;
    const closeOutside = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node) && !triggerRef.current?.contains(event.target as Node)) setOpenMenu(null);
    };
    const closeEscape = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpenMenu(null); triggerRef.current?.focus(); } };
    const closeScroll = () => setOpenMenu(null);
    document.addEventListener("mousedown", closeOutside);
    document.addEventListener("keydown", closeEscape);
    window.addEventListener("scroll", closeScroll, true);
    window.addEventListener("resize", closeScroll);
    return () => { document.removeEventListener("mousedown", closeOutside); document.removeEventListener("keydown", closeEscape); window.removeEventListener("scroll", closeScroll, true); window.removeEventListener("resize", closeScroll); };
  }, [openMenu]);
  const categoryOptions: Option[] = [{ value: "all", label: "All Categories" },
    ...[...SUPPLIER_CATEGORIES].sort((a, b) => (a === "Vape Cartridges" ? 100 : PRODUCT_CATEGORIES.indexOf(a)) -
      (b === "Vape Cartridges" ? 100 : PRODUCT_CATEGORIES.indexOf(b)))
      .map(category => ({ value: category === "Vape Cartridges" ? "Vape" : category, label: supplierCategoryLabel(category) }))];
  const options: Record<FilterKey, Option[]> = {
    period: [{ value: "all", label: "All History" }, { value: "week", label: "This Week" }, { value: "month", label: "This Month" }, { value: "year", label: "This Year" }],
    supplier: [{ value: "all", label: "All Suppliers" }, ...result.suppliers.map(supplier => ({ value: supplier.id, label: supplier.name }))],
    recordedBy: [{ value: "all", label: "All Managers" }, ...result.recorders.map(person => ({ value: person.id, label: person.name }))],
    category: categoryOptions,
  };
  const toggle = (key: FilterKey, element: HTMLElement) => {
    if (openMenu === key) { setOpenMenu(null); return; }
    const rect = element.getBoundingClientRect();
    triggerRef.current = element;
    setMenuPosition({ top: Math.min(rect.bottom + 5, window.innerHeight - 60),
      left: Math.max(8, Math.min(rect.left, window.innerWidth - 230)), width: Math.max(180, Math.min(230, window.innerWidth - 16)) });
    setOpenMenu(key);
  };
  const filter = (key: FilterKey, value: string) => {
    setOpenMenu(null);
    load({ ...currentFilters.current, [key]: value, page: 1 } as OverviewFilters);
  };
  const header = (key: FilterKey, label: string) => <HeaderFilter label={label} value={filters[key]} options={options[key]}
    open={openMenu === key} onToggle={element => toggle(key, element)} />;
  const shown = result.transactions.length;
  return <div className="w-full min-w-0 max-w-none">
    {error && <div role="alert" className="mb-4 rounded-xl border-2 border-red-400 bg-[#2a0d0d] p-4 text-red-100">{error}<button type="button" onClick={() => load(currentFilters.current)} className="ml-3 rounded-lg border-2 px-3 py-2 font-bold">Retry</button></div>}
    <section aria-label="Supply transactions" aria-busy={pending} className={groupedTableStyles.frame}>
      <div className={groupedTableStyles.heading}><h2 className="text-lg font-black">Supply Management Overview</h2><p className="text-sm text-white/60">{result.total} {result.total === 1 ? "transaction" : "transactions"}</p></div>
      <div className={`${groupedTableStyles.columns} ${grid} ${cells} grid grid-cols-2 px-2 py-2 md:grid-cols-3 lg:px-0 lg:py-0`}>
        <span>{header("period", "Date & Time")}</span><span>{header("supplier", "Supplier")}</span>
        <span>{header("recordedBy", "Recorded By")}</span><span>{header("category", "Category")}</span>
        <span className="px-1 py-2">Total Supply Cost</span><span className="px-1 py-2 lg:items-center">Action</span>
      </div>
      {pending ? <p role="status" className="p-8 text-center font-bold">Loading supply transactions…</p> : !shown ? <div className="grid min-h-48 place-items-center p-6 text-center"><div><Package className="mx-auto text-[#72d943]" size={36} /><h3 className="mt-3 font-bold">No matching supplies found.</h3><p className="mt-2 text-sm text-white/65">Choose another heading filter to view transactions.</p></div></div> : result.transactions.map(transaction => {
        const expanded = expandedId === transaction.id;
        const detailsId = `supply-detail-${transaction.id}`;
        const supplierExists = result.suppliers.some(supplier => supplier.id === transaction.supplierId);
        return <article key={transaction.id} data-supply-transaction={transaction.id} className={groupedTableStyles.record}>
          <button type="button" aria-label={`${expanded ? "Collapse" : "Expand"} supply ${transaction.reference}`} aria-expanded={expanded} aria-controls={detailsId}
            onClick={() => setExpandedId(expanded ? null : transaction.id)} className={`${groupedTableStyles.row} ${grid} ${cells} lg:px-0 lg:py-0`}>
            <span><span className="block text-xs text-white/60 lg:hidden">Date & Time</span><span className="block font-bold">{transaction.dateTime}</span><span className="block break-all text-xs text-[#9ee57d]">{transaction.reference}</span></span>
            <span><span className="block text-xs text-white/60 lg:hidden">Supplier</span><span className="font-bold">{transaction.supplierName}</span></span>
            <span><span className="block text-xs text-white/60 lg:hidden">Recorded By</span>{transaction.recordedBy}</span>
            <span><span className="block text-xs text-white/60 lg:hidden">Category</span><span className="flex flex-wrap gap-1">{transaction.categories.map(category => <Badge key={category} category={category} />)}</span></span>
            <span><span className="block text-xs text-white/60 lg:hidden">Total Supply Cost</span><span className="font-black text-[#9ee57d]">{money(transaction.totalCost)}</span></span>
            <span className="flex items-center justify-end"><ChevronDown aria-hidden size={20} className={`shrink-0 text-[#72d943] transition-transform ${expanded ? "rotate-180" : ""}`} /></span>
          </button>
          {expanded && <div id={detailsId} className={`${groupedTableStyles.detail} ${styles.detailReveal}`}>
            <div className="overflow-x-auto"><table aria-label={`Products for ${transaction.reference}`} className={groupedTableStyles.itemTable}><thead><tr className={groupedTableStyles.itemHeader}>{["Product", "Category", "Quantity", "Unit Cost", "Total Cost"].map(label => <th key={label} className="border-2 border-[#405347] p-3">{label}</th>)}</tr></thead><tbody>{transaction.items.map(item => <tr key={item.id} className={groupedTableStyles.itemRow}><td className="border-2 border-[#28362d] p-3 font-bold">{item.product_name_snapshot}</td><td className="border-2 border-[#28362d] p-3"><Badge category={item.category_snapshot} /></td><td className="border-2 border-[#28362d] p-3 text-right">{Number(item.quantity).toLocaleString("en-ZA")} {item.unit}</td><td className="border-2 border-[#28362d] p-3 text-right">{money(Number(item.unit_cost))}</td><td className="border-2 border-[#28362d] p-3 text-right">{money(Number(item.line_total))}</td></tr>)}</tbody></table></div>
            {transaction.needsReconciliation && <p className="mt-3 rounded-lg border border-amber-400 bg-[#352409] p-3 text-sm text-amber-100">Stored costs need reconciliation. Product-line subtotal: {money(transaction.itemSubtotal)}; recorded transaction total: {money(transaction.totalCost)}. Historical values have been preserved.</p>}
            {supplierExists ? <button type="button" onClick={() => onViewSupplier(transaction.supplierId)} className="mt-4 min-h-11 rounded-lg border-2 border-[#72d943] bg-[#18351e] px-4 font-bold text-[#b8f09f]">View supplier profile</button> : <p className="mt-4 text-sm text-white/65">Supplier deleted; historical record retained.</p>}
          </div>}
        </article>;
      })}
    </section>
    <nav aria-label="Supply pages" className="mt-5 flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-white/60">Showing {shown} of {result.total} matching transactions · Page {result.filters.page} of {result.totalPages}</p><div className="flex gap-2"><button type="button" disabled={pending || result.filters.page <= 1} onClick={() => load({ ...currentFilters.current, page: result.filters.page - 1 })} className="inline-flex min-h-11 items-center rounded-xl border-2 border-[#405347] bg-[#0a100c] px-3 font-black disabled:opacity-40"><ChevronLeft size={18} />Previous</button><button type="button" disabled={pending || result.filters.page >= result.totalPages} onClick={() => load({ ...currentFilters.current, page: result.filters.page + 1 })} className="inline-flex min-h-11 items-center rounded-xl border-2 border-[#405347] bg-[#0a100c] px-3 font-black disabled:opacity-40">Next<ChevronRight size={18} /></button></div></nav>
    {openMenu && typeof document !== "undefined" && createPortal(<div ref={menuRef} role="menu" aria-label={`${openMenu} options`}
      style={{ position: "fixed", top: menuPosition.top, left: menuPosition.left, width: menuPosition.width, maxHeight: "min(360px, 55vh)", zIndex: 10000 }}
      className="overflow-y-auto rounded-xl border-2 border-[#72d943]/70 bg-[#0b2112]/95 p-1 text-sm text-white shadow-2xl backdrop-blur-xl">
      {options[openMenu].map(option => <button type="button" role="menuitemradio" aria-checked={filters[openMenu] === option.value} key={option.value}
        onClick={() => filter(openMenu, option.value)} className={`block w-full rounded-lg px-3 py-2 text-left transition hover:bg-[#295638] ${filters[openMenu] === option.value ? "bg-[#256336] font-bold text-[#d9ffc2]" : ""}`}>{option.label}</button>)}
    </div>, document.body)}
  </div>;
}
