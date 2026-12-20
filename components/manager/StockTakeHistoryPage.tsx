"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownRight, ArrowLeft, ArrowUpRight, Check, ChevronLeft, ChevronRight, Clock3, Download, FileText, X } from "lucide-react";
import { searchStockTakeHistoryAction } from "@/app/dashboard/manager/inventory/history/actions";
import { FilterPanel } from "@/components/receptionist/pos/FilterPanel";
import { categoryUsesSecondaryFilter, cultivationKey, displaySubcategory, subcategoryKey } from "@/components/receptionist/pos/pos-helpers";
import { categoryButtonOrder, categorySlug, CULTIVATION_TYPES, isProductCategory, PRODUCT_CATEGORIES, PRODUCT_SUBCATEGORIES, VAPE_STRAIN_TYPES } from "@/lib/manager/options";
import { StockTakeHistoryFilter, type HistoryFilterOption } from "@/components/manager/StockTakeHistoryFilter";
import { getPreRollCultivationCardImage, getProductImage } from "@/lib/product-images";
import type { StockTakeHistoryFilters, StockTakeHistoryOptions, StockTakeHistoryResult, StockTakeHistoryRow } from "@/lib/manager/stock-take-history";
import styles from "./StockTakeReasonDialog.module.css";

const emptySummary: StockTakeHistoryResult["summary"] = {
  total_stock_takes: 0, products_counted: 0, stock_losses: 0, stock_gains: 0,
  accurate_counts: 0, inventory_loss_value: 0, unknown_cost_losses: 0, last_stock_take: null
};
const emptyResult: StockTakeHistoryResult = { rows: [], summary: emptySummary, page: 1, pageSize: 25 };
const emptyOptions: StockTakeHistoryOptions = { categories: [], packaging: [], actors: [], reasons: [], products: [] };
export const defaultStockTakeHistoryFilters: StockTakeHistoryFilters = {
  search: "", productName: "", subcategory: "Sativa", cultivationType: "Indoor", startDate: "", endDate: "", category: "Flower", packaging: "", location: "",
  actorId: "", status: "", reason: "", sort: "newest", page: 1, pageSize: 25
};
const control = "min-h-10 rounded-lg border border-emerald-300/30 bg-[#07170e] px-3 py-2 text-sm text-white outline-none focus:border-emerald-300 focus:ring-2 focus:ring-emerald-300/20";
const cell = "border-b border-r border-white/15 px-3 py-3 align-middle last:border-r-0";

function dateTime(value: string) {
  return new Intl.DateTimeFormat("en-ZA", { timeZone: "Africa/Johannesburg", dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}
function localDate(value: Date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Johannesburg", year: "numeric", month: "2-digit", day: "2-digit" }).format(value);
}
function daysBefore(date: string, days: number) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() - days);
  return value.toISOString().slice(0, 10);
}
export function calendarPeriod(value: string, now = new Date()) {
  const today = localDate(now);
  const [year, month] = today.split("-");
  if (value === "week") {
    const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
    const monday = daysBefore(today, (weekday + 6) % 7);
    return { startDate: monday, endDate: daysBefore(monday, -6) };
  }
  if (value === "month") return { startDate: `${year}-${month}-01`, endDate: `${year}-${month}-${new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate()}` };
  if (value === "year") return { startDate: `${year}-01-01`, endDate: `${year}-12-31` };
  return { startDate: "", endDate: "" };
}
function packaging(row: Pick<StockTakeHistoryRow, "category_snapshot" | "package_size_grams_snapshot">) {
  if (row.package_size_grams_snapshot != null) return `${Number(row.package_size_grams_snapshot)}g`;
  return row.category_snapshot === "Flower" ? "Loose grams" : "—";
}
function status(row: StockTakeHistoryRow) {
  return row.difference < 0 ? "Loss" : row.difference > 0 ? "Gain" : "No Change";
}
function statusClass(row: StockTakeHistoryRow) {
  return row.difference < 0 ? "border-red-300/50 bg-red-900/55 text-red-100"
    : row.difference > 0 ? "border-emerald-300/50 bg-emerald-900/60 text-emerald-100"
      : "border-white/25 bg-slate-700/45 text-slate-100";
}
function quantity(value: number, unit: string) { return `${value.toLocaleString("en-ZA")} ${unit}`; }
function countQuantity(value: number, unit: StockTakeHistoryRow["unit_snapshot"]) {
  return unit === "grams" ? `${value.toLocaleString("en-ZA")}g` : `${value.toLocaleString("en-ZA")} units`;
}
function countDifference(row: StockTakeHistoryRow) {
  const amount = countQuantity(Math.abs(row.difference), row.unit_snapshot);
  return row.difference < 0 ? `−${amount}` : row.difference > 0 ? `+${amount}` : `0${row.unit_snapshot === "grams" ? "g" : " units"}`;
}

function recordedReasons(row: StockTakeHistoryRow) {
  const values = [
    { label: "Reason", text: row.session_reason },
    { label: "Discrepancy reason", text: row.discrepancy_reason },
    { label: "Notes", text: row.notes },
    { label: "Session notes", text: row.session_notes }
  ];
  const seen = new Set<string>();
  return values.filter(({ text }) => {
    const value = text?.trim();
    if (!value || seen.has(value)) return false;
    seen.add(value);
    return true;
  }).map(({ label, text }) => ({ label, text: text!.trim() }));
}

function productPreview(row: StockTakeHistoryRow) {
  const imageInput = {
    image_url: row.product_image_snapshot,
    category: row.category_snapshot,
    subcategory: row.subcategory_snapshot,
    cultivation_type: row.cultivation_type_snapshot
  };
  const fallbackInput = { ...imageInput, image_url: null };
  const category = row.category_snapshot?.trim();
  const classificationCategory = category === "Flower" || category === "Pre-Rolls";
  const strain = row.subcategory_snapshot?.trim();
  const cultivation = row.cultivation_type_snapshot?.trim();
  const strainTone = { sativa: "bg-amber-700/35 text-amber-100", indica: "bg-purple-700/35 text-purple-100", hybrid: "bg-teal-700/35 text-teal-100" };
  const cultivationTone = { indoor: "bg-emerald-700/35 text-emerald-100", greenhouse: "bg-lime-800/40 text-lime-100", outdoor: "bg-green-800/40 text-green-100" };
  const strainKey = strain?.toLowerCase() as keyof typeof strainTone | undefined;
  const cultivationKey = cultivation?.toLowerCase() as keyof typeof cultivationTone | undefined;
  const badges = [
    category ? { label: "Category", value: category, tone: "bg-emerald-800/45 text-emerald-100" } : null,
    classificationCategory && strainKey && strainTone[strainKey] ? { label: "Strain type", value: strain!, tone: strainTone[strainKey] } : null,
    classificationCategory && cultivationKey && cultivationTone[cultivationKey] ? { label: "Cultivation type", value: cultivation!, tone: cultivationTone[cultivationKey] } : null,
    row.package_size_grams_snapshot != null ? { label: "Packaging", value: `${Number(row.package_size_grams_snapshot)}g`, tone: "bg-white/10 text-white/85" }
      : category === "Flower" ? { label: "Packaging", value: "Loose grams", tone: "bg-white/10 text-white/85" } : null
  ].filter((badge): badge is { label: string; value: string; tone: string } => badge !== null);
  return {
    image: getPreRollCultivationCardImage(imageInput) ?? getProductImage(imageInput),
    fallback: getPreRollCultivationCardImage(fallbackInput) ?? getProductImage(fallbackInput),
    badges
  };
}

function StockTakeReasonDialog({ row, onClose }: { row: StockTakeHistoryRow; onClose: () => void }) {
  const closeButton = useRef<HTMLButtonElement>(null);
  const reasons = recordedReasons(row);
  const preview = productPreview(row);
  const outcome = row.difference < 0 ? "loss" : row.difference > 0 ? "gain" : "balanced";
  const reasonHeading = outcome === "loss" ? "Reason for Loss" : outcome === "gain" ? "Reason for Gain" : "Recorded Reason";
  const noReasonRequired = outcome === "balanced" && reasons.length === 1 && reasons[0].text === "Accurate stock count";
  useEffect(() => {
    const returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButton.current?.focus();
    return () => returnFocus?.focus();
  }, []);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);
  return <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/80 p-4 backdrop-blur-md" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="stock-take-reason-title" onKeyDown={event => { if (event.key === "Tab") { event.preventDefault(); closeButton.current?.focus(); } }} className={`${styles.enter} max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-[20px] border border-emerald-300/25 bg-[linear-gradient(145deg,rgba(13,43,29,0.97),rgba(5,20,13,0.98))] p-5 text-white shadow-[0_24px_80px_rgba(0,0,0,0.6),0_0_30px_rgba(16,185,129,0.1)] sm:p-7`}>
      <header className="flex items-start justify-between gap-4">
        <h2 id="stock-take-reason-title" className="text-xl font-extrabold tracking-tight sm:text-2xl">Stock Taking Reason</h2>
        <button ref={closeButton} type="button" onClick={onClose} aria-label="Close reason" className="grid size-10 shrink-0 place-items-center rounded-full border border-emerald-200/20 bg-white/5 text-emerald-50 transition hover:border-emerald-300/50 hover:bg-emerald-700/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"><X size={19} aria-hidden="true" /></button>
      </header>
      <div className="mt-6 flex items-center gap-5 rounded-2xl border border-emerald-200/15 bg-emerald-950/35 p-4 shadow-inner sm:p-5">
        <div className="shrink-0 rounded-2xl border border-emerald-300/25 bg-emerald-800/20 p-1 shadow-[0_0_22px_rgba(52,211,153,0.2)]">
          {/* Historical images may live on multiple storage hosts. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview.image} alt={row.product_name_snapshot} className="size-20 rounded-xl object-cover sm:size-24"
            onError={event => { if (event.currentTarget.src !== new URL(preview.fallback, window.location.href).href) event.currentTarget.src = preview.fallback; }} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="break-words text-xl font-extrabold leading-tight sm:text-2xl">{row.product_name_snapshot}</p>
          {preview.badges.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{preview.badges.map(badge => <span key={badge.label} aria-label={`${badge.label}: ${badge.value}`} className={`rounded-full border border-white/10 px-2.5 py-1 text-[11px] font-bold leading-none ${badge.tone}`}>{badge.value}</span>)}</div>}
        </div>
      </div>
      <section aria-labelledby="stock-count-summary-title" className="mt-5">
        <h3 id="stock-count-summary-title" className="mb-3 text-xs font-extrabold uppercase tracking-[0.14em] text-emerald-100/80">Stock Count Summary</h3>
        <div className="grid grid-cols-2 overflow-hidden rounded-2xl border border-emerald-200/20 bg-emerald-950/30 shadow-inner">
          <div className="border-b border-r border-emerald-100/10 p-3.5 sm:p-4">
            <p className="text-xs font-semibold text-emerald-100/65">Stock Before Count</p>
            <p className="mt-1 text-xl font-extrabold tabular-nums sm:text-2xl">{countQuantity(row.previous_quantity, row.unit_snapshot)}</p>
          </div>
          <div className="border-b border-emerald-100/10 p-3.5 sm:p-4">
            <p className="text-xs font-semibold text-emerald-100/65">Stock After Count</p>
            <p className="mt-1 text-xl font-extrabold tabular-nums sm:text-2xl">{countQuantity(row.counted_quantity, row.unit_snapshot)}</p>
          </div>
          <div className="border-r border-emerald-100/10 p-3.5 sm:p-4">
            <p className="text-xs font-semibold text-emerald-100/65">Difference</p>
            <p className={`mt-1 text-xl font-extrabold tabular-nums sm:text-2xl ${outcome === "loss" ? "text-red-300" : outcome === "gain" ? "text-lime-200" : "text-teal-100"}`}>{countDifference(row)}</p>
          </div>
          <div className="p-3.5 sm:p-4">
            <p className="text-xs font-semibold text-emerald-100/65">Status</p>
            <span className={`mt-2 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-extrabold uppercase tracking-wide ${outcome === "loss" ? "border-red-300/30 bg-red-700/70 text-red-50" : outcome === "gain" ? "border-emerald-300/30 bg-emerald-700/70 text-emerald-50" : "border-teal-300/30 bg-teal-700/60 text-teal-50"}`}>
              {outcome === "loss" ? <ArrowDownRight size={15} aria-hidden="true" /> : outcome === "gain" ? <ArrowUpRight size={15} aria-hidden="true" /> : <Check size={15} aria-hidden="true" />}
              {outcome === "balanced" ? "Balanced" : outcome === "loss" ? "Loss" : "Gain"}
            </span>
          </div>
        </div>
      </section>
      <div className="my-5 h-px bg-gradient-to-r from-transparent via-emerald-200/25 to-transparent" />
      <section aria-labelledby="recorded-reason-title">
        <h3 id="recorded-reason-title" className="mb-3 flex items-center gap-2 text-sm font-bold tracking-wide text-emerald-100"><FileText size={17} aria-hidden="true" />{reasonHeading}</h3>
        <div className="rounded-2xl border border-emerald-200/20 bg-emerald-300/[0.07] p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] backdrop-blur-lg sm:p-6">
          {noReasonRequired ? <p className="text-base leading-relaxed text-white/90">No reason required — stock count was accurate.</p> : reasons.length ? <div className="space-y-4">{reasons.map(({ label, text }) => <div key={label}>
            {reasons.length > 1 && <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-emerald-200/65">{label}</p>}
            <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-base leading-relaxed text-white/95">{text}</p>
          </div>)}</div> : <p className="text-base leading-relaxed text-white/80">No reason was recorded for this stock count.</p>}
        </div>
      </section>
    </section>
  </div>;
}

function categorySubcategories(category: string, products: StockTakeHistoryOptions["products"]) {
  if (isProductCategory(category)) return [...PRODUCT_SUBCATEGORIES[category]];
  return [...new Set((products ?? []).filter(item => item.category === category && item.subcategory).map(item => item.subcategory!))];
}
function categoryCultivations(category: string) {
  return category === "Vape Cartridges" ? [...VAPE_STRAIN_TYPES] : [...CULTIVATION_TYPES];
}
function preferredSubcategory(category: string, products: StockTakeHistoryOptions["products"]) {
  const choices = categorySubcategories(category, products);
  return choices.find(value => (products ?? []).some(item => item.category === category && subcategoryKey(item.subcategory ?? "") === subcategoryKey(value))) ?? choices[0] ?? "";
}
function preferredCultivation(category: string, subcategory: string, products: StockTakeHistoryOptions["products"]) {
  if (!categoryUsesSecondaryFilter({ name: category, slug: categorySlug(category) })) return "";
  const choices = categoryCultivations(category);
  return choices.find(value => (products ?? []).some(item => item.category === category && subcategoryKey(item.subcategory ?? "") === subcategoryKey(subcategory) && cultivationKey(item.cultivationType) === cultivationKey(value))) ?? choices[0] ?? "";
}

export function StockTakeHistoryPage({ initialResult = emptyResult, options = emptyOptions, initialError = "", initialFilters = defaultStockTakeHistoryFilters, demo }: {
  initialResult?: StockTakeHistoryResult; options?: StockTakeHistoryOptions; initialError?: string; initialFilters?: StockTakeHistoryFilters;
  demo?: { onBack: () => void; search: (filters: StockTakeHistoryFilters) => StockTakeHistoryResult; export: (format: "csv" | "xlsx" | "pdf", filters: StockTakeHistoryFilters) => void };
}) {
  const [filters, setFilters] = useState<StockTakeHistoryFilters>(initialFilters);
  const [period, setPeriod] = useState("all");
  const [result, setResult] = useState(initialResult);
  const [error, setError] = useState(initialError);
  const [loading, setLoading] = useState(false);
  const [retry, setRetry] = useState(0);
  const [reasonRow, setReasonRow] = useState<StockTakeHistoryRow | null>(null);
  const firstLoad = useRef(true);
  const requestSequence = useRef(0);

  useEffect(() => {
    if (firstLoad.current && retry === 0) { firstLoad.current = false; return; }
    const request = ++requestSequence.current;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      const response = demo ? { ok: true as const, result: demo.search(filters) } : await searchStockTakeHistoryAction(filters);
      if (request !== requestSequence.current) return;
      if (response.ok) { setResult(response.result); setError(""); }
      else setError(response.message);
      setLoading(false);
    }, 100);
    return () => { window.clearTimeout(timer); requestSequence.current += 1; };
  }, [demo, filters, retry]);

  function change(patch: Partial<StockTakeHistoryFilters>) {
    setFilters(current => ({ ...current, ...patch, page: patch.page ?? 1 }));
  }
  function selectPeriod(value: string) {
    if (value === "custom" && period === "custom") return;
    setPeriod(value);
    change(value === "custom" ? { startDate: localDate(new Date()), endDate: localDate(new Date()) } : calendarPeriod(value));
  }
  const pageCount = Math.max(1, Math.ceil(result.summary.products_counted / filters.pageSize));
  const historicalProducts = options.products ?? [];
  const categories = [...new Set<string>([...PRODUCT_CATEGORIES, ...options.categories])].map(name => ({ name, slug: categorySlug(name), count: historicalProducts.filter(item => item.category === name).reduce((sum, item) => sum + item.count, 0) }))
    .sort((a, b) => categoryButtonOrder(a.name) - categoryButtonOrder(b.name) || a.name.localeCompare(b.name));
  const selectedCategory = categories.find(item => item.name === filters.category) ?? null;
  const subcategoryOptions = categorySubcategories(filters.category, historicalProducts).map(value => ({
    label: displaySubcategory(value), value,
    count: historicalProducts.filter(item => item.category === filters.category && subcategoryKey(item.subcategory ?? "") === subcategoryKey(value)).reduce((sum, item) => sum + item.count, 0)
  }));
  const cultivationOptions = categoryUsesSecondaryFilter(selectedCategory) ? categoryCultivations(filters.category).map(value => ({
    label: value, value,
    count: historicalProducts.filter(item => item.category === filters.category && subcategoryKey(item.subcategory ?? "") === subcategoryKey(filters.subcategory) && cultivationKey(item.cultivationType) === cultivationKey(value)).reduce((sum, item) => sum + item.count, 0)
  })) : [];
  const productNames = [...new Set(historicalProducts.filter(item => !filters.category || item.category === filters.category)
    .filter(item => !filters.subcategory || subcategoryKey(item.subcategory ?? "") === subcategoryKey(filters.subcategory))
    .filter(item => !filters.cultivationType || cultivationKey(item.cultivationType) === cultivationKey(filters.cultivationType))
    .map(item => item.name))].sort((a, b) => a.localeCompare(b));
  const hasRowFilters = Boolean(period !== "all" || filters.productName || filters.category || filters.subcategory || filters.cultivationType || filters.packaging || filters.location || filters.actorId || filters.status || filters.reason);
  const hasActiveFilters = Object.entries(initialFilters).some(([key, value]) => filters[key as keyof StockTakeHistoryFilters] !== value) || period !== "all";
  const dateOptions: HistoryFilterOption[] = [
    { value: "week", label: "This Week" }, { value: "month", label: "This Month" },
    { value: "year", label: "This Year" }, { value: "all", label: "All History" },
    { value: "custom", label: "Custom Date Range" }
  ];
  const periodLabel = dateOptions.find(option => option.value === period)?.label ?? "All History";
  const productOptions = [{ value: "", label: "All Products" }, ...productNames.map(name => ({ value: name, label: name }))];
  const packagingOptions = [{ value: "", label: "All Packaging" }, { value: "loose", label: "Loose grams" }, { value: "none", label: "No packaging" }, ...options.packaging.map(value => ({ value: String(value), label: `${Number(value)}g` }))];
  const actorOptions = [{ value: "", label: "All Staff" }, ...options.actors.filter(actor => actor.id).map(actor => ({ value: actor.id!, label: actor.name }))];
  const exportQuery = useMemo(() => {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => params.set(key, String(value)));
    return params.toString();
  }, [filters]);

  return <main className="relative mx-auto min-h-screen max-w-[1920px] px-4 py-5 text-white sm:px-6">
    <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <a href={demo ? "/demo" : "/dashboard/manager/inventory"} onClick={demo ? event => { event.preventDefault(); demo.onBack(); } : undefined} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-emerald-300/45 bg-[#07170e] px-4 py-2 text-sm font-bold hover:bg-emerald-900/50"><ArrowLeft size={17} />Back to Manage Inventory</a>
      <h1 className="flex items-center gap-2 text-2xl font-extrabold"><Clock3 className="text-lime-300" />Stock Taking History</h1>
      <details className="group relative">
        <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg border border-emerald-300/45 bg-[#0b2416] px-4 py-2 text-sm font-bold hover:bg-[#123b23]"><Download size={16} />Export History <span className="rounded-full border border-emerald-300/30 bg-emerald-700/40 px-2 py-0.5 text-xs">{hasRowFilters ? "Filtered records" : "All history"}</span></summary>
        <div className="absolute right-0 z-20 mt-1 min-w-40 rounded-lg border border-emerald-300/40 bg-[#091b10] p-1 shadow-xl">
          {([ ["csv", "CSV"], ["xlsx", "Excel"], ["pdf", "PDF"] ] as const).map(([format, label]) => (
            <a key={format} href={demo ? "#" : `/api/manager/stock-take-history/export?${exportQuery}&format=${format}`} onClick={demo ? event => { event.preventDefault(); demo.export(format, filters); } : undefined} className="block rounded px-3 py-2 text-sm font-bold hover:bg-emerald-800/70">{label}</a>
          ))}
        </div>
      </details>
    </header>

    <section aria-label="Product history navigation" className="mt-4">
      <FilterPanel message={null} visualStyle="receptionist"
        visibleCategories={categories} category={selectedCategory?.slug ?? ""}
        showCultivationFilter={categoryUsesSecondaryFilter(selectedCategory)}
        cultivationType={filters.cultivationType} subcategory={filters.subcategory}
        subcategoryOptions={subcategoryOptions} cultivationOptions={cultivationOptions}
        onSelectCategory={slug => {
          const name = categories.find(item => item.slug === slug)?.name ?? "";
          const subcategory = preferredSubcategory(name, historicalProducts);
          change({ category: name, subcategory, cultivationType: preferredCultivation(name, subcategory, historicalProducts), productName: "" });
        }}
        onSelectSubcategory={value => change({ subcategory: value, cultivationType: preferredCultivation(filters.category, value, historicalProducts), productName: "" })}
        onSelectCultivationType={value => change({ cultivationType: value, productName: "" })} />
    </section>
    <div className="mt-1 flex flex-wrap items-center justify-end gap-2">
      {hasActiveFilters && <button type="button" onClick={() => { setPeriod("all"); setFilters(initialFilters); }} className="min-h-10 rounded-lg border border-emerald-300/30 bg-[#10291b] px-3 text-xs font-bold text-emerald-100 hover:bg-emerald-800/60">Reset Filters</button>}
      <label className="flex items-center gap-2 text-xs font-bold text-white/75">Stock Taking Reason
        <select aria-label="Stock Taking Reason" className={control} value={filters.reason} onChange={event => change({ reason: event.target.value })}><option value="">All Reasons</option>{options.reasons.map(value => <option key={value}>{value}</option>)}</select>
      </label>
    </div>

    <section aria-label="Stock taking records" aria-busy={loading} className="mt-3 overflow-hidden rounded-2xl border border-emerald-300/35 bg-[#071b12]/95 shadow-[0_14px_36px_rgba(0,0,0,0.3)] backdrop-blur-lg">
      {error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 border-b border-red-300/40 bg-red-950/70 p-4"><span>{error}</span><button onClick={() => setRetry(value => value + 1)} className="rounded border border-red-200/50 px-3 py-1.5 font-bold">Retry</button></div>}
      <div className="overflow-x-auto"><table className="w-full min-w-[1450px] border-separate border-spacing-0 text-left text-sm">
        <thead className="bg-[linear-gradient(180deg,#0d492e,#06291b)] text-emerald-50"><tr className="[&>th]:border-b-2 [&>th]:border-r [&>th]:border-emerald-300/25 [&>th]:px-3 [&>th]:py-3.5 [&>th:last-child]:border-r-0">
          <th scope="col"><StockTakeHistoryFilter label="Date & Time" value={period} display={periodLabel} active={period !== "all" || filters.sort !== "newest"} options={dateOptions} onSelect={selectPeriod} keepOpenOnSelect={value => value === "custom"}>
            {period === "custom" && <div className="grid gap-2"><label className="grid gap-1 text-xs">Start date<input aria-label="Start date" type="date" className={`${control} [color-scheme:dark]`} value={filters.startDate} onChange={event => change({ startDate: event.target.value })} /></label><label className="grid gap-1 text-xs">End date<input aria-label="End date" type="date" className={`${control} [color-scheme:dark]`} value={filters.endDate} onChange={event => change({ endDate: event.target.value })} /></label></div>}
            <label className="mt-2 grid gap-1 text-xs">Sort<select aria-label="Sort history" className={control} value={filters.sort} onChange={event => change({ sort: event.target.value as StockTakeHistoryFilters["sort"] })}><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select></label>
          </StockTakeHistoryFilter></th>
          <th scope="col"><StockTakeHistoryFilter label="Product" value={filters.productName} display={filters.productName || "All Products"} active={Boolean(filters.productName)} options={productOptions} searchable onSelect={value => change({ productName: value })} /></th>
          <th scope="col" className="text-xs font-extrabold uppercase tracking-[0.03em]">Category</th>
          <th scope="col"><StockTakeHistoryFilter label="Packaging" value={filters.packaging} display={packagingOptions.find(item => item.value === filters.packaging)?.label ?? "All Packaging"} active={Boolean(filters.packaging)} options={packagingOptions} onSelect={value => change({ packaging: value })} /></th>
          <th scope="col"><StockTakeHistoryFilter label="Location" value={filters.location} display={filters.location ? filters.location === "bank" ? "Bank" : "Floor" : "All Locations"} active={Boolean(filters.location)} options={[{ value: "", label: "All Locations" }, { value: "bank", label: "Bank" }, { value: "floor", label: "Floor" }]} onSelect={value => change({ location: value as StockTakeHistoryFilters["location"] })} /></th>
          {(["Previous Stock", "Counted Stock", "Difference"] as const).map(label => <th key={label} scope="col" className="text-xs font-extrabold uppercase tracking-[0.03em]">{label}</th>)}
          <th scope="col"><StockTakeHistoryFilter label="Status" value={filters.status} display={{ "": "All Statuses", loss: "Loss", gain: "Gain", accurate: "Accurate Count" }[filters.status]} active={Boolean(filters.status)} options={[{ value: "", label: "All Statuses" }, { value: "loss", label: "Loss" }, { value: "gain", label: "Gain" }, { value: "accurate", label: "Accurate Count" }]} onSelect={value => change({ status: value as StockTakeHistoryFilters["status"] })} /></th>
          <th scope="col"><StockTakeHistoryFilter label="Counted By" value={filters.actorId} display={actorOptions.find(item => item.value === filters.actorId)?.label ?? "All Staff"} active={Boolean(filters.actorId)} options={actorOptions} onSelect={value => change({ actorId: value })} /></th>
          <th scope="col" className="w-[145px] min-w-[145px] max-w-[145px] text-center text-xs font-extrabold uppercase tracking-[0.03em]">Actions</th>
        </tr></thead>
        <tbody>{loading ? <tr><td colSpan={11} className="p-5 text-center text-emerald-100/70" role="status">Loading stock taking history…</td></tr> : result.rows.length === 0 ? <tr><td colSpan={11} className="p-6"><div className="mx-auto max-w-lg rounded-xl border border-emerald-300/25 bg-[#10291b] px-5 py-8 text-center"><Clock3 size={28} className="mx-auto mb-3 text-emerald-300" aria-hidden="true" /><p className="text-base font-bold text-white">No stock takes found</p><p className="mt-1 text-sm text-emerald-100/70">No historical counts match {filters.category}{filters.subcategory ? ` · ${filters.subcategory}` : ""}{filters.cultivationType ? ` · ${filters.cultivationType}` : ""} and the selected table filters. Choose another selection to browse more history.</p></div></td></tr> : result.rows.map(row => <tr key={row.id} className="odd:bg-[#0a1d13] even:bg-[#10291b] transition-colors hover:bg-[#17432d]">
          <td className={cell}>{dateTime(row.completed_at)}</td>
          <td className={cell}><div className="flex min-w-[180px] items-center gap-2">
            {/* Historical images may live on multiple storage hosts. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={row.product_image_snapshot || getProductImage({ category: row.category_snapshot, subcategory: "" })} alt="" className="size-10 rounded object-cover"
              onError={event => { const fallback = getProductImage({ category: row.category_snapshot, subcategory: "" }); if (event.currentTarget.src !== new URL(fallback, window.location.href).href) event.currentTarget.src = fallback; }} />
            {row.product_name_snapshot}
          </div></td>
          <td className={cell}>{row.category_snapshot}</td><td className={cell}>{packaging(row)}</td><td className={`${cell} capitalize`}>{row.location}</td>
          <td className={cell}>{quantity(row.previous_quantity, row.unit_snapshot)}</td><td className={cell}>{quantity(row.counted_quantity, row.unit_snapshot)}</td>
          <td className={`${cell} font-bold ${row.difference < 0 ? "text-red-200" : row.difference > 0 ? "text-emerald-200" : "text-slate-200"}`}>{row.difference > 0 ? "+" : ""}{quantity(row.difference, row.unit_snapshot)}</td>
          <td className={cell}><span className={`rounded-full border px-2 py-1 text-xs font-bold ${statusClass(row)}`}>{status(row)}</span></td>
          <td className={cell}>{row.actor_name_snapshot}</td>
          <td className={`${cell} w-[145px] min-w-[145px] max-w-[145px] text-center`}><button type="button" onClick={() => setReasonRow(row)} className="inline-flex min-h-9 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-emerald-300/55 bg-emerald-600 px-2 py-1 text-xs font-bold text-white transition hover:bg-emerald-500 focus-visible:ring-2 focus-visible:ring-emerald-200"><FileText size={16} aria-hidden="true" />View Reason</button></td>
        </tr>)}</tbody>
      </table></div>
    </section>
    <nav aria-label="Stock taking pages" className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm"><p>Page {filters.page} of {pageCount} · {result.summary.products_counted.toLocaleString("en-ZA")} matching records</p><div className="flex flex-wrap items-center gap-2"><label className="flex items-center gap-2 text-xs font-semibold text-white/75">Rows Per Page<select aria-label="Rows Per Page" className={control} value={filters.pageSize} onChange={event => change({ pageSize: Number(event.target.value) })}>{[25, 50, 100].map(value => <option key={value} value={value}>{value}</option>)}</select></label><button disabled={loading || filters.page <= 1} onClick={() => change({ page: filters.page - 1 })} className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-emerald-300/40 px-3 disabled:opacity-40"><ChevronLeft size={16} />Previous</button><button disabled={loading || filters.page >= pageCount} onClick={() => change({ page: filters.page + 1 })} className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-emerald-300/40 px-3 disabled:opacity-40">Next<ChevronRight size={16} /></button></div></nav>

    {reasonRow && <StockTakeReasonDialog row={reasonRow} onClose={() => setReasonRow(null)} />}
  </main>;
}
