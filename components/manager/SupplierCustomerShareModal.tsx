"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Search, UsersRound, X } from "lucide-react";
import { loadSupplierCustomerShareAction } from "@/app/dashboard/manager/suppliers/management-actions";
import type { CustomerShareFilters, CustomerShareResult } from "@/lib/manager/supplier-dashboard";

const emptyFilters: CustomerShareFilters = { search: "", category: "", page: 1 };
const emptyResult: CustomerShareResult = { rows: [], total: 0, categories: [], unattributed_count: 0, excluded_partial_count: 0 };
const control = "min-h-10 rounded-lg border border-emerald-300/25 bg-[#0a2016] px-3 py-2 text-sm text-white outline-none focus:border-emerald-300 focus:ring-2 focus:ring-emerald-300/20";

export function SupplierCustomerShareModal({ supplierId, supplierName, onClose, demoLoader }: {
  supplierId: string; supplierName: string; onClose: () => void;
  demoLoader?: (filters: CustomerShareFilters) => CustomerShareResult;
}) {
  const [filters, setFilters] = useState<CustomerShareFilters>(emptyFilters);
  const [result, setResult] = useState<CustomerShareResult>(emptyResult);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const request = useRef(0);
  const closeButton = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const invalidRange = Boolean(filters.startDate && filters.endDate && filters.startDate > filters.endDate);
  const displayError = invalidRange ? "Start date must be on or before end date." : error;
  const isLoading = loading && !invalidRange;

  useEffect(() => {
    closeButton.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);
  useEffect(() => {
    if (invalidRange) return;
    const sequence = ++request.current;
    const timer = window.setTimeout(async () => {
      setLoading(true); setError("");
      const response = demoLoader ? { ok: true as const, result: demoLoader(filters) } : await loadSupplierCustomerShareAction(supplierId, filters);
      if (sequence !== request.current) return;
      if (response.ok) setResult(response.result);
      else setError(response.message);
      setLoading(false);
    }, retry === 0 ? 200 : 0);
    return () => { window.clearTimeout(timer); request.current += 1; };
  }, [supplierId, filters, retry, invalidRange, demoLoader]);

  function change(patch: Partial<CustomerShareFilters>) {
    setFilters(previous => ({ ...previous, ...patch, page: patch.page ?? 1 }));
  }
  function trapFocus(event: React.KeyboardEvent<HTMLElement>) {
    if (event.key !== "Tab" || !panel.current) return;
    const focusable = Array.from(panel.current.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), select:not(:disabled)"));
    const first = focusable[0], last = focusable.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  }
  const pages = Math.max(1, Math.ceil(result.total / 25));
  return <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/80 p-3 backdrop-blur-md sm:p-5" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section ref={panel} role="dialog" aria-modal="true" aria-labelledby="customer-share-title" onKeyDown={trapFocus}
      className="max-h-[92dvh] w-full max-w-4xl overflow-y-auto rounded-[20px] border border-emerald-300/25 bg-[linear-gradient(145deg,rgba(12,42,28,0.98),rgba(4,20,13,0.99))] p-5 text-white shadow-[0_24px_80px_rgba(0,0,0,0.65),0_0_28px_rgba(16,185,129,0.08)] sm:p-7">
      <header className="flex items-start justify-between gap-4">
        <div><h2 id="customer-share-title" className="flex items-center gap-2 text-xl font-extrabold sm:text-2xl"><UsersRound size={22} className="text-emerald-300" aria-hidden="true" />Customer Share</h2>
          <p className="mt-1 text-sm font-semibold text-emerald-100/70">{supplierName}</p></div>
        <button ref={closeButton} type="button" onClick={onClose} aria-label="Close Customer Share" className="grid size-10 shrink-0 place-items-center rounded-full border border-emerald-200/20 bg-white/5 text-emerald-50 transition hover:bg-emerald-700/40 focus-visible:ring-2 focus-visible:ring-emerald-300"><X size={19} aria-hidden="true" /></button>
      </header>
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr]">
        <label className="relative block"><span className="sr-only">Search customers and products</span><Search size={16} className="absolute left-3 top-3 text-emerald-100/60" aria-hidden="true" /><input aria-label="Search customers and products" value={filters.search} onChange={event => change({ search: event.target.value })} placeholder="Search customers or products" className={`${control} w-full pl-9`} /></label>
        <select aria-label="Product category" value={filters.category} onChange={event => change({ category: event.target.value })} className={control}><option value="">All categories</option>{result.categories.map(category => <option key={category} value={category}>{category}</option>)}</select>
        <label className="grid gap-1 text-xs font-semibold text-emerald-100/70">From<input aria-label="Purchase start date" type="date" value={filters.startDate ?? ""} onChange={event => change({ startDate: event.target.value || undefined })} className={control} /></label>
        <label className="grid gap-1 text-xs font-semibold text-emerald-100/70">To<input aria-label="Purchase end date" type="date" value={filters.endDate ?? ""} onChange={event => change({ endDate: event.target.value || undefined })} className={control} /></label>
      </div>
      {displayError && <div role="alert" className="mt-4 rounded-lg border border-red-300/35 bg-red-950/40 p-3 text-sm">{displayError} {!invalidRange && <button type="button" onClick={() => setRetry(value => value + 1)} className="ml-2 font-bold text-emerald-100 underline">Retry</button>}</div>}
      {result.unattributed_count > 0 && <p className="mt-4 rounded-lg border border-amber-300/25 bg-amber-950/20 p-3 text-xs text-amber-100/85">Historical data limitation: {result.unattributed_count} completed sale {result.unattributed_count === 1 ? "line uses" : "lines use"} a product stocked by this supplier but lacks a sold batch allocation. Supplier attribution is unknown, so these purchases are excluded.</p>}
      {result.excluded_partial_count > 0 && <p className="mt-3 rounded-lg border border-amber-300/25 bg-amber-950/20 p-3 text-xs text-amber-100/85">{result.excluded_partial_count} partially refunded {result.excluded_partial_count === 1 ? "sale is" : "sales are"} excluded because the refund record does not identify which products were returned.</p>}
      <div className="mt-5 overflow-x-auto rounded-xl border border-emerald-300/20 bg-[#06180f]/65">
        <table className="w-full table-fixed border-collapse text-left text-xs sm:text-sm">
          <thead className="bg-[#0c462e] text-emerald-50"><tr><th scope="col" className="w-[37%] border-r border-emerald-200/15 p-2 sm:p-3">Customer Name &amp; Surname</th><th scope="col" className="w-[25%] border-r border-emerald-200/15 p-2 sm:p-3">Product Category</th><th scope="col" className="w-[38%] p-2 sm:p-3">Product Name</th></tr></thead>
          <tbody>{isLoading ? <tr><td colSpan={3} className="p-6 text-center text-emerald-100/70">Loading customer purchases…</td></tr>
            : result.rows.length ? result.rows.map(row => <tr key={`${row.customer_id}:${row.product_id}`} className="border-t border-emerald-200/10 odd:bg-white/[0.025]"><td className="break-words border-r border-emerald-200/10 p-2 font-semibold sm:p-3">{row.customer_name}</td><td className="break-words border-r border-emerald-200/10 p-2 text-emerald-100/80 sm:p-3">{row.category}</td><td className="break-words p-2 sm:p-3">{row.product_name}</td></tr>)
              : <tr><td colSpan={3} className="p-8 text-center text-emerald-100/65">No attributed customer purchases match these filters.</td></tr>}</tbody>
        </table>
      </div>
      <footer className="mt-4 flex items-center justify-between gap-3 text-sm text-emerald-100/75"><span>{result.total} customer-product {result.total === 1 ? "record" : "records"}</span>
        <div className="flex items-center gap-2"><button type="button" aria-label="Previous Customer Share page" disabled={isLoading || invalidRange || filters.page <= 1} onClick={() => change({ page: filters.page - 1 })} className="rounded-lg border border-emerald-300/25 p-2 disabled:opacity-40"><ChevronLeft size={17} /></button><span>Page {filters.page} of {pages}</span><button type="button" aria-label="Next Customer Share page" disabled={isLoading || invalidRange || filters.page >= pages} onClick={() => change({ page: filters.page + 1 })} className="rounded-lg border border-emerald-300/25 p-2 disabled:opacity-40"><ChevronRight size={17} /></button></div>
      </footer>
    </section>
  </div>;
}
