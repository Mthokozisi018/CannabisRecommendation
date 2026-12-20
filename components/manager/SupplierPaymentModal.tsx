"use client";

import { useMemo, useRef, useState } from "react";
import Image from "next/image";
import { X } from "lucide-react";
import { recordSupplierSalesPaymentAction } from "@/app/dashboard/manager/suppliers/management-actions";
import type { SupplierOverview, SupplierSoldRow } from "@/lib/manager/supplier-dashboard";
import styles from "./SupplierPaymentModal.module.css";

const money = (cents: number) => new Intl.NumberFormat("en-ZA", {
  style: "currency", currency: "ZAR", minimumFractionDigits: 2
}).format(cents / 100);
const cents = (value: number) => Math.round(Number(value) * 100);
const localDate = () => new Intl.DateTimeFormat("en-CA", {
  timeZone: "Africa/Johannesburg", year: "numeric", month: "2-digit", day: "2-digit"
}).format(new Date());
const dateTime = (value: string) => new Intl.DateTimeFormat("en-ZA", {
  timeZone: "Africa/Johannesburg", dateStyle: "medium", timeStyle: "short"
}).format(new Date(value));
const packaging = (row: SupplierSoldRow) => row.package_size_grams != null
  ? `${Number(row.package_size_grams)}g` : row.category === "Flower" ? "Loose grams" : "Individual unit";
function paymentAllocationPreview(rows: SupplierSoldRow[], amountCents: number) {
  let remaining = amountCents;
  return rows.map(row => {
    const due = Math.max(0,cents(row.net_liability)-cents(row.allocated_payment));
    const applied = Math.max(0,Math.min(due,remaining));
    remaining -= applied;
    return { row, due, applied };
  });
}

export function SupplierPaymentModal({ supplierId, supplierName, mode, rows, loading, loadError,
  onRetry, onClose, onRecorded, demoRecord }: {
  supplierId: string; supplierName: string; mode: "individual" | "bulk"; rows: SupplierSoldRow[];
  loading: boolean; loadError: string; onRetry: () => void; onClose: () => void;
  onRecorded: (overview: SupplierOverview) => void;
  demoRecord?: (input: { supplierId: string; allocationIds: string[]; amount: number; paymentDate: string; method: string; reference: string; notes: string; requestId: string }) => SupplierOverview;
}) {
  const [selectedIds, setSelectedIds] = useState<string[]>(mode === "individual" ? rows.map(row => row.id) : []);
  const [amount, setAmount] = useState(mode === "individual" && rows[0]
    ? ((cents(rows[0].net_liability)-cents(rows[0].allocated_payment))/100).toFixed(2) : "");
  const [method, setMethod] = useState("EFT");
  const [date, setDate] = useState(localDate);
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [review, setReview] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const submitting = useRef(false);
  const selected = useMemo(() => rows.filter(row => selectedIds.includes(row.id))
    .sort((a,b) => a.sold_at.localeCompare(b.sold_at) || a.id.localeCompare(b.id)), [rows,selectedIds]);
  const combined = selected.reduce((sum,row) => sum + Math.max(0,cents(row.net_liability)-cents(row.allocated_payment)),0);
  const amountCents = Math.round(Number(amount)*100);
  const valid = selected.length > 0 && Number.isFinite(amountCents) && amountCents > 0
    && amountCents <= combined && Math.abs(Number(amount)*100-amountCents)<0.000001
    && Boolean(date) && date<=localDate();
  function changeSelection(ids: string[]) {
    setSelectedIds(ids);
    const total = rows.filter(row => ids.includes(row.id))
      .reduce((sum,row) => sum + Math.max(0,cents(row.net_liability)-cents(row.allocated_payment)),0);
    setAmount(total ? (total/100).toFixed(2) : "");
    setReview(false); setError(""); setRequestId(crypto.randomUUID());
  }
  function changed() { setReview(false); setError(""); setRequestId(crypto.randomUUID()); }
  async function confirm() {
    if (!valid || submitting.current) return;
    submitting.current=true; setPending(true); setError("");
    try {
      const payload = {
        supplierId, allocationIds: selected.map(row => row.id), amount: amountCents/100,
        paymentDate: date, method, reference, notes, requestId
      };
      const response = demoRecord ? { ok: true as const, overview: demoRecord(payload) } : await recordSupplierSalesPaymentAction(payload);
      if (response.ok) onRecorded(response.overview);
      else setError(response.message);
    } catch { setError("Payment could not be recorded. Please retry."); }
    finally { submitting.current=false; setPending(false); }
  }
  const allocations = paymentAllocationPreview(selected,amountCents);
  return <div className={styles.overlay}>
    <div role="dialog" aria-modal="true" aria-label={mode === "individual" ? "Individual supplier payment" : "Bulk supplier payment"} className={styles.dialog}>
      <header className={styles.header}><div><h2>{mode === "individual" ? "Record Supplier Payment" : "Bulk Supplier Payment"}</h2><p>{supplierName} · Record a payment already made to this supplier.</p></div><button onClick={onClose} disabled={pending} aria-label="Close payment"><X /></button></header>
      <div className={styles.body}>
        {loading ? <p role="status">Loading outstanding consignment sales…</p> : loadError ? <p role="alert" className={styles.error}>{loadError} <button onClick={onRetry}>Retry</button></p> : <>
          {mode === "bulk" && <div className={styles.selectAll}><label><input type="checkbox" checked={rows.length>0 && selectedIds.length===rows.length} onChange={event => changeSelection(event.target.checked ? rows.map(row=>row.id) : [])} /> Select all outstanding sales</label><strong>{rows.length} outstanding sales</strong></div>}
          <div className={styles.sales}>
            {rows.map(row => <label key={row.id} className={styles.sale}>
              {mode === "bulk" && <input type="checkbox" checked={selectedIds.includes(row.id)} onChange={event => changeSelection(event.target.checked ? [...selectedIds,row.id] : selectedIds.filter(id=>id!==row.id))} />}
              {row.image_url ? <Image src={row.image_url} alt="" width={48} height={48} unoptimized className={styles.productImage} /> : <span className={styles.productImage}>🌿</span>}
              <span className={styles.saleInfo}><strong>{row.product_name}</strong><small>{row.category} · {packaging(row)} · {row.quantity} {row.unit} · {dateTime(row.sold_at)}</small><small>Consignment · Supplier cost {money(cents(row.supplier_unit_cost))} · Retail {money(cents(row.selling_price))}</small><small>Owed {money(cents(row.net_liability))} · Paid {money(cents(row.allocated_payment))} · <b>{row.payment_status}</b></small></span>
              <strong className={styles.due}>{money(Math.max(0,cents(row.net_liability)-cents(row.allocated_payment)))}</strong>
            </label>)}
            {!rows.length && <p className={styles.empty}>No outstanding consignment sales remain.</p>}
          </div>
          <div className={styles.totals}><span>Selected outstanding balance <strong>{money(combined)}</strong></span><span>Payment amount <strong>{money(Number.isFinite(amountCents) ? amountCents : 0)}</strong></span><span>Remaining after payment <strong>{money(Math.max(0,combined-(Number.isFinite(amountCents) ? amountCents : 0)))}</strong></span></div>
          {!review ? <div className={styles.fields}>
            <label>Payment amount (ZAR)<input type="number" min="0.01" step="0.01" max={combined/100} value={amount} onChange={event => {setAmount(event.target.value);changed();}} /></label>
            <label>Payment method<select value={method} onChange={event => {setMethod(event.target.value);changed();}}><option>Cash</option><option>EFT</option><option>Card</option><option>Other</option></select></label>
            <label>Payment date<input type="date" max={localDate()} value={date} onChange={event => {setDate(event.target.value);changed();}} /></label>
            <label>Payment reference (optional)<input value={reference} maxLength={120} onChange={event => {setReference(event.target.value);changed();}} /></label>
            <label className={styles.full}>Payment notes (optional)<textarea value={notes} maxLength={2000} onChange={event => {setNotes(event.target.value);changed();}} /></label>
          </div> : <section className={styles.review}><h3>Confirm payment allocation</h3><p>One payment of <strong>{money(amountCents)}</strong> will be recorded across {selected.length} selected sale{selected.length===1?"":"s"}. It will not initiate a bank transfer.</p>{allocations.map(({row,due,applied}) => <p key={row.id}>{row.product_name} · Due {money(due)} · Allocate <strong>{money(applied)}</strong></p>)}</section>}
          {error && <p role="alert" className={styles.error}>{error}</p>}
        </>}
      </div>
      <footer className={styles.footer}><button onClick={onClose} disabled={pending} className={styles.secondary}>Cancel</button>{review && <button onClick={() => setReview(false)} disabled={pending} className={styles.secondary}>Edit Payment</button>}<button onClick={review ? confirm : () => setReview(true)} disabled={!valid || loading || Boolean(loadError) || pending} className={styles.primary}>{pending ? "Recording payment…" : review ? "Confirm Supplier Payment" : "Review Payment"}</button></footer>
    </div>
  </div>;
}
