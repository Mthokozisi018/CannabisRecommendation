"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { ArrowLeft, ChevronLeft, ChevronRight, Clock3, Plus, Search, Store } from "lucide-react";
import { searchSupplierDirectoryAction } from "@/app/dashboard/manager/suppliers/management-actions";
import { SupplyManagementOverview } from "@/components/manager/SupplyManagementOverview";
import type { DirectoryFilters, PageResult, SupplierDirectoryRow } from "@/lib/manager/supplier-dashboard";
import type { SupplyOverviewResult } from "@/lib/manager/supply-overview";
import styles from "./SupplierManagement.module.css";

const SupplierEditor = dynamic(() => import("@/components/manager/SupplierManagement").then(module => module.SupplierEditor), { ssr: false });

export type DemoSupplierDirectoryAdapter = {
  search: (filters: DirectoryFilters) => PageResult<SupplierDirectoryRow>;
  overview: (filters: SupplyOverviewResult["filters"]) => SupplyOverviewResult;
  onBack: () => void; onView: (id: string) => void;
  save: (formData: FormData) => { ok: boolean; message: string };
  controls: React.ReactNode;
};
export function SupplierDirectory({ initialResult, initialReport, initialNotice = "", canRequestSupply, demo }: {
  initialResult: PageResult<SupplierDirectoryRow>; initialReport: SupplyOverviewResult; initialNotice?: string; canRequestSupply: boolean; demo?: DemoSupplierDirectoryAdapter
}) {
  const router = useRouter();
  const [result, setResult] = useState(initialResult);
  const [search, setSearch] = useState("");
  const [supplyType, setSupplyType] = useState("");
  const [sort, setSort] = useState<"asc" | "desc">("asc");
  const [page, setPage] = useState(1);
  const [editorOpen, setEditorOpen] = useState(false);
  const [notice, setNotice] = useState(initialNotice);
  const [noticeIsError, setNoticeIsError] = useState(false);
  const [loading, startLoading] = useTransition();
  const request = useRef(0);
  const mounted = useRef(false);
  const [debouncedSearch, setDebouncedSearch] = useState(search);
  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedSearch(search), 300);
    return () => window.clearTimeout(timeout);
  }, [search]);
  useEffect(() => {
    if (!mounted.current) { mounted.current = true; return; }
    const current = ++request.current;
    startLoading(async () => {
      const response = demo ? { ok: true as const, result: demo.search({ search: debouncedSearch, supplyType: supplyType as DirectoryFilters["supplyType"], sort, page, pageSize: 25 }) } : await searchSupplierDirectoryAction({ search: debouncedSearch, supplyType, sort, page, pageSize: 25 });
      if (current !== request.current) return;
      if (response.ok) { setResult(response.result); setNotice(""); setNoticeIsError(false); }
      else { setNotice(response.message); setNoticeIsError(true); }
    });
  }, [debouncedSearch, supplyType, sort, page, demo]);
  const pages = Math.max(1, Math.ceil(result.total / 25));
  function retry() {
    startLoading(async () => {
      const response = demo ? { ok: true as const, result: demo.search({ search: debouncedSearch, supplyType: supplyType as DirectoryFilters["supplyType"], sort, page, pageSize: 25 }) } : await searchSupplierDirectoryAction({ search: debouncedSearch, supplyType, sort, page, pageSize: 25 });
      if (response.ok) { setResult(response.result); setNotice(""); setNoticeIsError(false); }
      else { setNotice(response.message); setNoticeIsError(true); }
    });
  }
  return <main className={styles.page}>
    <div className={styles.shell}>
      <section className={`${styles.hero} ${styles.intro}`}>
        <div className={styles.introControls}>
          {demo ? <button type="button" onClick={demo.onBack} className={styles.heroButton}><ArrowLeft size={16} /> Back</button> : <Link href="/dashboard/manager" className={styles.heroButton}><ArrowLeft size={16} /> Back</Link>}
          <div className={styles.supplyActions}>
            {canRequestSupply && <>
              <Link href="/dashboard/manager/suppliers/requests" className={styles.heroButton}><Clock3 size={18} /> View Supply Requests</Link>
              <Link href="/dashboard/manager/suppliers/requests/new" className={styles.heroButton}><Plus size={18} /> Send Supply Request</Link>
            </>}
            <button type="button" onClick={() => setEditorOpen(true)} className={`${styles.heroButton} ${styles.heroButtonPrimary}`}><Plus size={18} /> Register Supplier</button>
          </div>
        </div>
        <div className={styles.introTop}>
          <h1 className={styles.supplierHeading} aria-label="Supplier Management"><svg className={styles.supplierHeadingArt} viewBox="30 160 2110 420" aria-hidden="true"><image href="/images/manager/supplier-management-heading.png" width="2172" height="724" /></svg></h1>
        </div>
      </section>
      <div className={styles.contentArea}><section className={`${styles.glassPanel} p-4 sm:p-6`}>
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div><h2 className="text-xl font-extrabold">Suppliers</h2><p className="text-sm text-white/60">Select a supplier to view its stock, sales and payments.</p></div>
          <div className="flex flex-wrap gap-2">
            <label className="flex min-h-11 items-center gap-2 rounded-lg border border-emerald-300/30 bg-[#092018] px-3"><Search size={17} /><input aria-label="Search suppliers" value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} placeholder="Search suppliers" className="w-48 bg-transparent text-sm outline-none placeholder:text-white/45" /></label>
            <select aria-label="Supply type" value={supplyType} onChange={event => { setSupplyType(event.target.value); setPage(1); }} className="min-h-11 rounded-lg border border-emerald-300/30 bg-[#092018] px-3 text-sm">
              <option value="">All supply types</option><option>Consignment</option><option>Direct Purchase</option><option>Both</option><option>Not recorded</option>
            </select>
            <select aria-label="Alphabetical sorting" value={sort} onChange={event => { setSort(event.target.value as "asc" | "desc"); setPage(1); }} className="min-h-11 rounded-lg border border-emerald-300/30 bg-[#092018] px-3 text-sm"><option value="asc">Name A–Z</option><option value="desc">Name Z–A</option></select>
          </div>
        </div>
        {notice && <div role="status" className={`mb-4 rounded-lg border p-3 text-sm ${noticeIsError ? "border-red-400/40 bg-red-950/50" : "border-emerald-300/40 bg-emerald-900/50"}`}>{notice} {noticeIsError && <button onClick={retry} className="ml-2 font-bold text-lime-200 underline">Retry</button>}</div>}
        <div className={styles.supplierCards} aria-busy={loading}>
          {loading ? Array.from({ length: 3 }, (_, index) => <div key={index} className={styles.supplierCard}><div className="h-6 w-full animate-pulse rounded bg-emerald-100/10" /></div>) :
            result.rows.map(supplier => <article key={supplier.id} className={styles.supplierCard}>
              <h3 title={supplier.name} className="min-w-0 truncate text-sm font-bold">{supplier.name}</h3>
              {demo ? <button type="button" onClick={() => demo.onView(supplier.id)} className={styles.manageButton}><Store size={14} className="shrink-0" /> View Supply Management</button> : <Link href={`/dashboard/manager/suppliers/${supplier.id}` as never} className={styles.manageButton}><Store size={14} className="shrink-0" /> View Supply Management</Link>}
            </article>)}
          {!loading && !result.rows.length && <p className="p-4 text-sm text-white/65">No suppliers match these filters.</p>}
        </div>
        <div className="mt-4 flex items-center justify-between gap-3 text-sm text-white/70"><span>Showing {result.rows.length ? (page-1)*25+1 : 0}–{Math.min(page*25,result.total)} of {result.total}</span><div className="flex items-center gap-2"><button aria-label="Previous page" disabled={page<=1 || loading} onClick={() => setPage(page-1)} className="rounded border border-white/25 p-2 disabled:opacity-40"><ChevronLeft size={18} /></button><span>Page {page} of {pages}</span><button aria-label="Next page" disabled={page>=pages || loading} onClick={() => setPage(page+1)} className="rounded border border-white/25 p-2 disabled:opacity-40"><ChevronRight size={18} /></button></div></div>
      </section>
      <section className={`${styles.glassPanel} mt-5 p-4 sm:p-6`} aria-label="Supply Management Overview">
        <SupplyManagementOverview initialResult={initialReport} onViewSupplier={id => demo ? demo.onView(id) : router.push(`/dashboard/manager/suppliers/${id}` as never)} demoLoader={demo?.overview} />
      </section></div>
    </div>
    {editorOpen && <SupplierEditor supplier={null} onClose={() => setEditorOpen(false)} demoSave={demo?.save} onSaved={message => { setEditorOpen(false); setNotice(message); setNoticeIsError(false); retry(); if (!demo) router.refresh(); }} />}
    {demo?.controls}
  </main>;
}
