"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { ManagerInventoryProduct } from "@/lib/manager/data";
import type { StockLocation } from "@/lib/manager/stock-locations";
import { countManagerStockAction } from "@/app/dashboard/manager/inventory/stock-actions";
import { StockOperationHeader, operationActionClass, operationFieldClass, operationPanelClass } from "./StockOperationHeader";

export function StockCountReviewDialog({ product, stock, location, count, onBack, onComplete, demoCount }: {
  product: ManagerInventoryProduct;
  stock: StockLocation;
  location: "bank" | "floor";
  count: number;
  onBack: () => void;
  onComplete: (message: string) => void;
  demoCount?: (input: { productId: string; location: "bank" | "floor"; count: number; reason: string }) => void;
}) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [noReasonProvided, setNoReasonProvided] = useState(false);
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const submitting = useRef(false);
  const requestId = useRef(crypto.randomUUID());
  const expected = location === "bank" ? stock.bank : stock.floor + stock.reserved;
  const difference = count - expected;
  const unit = product.category === "Flower" && product.package_size_grams == null ? "grams" : "units";
  const valid = Number.isInteger(count) && count >= 0 && count <= 1_000_000 &&
    (noReasonProvided || reason.trim().length >= 5);
  const status = difference < 0 ? "Stock Loss" : difference > 0 ? "Stock Gain" : "Accurate Count";
  const statusTone = difference < 0 ? "border-red-300/40 bg-red-800/30 text-red-100" : difference > 0 ? "border-amber-300/40 bg-amber-800/30 text-amber-100" : "border-lime-300/40 bg-emerald-700/40 text-lime-100";

  function confirm() {
    if (!valid || submitting.current) return;
    submitting.current = true;
    start(async () => {
      try {
        if (demoCount) { demoCount({ productId: product.id, location, count, reason: reason.trim() || "No reason provided" }); onComplete("Demonstration stock count recorded."); return; }
        const result = await countManagerStockAction({ productId: product.id, location, count, expected, reason: reason.trim(), noReasonProvided, requestId: requestId.current });
        if (result.ok) { router.refresh(); onComplete(result.message); }
        else { setMessage(result.message); submitting.current = false; }
      } catch { setMessage("Stock count could not be saved. Please try again."); submitting.current = false; }
    });
  }

  return <div role="dialog" aria-modal="true" aria-label={`Stock Count Review for ${product.product_name}`} className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/80 p-3 backdrop-blur-sm sm:p-5">
    <div className={operationPanelClass}>
      <StockOperationHeader product={product} title="Stock Count Review" location={location} onClose={onBack} />
      <div className="mt-5 grid gap-2 rounded-xl border border-emerald-300/25 bg-[#092619] p-3 text-sm">
        {[["Stock Location", location === "bank" ? "Bank" : "Floor"], ["System Recorded Stock", `${expected} ${unit}`], ["Physically Counted Stock", `${count} ${unit}`], ["Stock Difference", `${difference > 0 ? "+" : ""}${difference} ${unit}`]].map(([label, value]) =>
          <div key={label} className="flex justify-between gap-3 border-b border-emerald-300/10 pb-2 last:border-0 last:pb-0"><span className="text-emerald-100/70">{label}</span><strong className="text-right tabular-nums">{value}</strong></div>)}
        <div className="flex items-center justify-between gap-3"><span className="text-emerald-100/70">Count Status</span><strong className={`rounded-lg border px-3 py-1 ${statusTone}`}>{status}</strong></div>
      </div>
      {location === "floor" && <p className="mt-2 text-xs text-emerald-100/70">Floor count includes {stock.reserved} reserved {unit} still physically present.</p>}
      <div className="mt-5 grid gap-3">
        <label className="grid gap-1.5 text-xs font-semibold text-emerald-100/80">Reason<textarea className={`${operationFieldClass} min-h-[150px] resize-y`} maxLength={500} value={reason} disabled={noReasonProvided} onChange={event => setReason(event.target.value)} placeholder="Enter the reason for the stock discrepancy..." /></label>
        <label className="flex items-center gap-2 text-sm font-semibold text-emerald-100/85"><input type="checkbox" checked={noReasonProvided} onChange={event => { setNoReasonProvided(event.target.checked); if (event.target.checked) setReason(""); }} className="size-4 accent-emerald-500" />No reason provided</label>
      </div>
      {!Number.isInteger(count) && <p role="alert" className="mt-3 rounded-lg border border-amber-300/35 bg-amber-900/25 p-3 text-sm text-amber-100">Fractional gram counts cannot yet be saved. The stock lot ledger and history currently store whole quantities; a database migration is required before fractional adjustments are safe.</p>}
      {message && <p role="alert" className="mt-3 rounded-lg border border-amber-300/35 bg-amber-900/25 p-3 text-sm text-amber-100">{message}</p>}
      <div className="mt-5 flex flex-wrap justify-end gap-2"><button type="button" onClick={onBack} disabled={pending} className="min-h-10 rounded-xl border border-emerald-300/30 bg-[#153622] px-4 py-2 text-sm font-semibold text-white hover:bg-[#205033]">Back to Counting</button><button type="button" onClick={confirm} disabled={!valid || pending} className={operationActionClass}>{pending ? "Saving..." : "Confirm Stock Count"}</button></div>
    </div>
  </div>;
}
