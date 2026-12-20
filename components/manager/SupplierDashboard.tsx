"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { ArrowLeft, ChevronLeft, ChevronRight, Download, Search, UsersRound, X } from "lucide-react";
import { loadManagerSupplierProfile } from "@/app/dashboard/manager/suppliers/actions";
import {
  loadSupplierOutstandingSalesAction, loadSupplierSalePaymentsAction, loadSupplierTabAction
} from "@/app/dashboard/manager/suppliers/management-actions";
import { SupplierPaymentModal } from "@/components/manager/SupplierPaymentModal";
import { SupplierPaymentDetailsModal } from "@/components/manager/SupplierPaymentDetailsModal";
import { SupplierCustomerShareModal } from "@/components/manager/SupplierCustomerShareModal";
import type {
  PageResult, QuantityGroup, SupplierFilterOptions, SupplierOverview, SupplierPaymentDetail, SupplierPaymentRow,
  SupplierReceivedRow, SupplierRemainingRow, SupplierSoldRow, SupplierTab, SupplierTabRow,
  TabFilters, CustomerShareFilters, CustomerShareResult
} from "@/lib/manager/supplier-dashboard";
import type { SupplierSummary } from "@/lib/manager/suppliers";
import styles from "./SupplierManagement.module.css";

const SupplierEditor = dynamic(() => import("@/components/manager/SupplierManagement").then(module => module.SupplierEditor), { ssr: false });

const tabNames: { id: SupplierTab; label: string }[] = [
  { id: "sold", label: "Stock Sold" }, { id: "received", label: "Stock Received" },
  { id: "remaining", label: "Remaining Stock" }, { id: "payments", label: "Payment History" }
];
const emptyFilters: TabFilters = {
  search: "", category: "", packaging: "", supplyType: "", paymentStatus: "", page: 1, pageSize: 25
};
const money = (value: number) => new Intl.NumberFormat("en-ZA", {
  style: "currency", currency: "ZAR", minimumFractionDigits: 2
}).format(Number(value));
const dateTime = (value: string) => new Intl.DateTimeFormat("en-ZA", {
  timeZone: "Africa/Johannesburg", dateStyle: "medium", timeStyle: "short"
}).format(new Date(value));
const localDate = () => new Intl.DateTimeFormat("en-CA", {
  timeZone: "Africa/Johannesburg", year: "numeric", month: "2-digit", day: "2-digit"
}).format(new Date());
const packageLabel = (weight: number | null, category: string) =>
  weight != null ? `${Number(weight)}g` : category === "Flower" ? "Loose grams" : "Individual unit";
const quantity = (value: number, unit: string) => `${Number(value).toLocaleString("en-ZA")} ${unit}`;
function quantityGroup(group: QuantityGroup) {
  return ([
    group.grams ? quantity(group.grams, "grams") : "",
    group.packages ? quantity(group.packages, "packages") : "",
    group.units ? quantity(group.units, "units") : ""
  ].filter(Boolean).join(" · ")) || "0";
}
function Product({ image, name }: { image: string | null; name: string }) {
  return <div className="flex min-w-44 items-center gap-2">{image ? <Image src={image} alt="" width={38} height={38} unoptimized className="h-10 w-10 rounded object-cover" /> : <span className="grid h-10 w-10 place-items-center rounded bg-emerald-900/70 text-lg">🌿</span>}<strong>{name}</strong></div>;
}
const tableHead = "border-r border-emerald-200/20 p-3 last:border-r-0";
const tableCell = "border-r border-emerald-200/10 p-3 align-middle last:border-r-0";
function Status({ value }: { value: string }) {
  const tone = value === "Paid" ? "border-emerald-300/50 bg-emerald-600/25 text-emerald-100"
    : value === "Partially Paid" ? "border-orange-300/50 bg-orange-700/25 text-orange-100"
      : value === "Unpaid" ? "border-red-300/50 bg-red-700/25 text-red-100"
        : "border-white/20 bg-white/5 text-white/65";
  return <span className={`whitespace-nowrap rounded-full border px-2 py-1 text-xs font-bold ${tone}`}>{value}</span>;
}

export type DemoSupplierDashboardAdapter = {
  onBack: () => void;
  overview: () => SupplierOverview;
  getTab: (tab: SupplierTab, filters: TabFilters) => PageResult<SupplierTabRow>;
  getOpenSales: () => SupplierSoldRow[];
  getSalePayments: (rowId: string) => SupplierPaymentDetail[];
  getProfile: () => SupplierSummary;
  recordPayment: (input: { supplierId: string; allocationIds: string[]; amount: number; paymentDate: string; method: string; reference: string; notes: string; requestId: string }) => SupplierOverview;
  customerShare: (filters: CustomerShareFilters) => CustomerShareResult;
  exportStatement: (format: "pdf" | "xlsx" | "csv", start: string, end: string) => Promise<void>;
  save: (formData: FormData) => { ok: boolean; message: string };
  delete: (id: string) => { ok: boolean; message: string };
};
export function SupplierDashboard({ supplierId, supplyType, initialOverview, options, initialTab, demo }: {
  supplierId: string; supplyType: string; initialOverview: SupplierOverview; options: SupplierFilterOptions;
  initialTab: PageResult<SupplierTabRow>; demo?: DemoSupplierDashboardAdapter;
}) {
  const router = useRouter();
  const [serverOverview, setOverview] = useState(initialOverview);
  const overview = demo ? demo.overview() : serverOverview;
  const [editing, setEditing] = useState<SupplierSummary | null>(null);
  const [tab, setTab] = useState<SupplierTab>("sold");
  const [serverResult, setResult] = useState(initialTab);
  const [filters, setFilters] = useState<TabFilters>(emptyFilters);
  const result = demo ? demo.getTab(tab, filters) : serverResult;
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [loading, startLoading] = useTransition();
  const [error, setError] = useState("");
  const [detail, setDetail] = useState<SupplierTabRow | null>(null);
  const [paymentMode, setPaymentMode] = useState<"individual" | "bulk" | null>(null);
  const [paymentRows, setPaymentRows] = useState<SupplierSoldRow[]>([]);
  const [paymentLoading, setPaymentLoading] = useState(false);
  const [paymentLoadError, setPaymentLoadError] = useState("");
  const [paymentNotice, setPaymentNotice] = useState("");
  const [paymentDetails, setPaymentDetails] = useState<SupplierPaymentDetail[] | null>(null);
  const [paymentDetailsSale, setPaymentDetailsSale] = useState<SupplierSoldRow | undefined>();
  const [paymentDetailsLoading, setPaymentDetailsLoading] = useState(false);
  const [paymentDetailsError, setPaymentDetailsError] = useState("");
  const [customerShareOpen, setCustomerShareOpen] = useState(false);
  const customerShareButton = useRef<HTMLButtonElement>(null);
  const [editPending, startEdit] = useTransition();
  const request = useRef(0);
  const mounted = useRef(false);
  const today = localDate();
  const defaultStart = `${today.slice(0, 7)}-01`;
  const [statementStart, setStatementStart] = useState(defaultStart);
  const [statementEnd, setStatementEnd] = useState(today);
  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedSearch(filters.search), 300);
    return () => window.clearTimeout(timeout);
  }, [filters.search]);
  useEffect(() => {
    if (demo) return;
    if (!mounted.current) { mounted.current = true; return; }
    const current = ++request.current;
    startLoading(async () => {
      const response = await loadSupplierTabAction(supplierId, tab, { ...filters, search: debouncedSearch });
      if (current !== request.current) return;
      if (response.ok) { setResult(response.result); setError(""); }
      else setError(response.message);
    });
  }, [supplierId, tab, filters, debouncedSearch, demo]);
  function setFilter<K extends keyof TabFilters>(key: K, value: TabFilters[K]) {
    setFilters(previous => ({ ...previous, [key]: value, page: 1 }));
  }
  function retry() {
    if (demo) return;
    startLoading(async () => {
      const response = await loadSupplierTabAction(supplierId, tab, { ...filters, search: debouncedSearch });
      if (response.ok) { setResult(response.result); setError(""); }
      else setError(response.message);
    });
  }
  async function loadOpenSales() {
    setPaymentLoading(true); setPaymentLoadError("");
    try {
      const response = demo ? { ok: true as const, rows: demo.getOpenSales() } : await loadSupplierOutstandingSalesAction(supplierId);
      if (response.ok) setPaymentRows(response.rows);
      else setPaymentLoadError(response.message);
    } catch { setPaymentLoadError("Outstanding sales could not be loaded. Please retry."); }
    finally { setPaymentLoading(false); }
  }
  function openPayment() {
    setPaymentMode("bulk"); setPaymentRows([]); setPaymentNotice("");
    void loadOpenSales();
  }
  function openSalePayment(row: SupplierSoldRow) {
    setPaymentRows([row]); setPaymentLoadError(""); setPaymentLoading(false);
    setPaymentMode("individual"); setPaymentNotice("");
  }
  async function showSalePayments(row: SupplierSoldRow) {
    setPaymentDetails([]); setPaymentDetailsSale(row); setPaymentDetailsLoading(true); setPaymentDetailsError("");
    try {
      const response = demo ? { ok: true as const, payments: demo.getSalePayments(row.id) } : await loadSupplierSalePaymentsAction(supplierId,row.id);
      if (response.ok) setPaymentDetails(response.payments);
      else setPaymentDetailsError(response.message);
    } catch { setPaymentDetailsError("Payment details could not be loaded."); }
    finally { setPaymentDetailsLoading(false); }
  }
  function showPaymentDetails(row: SupplierPaymentRow) {
    setPaymentDetails([{ id: row.id, payment_date: row.payment_date, created_at: row.created_at,
      amount: row.amount, method: row.payment_method, reference: row.payment_reference,
      notes: row.notes, remaining_balance: row.remaining_balance, entry_kind: row.entry_kind,
      reverses_payment_id: row.reverses_payment_id, recorded_by: row.recorded_by, sales: row.sales ?? [] }]);
    setPaymentDetailsSale(undefined); setPaymentDetailsLoading(false); setPaymentDetailsError("");
  }
  function openEditor() {
    if (demo) { setEditing(demo.getProfile()); return; }
    startEdit(async () => {
      const response = await loadManagerSupplierProfile(supplierId);
      if (response.ok) setEditing(response.supplier);
      else setError(response.message);
    });
  }
  function recordedPayment(updated: SupplierOverview) {
    setOverview(updated); setPaymentMode(null); setPaymentNotice("Supplier payment recorded."); setError("");
    retry();
  }
  const pages = Math.max(1, Math.ceil(result.total / filters.pageSize));
  const statementValid = Boolean(statementStart && statementEnd && statementEnd>=statementStart);
  const cell = (value: React.ReactNode) => <td className={tableCell}>{value}</td>;
  const rowClass = (index: number) => `border-t border-emerald-200/20 hover:bg-emerald-700/20 ${index % 2 ? "bg-[#102319]/95" : "bg-[#091a12]/95"}`;
  const header = (labels: string[]) => <thead className="bg-[#0a4629] font-bold text-white"><tr>{labels.map(label => <th key={label} className={tableHead}>{label}</th>)}</tr></thead>;
  const detailButton = (row: SupplierTabRow, label: string) => <button onClick={() => setDetail(row)} className="whitespace-nowrap rounded-lg border border-emerald-300/40 px-3 py-2 text-xs font-bold hover:bg-emerald-600/30">{label}</button>;
  const paymentDetailsButtonClass = "whitespace-nowrap rounded-lg border border-emerald-500 bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700";
  return <main className={styles.page}>
    <div className={styles.shell}>
      <header className={styles.hero}>
        {demo ? <button type="button" onClick={demo.onBack} className={`${styles.heroButton} self-start text-sm`}><ArrowLeft size={16} /> Back to Supply Management</button> : <Link href="/dashboard/manager/suppliers" className={`${styles.heroButton} self-start text-sm`}><ArrowLeft size={16} /> Back to Supply Management</Link>}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className={styles.supplierInfo}>
            <h1 className={`${styles.supplierName} text-3xl font-black text-white`}>{overview.supplier.name}</h1>
            <dl className={styles.supplierFacts}>
              <div className={styles.supplierFact}><dt>Contact Person:</dt><dd>{overview.supplier.contact_person || "Not provided"}</dd></div>
              <div className={styles.supplierFact}><dt>Contact Number:</dt><dd>{overview.supplier.phone || "Not provided"}</dd></div>
              <div className={styles.supplierFact}><dt>Email Address:</dt><dd>{overview.supplier.email ? <a href={`mailto:${overview.supplier.email}`}>{overview.supplier.email}</a> : "Not provided"}</dd></div>
              <div className={styles.supplierFact}><dt>Supply Type:</dt><dd><span className={styles.supplyTypeBadge}>{supplyType}</span></dd></div>
            </dl>
          </div>
          <div className={styles.heroActions}><button onClick={openEditor} disabled={editPending} className={styles.heroButton}>Edit Supplier</button><button onClick={openPayment} disabled={Number(overview.outstanding)<=0} className={`${styles.heroButton} ${styles.heroButtonPrimary} disabled:opacity-45`}>Record Supplier Payment</button><a href="#statement" className={styles.heroButton}><Download size={17} /> Export Supplier Statement</a></div>
        </div>
      </header>
      <div className={styles.contentArea}>
      {paymentNotice && <p role="status" className="mb-4 rounded-lg border border-lime-300/45 bg-emerald-800/60 p-3 text-sm font-bold">{paymentNotice}</p>}
      <section aria-label="Supplier KPIs" className="mb-5 grid gap-3 sm:grid-cols-2 md:grid-cols-5 md:gap-2 min-[1200px]:gap-3">
        {[
          ["Outstanding Consignment Balance", money(overview.outstanding)],
          ["Consignment Stock Received", quantityGroup(overview.received)],
          ["Consignment Stock Sold", quantityGroup(overview.sold)],
          ["Remaining Consignment Stock", quantityGroup(overview.remaining)],
          ["Total Amount Paid", money(overview.paid)]
        ].map(([label, value], index) => <article key={label} className={`${styles.kpiCard} ${styles.kpiPrimary} min-w-0 p-4 md:p-2.5 min-[1200px]:p-4 ${index===0 ? "sm:col-span-2 md:col-span-1" : ""}`}><h2 className="break-words text-sm font-bold leading-tight text-white/85 md:text-xs min-[1200px]:text-sm">{label}</h2><p className={`mt-2 break-words font-black leading-tight text-lime-200 md:mt-1 min-[1200px]:mt-2 ${index===0 ? "text-3xl md:text-base min-[1200px]:text-3xl" : "text-lg md:text-base min-[1200px]:text-lg"}`}>{value}</p></article>)}
      </section>
      {overview.credit>0 && <p className="mb-4 rounded-lg border border-orange-300/40 bg-orange-900/30 p-3 text-sm">Supplier credit from later adjustments: {money(overview.credit)}. New payments are disabled until the credit is used.</p>}
      <section className={`${styles.glassPanel} p-4 sm:p-5`}>
        <nav aria-label="Supplier sections" className="mb-5 flex flex-wrap gap-2">{tabNames.map(item => <button key={item.id} type="button" onClick={() => { setTab(item.id); setFilters(emptyFilters); }} aria-current={tab===item.id ? "page" : undefined} className={`rounded-lg border px-4 py-2 font-bold ${tab===item.id ? "border-lime-300 bg-emerald-700 text-white" : "border-emerald-300/25 bg-[#0b1a11] text-white/70 hover:text-white"}`}>{item.label}</button>)}<button ref={customerShareButton} type="button" onClick={() => setCustomerShareOpen(true)} className="inline-flex items-center gap-2 rounded-lg border border-emerald-300/25 bg-[#0b1a11] px-4 py-2 font-bold text-white/70 hover:text-white"><UsersRound size={17} aria-hidden="true" />Customer Share</button></nav>
        <div className="mb-4 flex flex-wrap gap-2">
          {tab!=="payments" && <label className="flex min-h-10 items-center gap-2 rounded-lg border border-emerald-300/30 bg-[#092018] px-3"><Search size={16} /><input aria-label="Search products" value={filters.search} onChange={event => setFilter("search",event.target.value)} placeholder="Search products" className="w-44 bg-transparent text-sm outline-none" /></label>}
          {tab!=="remaining" && <><label className="flex items-center gap-2 text-xs text-white/65">From<input aria-label="Start date" type="date" value={filters.startDate || ""} onChange={event => setFilter("startDate",event.target.value || undefined)} className="min-h-10 rounded-lg border border-emerald-300/30 bg-[#092018] px-2 text-sm text-white" /></label><label className="flex items-center gap-2 text-xs text-white/65">To<input aria-label="End date" type="date" value={filters.endDate || ""} onChange={event => setFilter("endDate",event.target.value || undefined)} className="min-h-10 rounded-lg border border-emerald-300/30 bg-[#092018] px-2 text-sm text-white" /></label></>}
          {tab!=="payments" && <select aria-label="Category" value={filters.category} onChange={event => setFilter("category",event.target.value)} className="min-h-10 rounded-lg border border-emerald-300/30 bg-[#092018] px-2 text-sm"><option value="">All categories</option>{options.categories.map(value => <option key={value}>{value}</option>)}</select>}
          {(tab==="sold" || tab==="remaining") && <><select aria-label="Packaging" value={filters.packaging} onChange={event => setFilter("packaging",event.target.value)} className="min-h-10 rounded-lg border border-emerald-300/30 bg-[#092018] px-2 text-sm"><option value="">All packaging</option><option value="loose">Loose grams</option><option value="none">Individual units</option>{options.packaging.map(value => <option key={value} value={String(value)}>{Number(value)}g</option>)}</select><select aria-label="Supply type" value={filters.supplyType} onChange={event => setFilter("supplyType",event.target.value as TabFilters["supplyType"])} className="min-h-10 rounded-lg border border-emerald-300/30 bg-[#092018] px-2 text-sm"><option value="">All supply types</option><option value="consignment">Consignment</option><option value="purchase">Direct Purchase</option></select></>}
          {tab==="sold" && <select aria-label="Payment status" value={filters.paymentStatus} onChange={event => setFilter("paymentStatus",event.target.value as TabFilters["paymentStatus"])} className="min-h-10 rounded-lg border border-emerald-300/30 bg-[#092018] px-2 text-sm"><option value="">All payment statuses</option><option>Paid</option><option>Partially Paid</option><option>Unpaid</option><option>Not Applicable</option></select>}
          <button type="button" onClick={() => setFilters(emptyFilters)} className="min-h-10 rounded-lg border border-white/25 px-3 text-sm font-bold hover:bg-white/10">Clear All Filters</button>
        </div>
        {error && <p role="alert" className="mb-4 rounded-lg border border-red-400/40 bg-red-950/50 p-3 text-sm">{error} <button onClick={retry} className="ml-2 font-bold text-lime-200 underline">Retry</button></p>}
        <div className={styles.tableSurface}>
          <table className="w-full min-w-[1100px] border-collapse text-left text-sm">
            {tab==="sold" && header(["Date & Time","Product","Category","Packaging","Quantity Sold","Supply Type","Supplier Unit Cost","Selling Price","Total Supplier Amount","Payment Status","Actions"])}
            {tab==="received" && header(["Date Received","Product","Category","Packaging","Quantity Received","Supply Type","Supplier Unit Cost","Total Supply Cost","Received By","Actions"])}
            {tab==="remaining" && header(["Product","Category","Packaging","Original Received","Quantity Sold","Other Adjustments","Bank","Floor","Total Remaining","Supplier Unit Cost","Remaining Value"])}
            {tab==="payments" && header(["Payment Date & Time","Associated Sales","Amount Paid","Payment Method","Payment Reference","Recorded By","Payment Status","Remaining Balance","Actions"])}
            <tbody>
              {loading ? Array.from({ length: 5 }, (_, index) => <tr key={index} className={rowClass(index)}><td colSpan={tab==="received"?10:tab==="payments"?9:11} className="p-3"><div className="h-8 animate-pulse rounded bg-emerald-100/10" /></td></tr>) : result.rows.map((item, index) => {
                if (tab==="sold") { const row=item as SupplierSoldRow; const payable=row.supply_type==="consignment" && row.net_liability>0; const paid=payable && row.payment_status==="Paid"; return <tr key={row.id} className={rowClass(index)}>{cell(dateTime(row.sold_at))}{cell(<Product image={row.image_url} name={row.product_name} />)}{cell(row.category)}{cell(packageLabel(row.package_size_grams,row.category))}{cell(quantity(row.quantity,row.unit))}{cell(row.supply_type==="consignment"?"Consignment":"Direct Purchase")}{cell(money(row.supplier_unit_cost))}{cell(money(row.selling_price))}{cell(money(row.net_liability))}{cell(<Status value={row.payment_status} />)}{cell(payable ? <button onClick={() => paid ? void showSalePayments(row) : openSalePayment(row)} className={paid ? paymentDetailsButtonClass : "whitespace-nowrap rounded-lg border border-emerald-300/40 px-3 py-2 text-xs font-bold hover:bg-emerald-600/30"}>{paid ? "View Payment Details" : "Record Supplier Payment"}</button> : detailButton(row,"View Sale Details"))}</tr>; }
                if (tab==="received") { const row=item as SupplierReceivedRow; return <tr key={row.id} className={rowClass(index)}>{cell(dateTime(row.received_at))}{cell(<Product image={row.image_url} name={row.product_name} />)}{cell(row.category)}{cell(packageLabel(row.package_size_grams,row.category))}{cell(quantity(row.quantity,row.package_size_grams!=null?"packages":row.unit))}{cell(row.supply_type==="consignment"?"Consignment":"Direct Purchase")}{cell(money(row.unit_cost))}{cell(money(row.line_total))}{cell(row.received_by)}{cell(detailButton(row,"View Details"))}</tr>; }
                if (tab==="remaining") { const row=item as SupplierRemainingRow; return <tr key={row.id} className={rowClass(index)}>{cell(<Product image={row.image_url} name={row.product_name} />)}{cell(row.category)}{cell(packageLabel(row.package_size_grams,row.category))}{cell(quantity(row.original_quantity,row.unit))}{cell(quantity(row.sold_quantity,row.unit))}{cell(quantity(row.other_adjustments,row.unit))}{cell(quantity(row.bank_quantity,row.unit))}{cell(quantity(row.floor_quantity+row.reserved_quantity,row.unit))}{cell(quantity(row.remaining_quantity,row.unit))}{cell(money(row.unit_cost))}{cell(money(row.remaining_value))}</tr>; }
                const row=item as SupplierPaymentRow; const names=[...new Set((row.sales ?? []).map(sale => sale.product_name))]; return <tr key={row.id} className={rowClass(index)}>{cell(<><span className="block">{dateTime(row.created_at)}</span><small className="text-white/55">Payment date {row.payment_date}</small></>)}{cell(names.length ? `${names.slice(0,2).join(", ")}${names.length>2?` +${names.length-2} more`:""}` : "Historical supplier payment")}{cell(row.entry_kind==="reversal" ? `-${money(row.amount)} reversal` : money(row.amount))}{cell(row.payment_method)}{cell(row.payment_reference || "—")}{cell(row.recorded_by)}{cell(<Status value={row.payment_status || "Recorded"} />)}{cell(row.remaining_balance==null?"—":money(row.remaining_balance))}{cell(<button onClick={() => showPaymentDetails(row)} className={paymentDetailsButtonClass}>View Payment Details</button>)}</tr>;
              })}
              {!loading && !result.rows.length && <tr><td colSpan={tab==="received"?10:tab==="payments"?9:11} className="bg-[#0a1c13] p-8 text-center text-white/60">No {tabNames.find(item => item.id===tab)?.label.toLowerCase()} records match these filters.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="mt-4 flex items-center justify-between text-sm text-white/70"><span>{result.total} records</span><div className="flex items-center gap-2"><button aria-label="Previous page" disabled={filters.page<=1 || loading} onClick={() => setFilters(previous => ({...previous,page:previous.page-1}))} className="rounded border border-white/25 p-2 disabled:opacity-40"><ChevronLeft size={18} /></button><span>Page {filters.page} of {pages}</span><button aria-label="Next page" disabled={filters.page>=pages || loading} onClick={() => setFilters(previous => ({...previous,page:previous.page+1}))} className="rounded border border-white/25 p-2 disabled:opacity-40"><ChevronRight size={18} /></button></div></div>
      </section>
      <section id="statement" className="mt-5 rounded-2xl border border-emerald-300/30 bg-[#06170f]/90 p-5"><h2 className="text-lg font-bold">Export Supplier Statement</h2><p className="mb-3 text-sm text-white/60">Choose a date range and download this supplier’s statement.</p><div className="flex flex-wrap items-end gap-3"><label className="grid gap-1 text-sm">From<input type="date" value={statementStart} onChange={event => setStatementStart(event.target.value)} className="rounded border border-white/30 bg-[#092018] p-2" /></label><label className="grid gap-1 text-sm">To<input type="date" value={statementEnd} onChange={event => setStatementEnd(event.target.value)} className="rounded border border-white/30 bg-[#092018] p-2" /></label>{(["pdf","xlsx","csv"] as const).map(format => demo ? <button key={format} type="button" disabled={!statementValid} onClick={() => void demo.exportStatement(format, statementStart, statementEnd)} className="rounded-lg border border-lime-300/40 px-4 py-2 font-bold uppercase hover:bg-emerald-700/30 disabled:opacity-40">{format==="xlsx"?"Excel":format}</button> : <a key={format} aria-disabled={!statementValid} onClick={event => { if (!statementValid) event.preventDefault(); }} href={`/api/manager/suppliers/${supplierId}/statement?format=${format}&startDate=${statementStart}&endDate=${statementEnd}`} className="rounded-lg border border-lime-300/40 px-4 py-2 font-bold uppercase hover:bg-emerald-700/30">{format==="xlsx"?"Excel":format}</a>)}</div></section>
      </div>
    </div>
    {detail && <div className="fixed inset-0 z-50 grid place-items-center bg-black/85 p-4"><div role="dialog" aria-modal="true" aria-label="Supplier record details" className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-emerald-300/45 bg-[#081a10] p-5 shadow-2xl"><div className="mb-4 flex items-center justify-between"><h2 className="text-xl font-bold">Record Details</h2><button onClick={() => setDetail(null)} aria-label="Close details"><X /></button></div><dl className="grid grid-cols-2 gap-3 text-sm">{Object.entries(detail).filter(([key]) => !["id","image_url","product_id","sale_item_id"].includes(key)).map(([key,value]) => <div key={key} className="rounded-lg border border-white/10 bg-white/5 p-2"><dt className="text-xs capitalize text-white/55">{key.replaceAll("_"," ")}</dt><dd className="mt-1 break-words font-bold">{value==null?"—":String(value)}</dd></div>)}</dl></div></div>}
    {paymentMode && <SupplierPaymentModal key={`${paymentMode}-${paymentRows.map(row=>row.id).join(",")}`} supplierId={supplierId} supplierName={overview.supplier.name}
      mode={paymentMode} rows={paymentRows} loading={paymentLoading} loadError={paymentLoadError}
      onRetry={() => void loadOpenSales()} onClose={() => setPaymentMode(null)} onRecorded={recordedPayment} demoRecord={demo?.recordPayment} />}
    {paymentDetails && <SupplierPaymentDetailsModal sale={paymentDetailsSale} payments={paymentDetails}
      loading={paymentDetailsLoading} error={paymentDetailsError} onClose={() => setPaymentDetails(null)} />}
    {customerShareOpen && <SupplierCustomerShareModal supplierId={supplierId} supplierName={overview.supplier.name} demoLoader={demo?.customerShare} onClose={() => { setCustomerShareOpen(false); requestAnimationFrame(() => customerShareButton.current?.focus()); }} />}
    {editing && <SupplierEditor supplier={editing} onClose={() => setEditing(null)} demoSave={demo?.save} demoDelete={demo?.delete} demoSupplyType={supplyType} onSaved={() => { setEditing(null); if (!demo) router.refresh(); }} onDeleted={() => { setEditing(null); if (demo) demo.onBack(); else { router.push("/dashboard/manager/suppliers?deleted=1" as never); router.refresh(); } }} />}
  </main>;
}
