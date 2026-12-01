"use client";

import { X } from "lucide-react";
import Image from "next/image";
import type { SupplierPaymentDetail, SupplierSoldRow } from "@/lib/manager/supplier-dashboard";
import styles from "./SupplierPaymentModal.module.css";

const money = (value: number) => new Intl.NumberFormat("en-ZA", {
  style: "currency", currency: "ZAR", minimumFractionDigits: 2
}).format(Number(value));
const dateTime = (value: string) => new Intl.DateTimeFormat("en-ZA", {
  timeZone: "Africa/Johannesburg", dateStyle: "medium", timeStyle: "short"
}).format(new Date(value));
const packageLabel = (grams: number | null, category: string) => grams != null
  ? `${Number(grams)}g` : category === "Flower" ? "Loose grams" : "Individual unit";

export function SupplierPaymentDetailsModal({ sale, payments, loading, error, onClose }: {
  sale?: SupplierSoldRow; payments: SupplierPaymentDetail[]; loading: boolean; error: string; onClose: () => void;
}) {
  return <div className={styles.overlay}><div role="dialog" aria-modal="true" aria-label="Supplier payment details" className={styles.dialog}>
    <header className={styles.header}><div><h2>Supplier Payment Details</h2><p>{sale ? `${sale.product_name} · ${dateTime(sale.sold_at)}` : "Payment allocations and audit details"}</p></div><button onClick={onClose} aria-label="Close payment details"><X /></button></header>
    <div className={styles.body}>
      {sale && <><div className={styles.sale}>
        {sale.image_url && <Image src={sale.image_url} alt="" width={48} height={48} unoptimized className={styles.productImage} />}
        <span className={styles.saleInfo}><strong>{sale.product_name}</strong>
          <small>{sale.category} · {packageLabel(sale.package_size_grams,sale.category)} · {sale.quantity} {sale.unit}</small>
          <small>Sold {dateTime(sale.sold_at)} · Consignment · Supplier cost {money(sale.supplier_unit_cost)} · Retail {money(sale.selling_price)}</small>
          <small>Current status: {sale.payment_status}</small>
        </span>
      </div><div className={styles.totals}><span>Sale liability<strong>{money(sale.net_liability)}</strong></span><span>Paid to supplier<strong>{money(sale.allocated_payment)}</strong></span><span>Remaining<strong>{money(Math.max(0,sale.net_liability-sale.allocated_payment))}</strong></span></div></>}
      {loading ? <p role="status">Loading payment details…</p> : error ? <p role="alert" className={styles.error}>{error}</p> : payments.length ? payments.map(payment => <section key={payment.id} className={styles.review} style={{ marginBottom: 12 }}>
        <h3>{payment.entry_kind === "reversal" ? "Payment reversal" : "Recorded payment"} · {money(payment.entry_kind === "reversal" ? -payment.amount : payment.amount)}</h3>
        <p>{dateTime(payment.created_at)} · Payment date {payment.payment_date} · {payment.method} · Recorded by {payment.recorded_by}</p>
        <p>Reference: {payment.reference || "None"} · Remaining supplier balance after payment: {payment.remaining_balance == null ? "Not recorded" : money(payment.remaining_balance)}</p>
        {payment.notes && <p>Notes: {payment.notes}</p>}
        {payment.sales.length ? <div className={styles.sales} style={{ marginTop: 10 }}>{payment.sales.map(item => <div key={item.allocation_id} className={styles.sale}>{item.image_url && <Image src={item.image_url} alt="" width={48} height={48} unoptimized className={styles.productImage} />}<span className={styles.saleInfo}><strong>{item.product_name}</strong><small>{item.category} · {packageLabel(item.package_size_grams,item.category)} · Sale {dateTime(item.sold_at)} · {item.quantity} {item.unit}</small><small>Supplier cost {money(item.supplier_unit_cost)} · Retail {money(item.selling_price)} · Liability {money(item.net_liability)}</small><small>Allocated from this payment {money(item.payment_amount)} · Remaining {money(Math.max(0,item.net_liability-item.allocated_payment))} · Current status {item.payment_status}</small></span></div>)}</div> : <p>No sale allocations are linked to this historical payment.</p>}
      </section>) : <p className={styles.empty}>No payment records are linked to this sale.</p>}
    </div>
    <footer className={styles.footer}><button onClick={onClose} className={styles.secondary}>Close</button></footer>
  </div></div>;
}
