"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { transferManagerStockAction } from "@/app/dashboard/manager/inventory/stock-actions";
import type { ManagerInventoryProduct } from "@/lib/manager/data";
import type { StockLocation } from "@/lib/manager/stock-locations";
import { StockOperationHeader, operationActionClass, operationFieldClass, operationPanelClass } from "./StockOperationHeader";

export function StockTransferDialog({ product, stock, initialLocation, onClose, onSuccess, demoTransfer }: {
  product: ManagerInventoryProduct; stock: StockLocation; initialLocation: "bank" | "floor";
  onClose: () => void; onSuccess: (message: string) => void;
  demoTransfer?: (input: { productId: string; location: "bank" | "floor"; quantity: number; reason: string }) => void;
}) {
  const router = useRouter();
  const [location, setLocation] = useState(initialLocation);
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");
  const [review, setReview] = useState(false);
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const submitting = useRef(false);
  const pendingRequest = useRef<{ payload: string; requestId: string } | null>(null);
  const amount = Number(quantity);
  const available = location === "bank" ? stock.bank : stock.floor;
  const valid = Number.isInteger(amount) && amount > 0 && amount <= available && reason.trim().length >= 5 && reason.trim().length <= 500;
  const rows = [["Bank", stock.bank, stock.bank + (location === "floor" ? amount : -amount)], ["Floor Available", stock.floor, stock.floor + (location === "bank" ? amount : -amount)], ["Reserved", stock.reserved, stock.reserved], ["Total", stock.total, stock.total]] as const;

  function save() {
    if (!valid || pending || submitting.current) return;
    submitting.current = true;
    const payload = JSON.stringify({ productId: product.id, location, quantity: amount, reason: reason.trim() });
    const storageKey = `greenchoice:stock-transfer:${product.id}`;
    try {
      const stored = window.sessionStorage.getItem(storageKey);
      if (stored) {
        const parsed = JSON.parse(stored) as { payload?: string; requestId?: string };
        if (parsed.payload === payload && parsed.requestId && /^[0-9a-f-]{36}$/i.test(parsed.requestId)) {
          pendingRequest.current = { payload, requestId: parsed.requestId };
        }
      }
    } catch { /* Session storage may be unavailable; the in-memory key still protects retries. */ }
    if (pendingRequest.current?.payload !== payload) pendingRequest.current = { payload, requestId: crypto.randomUUID() };
    const requestId = pendingRequest.current.requestId;
    try { window.sessionStorage.setItem(storageKey, JSON.stringify(pendingRequest.current)); } catch { /* Keep the in-memory key. */ }
    start(async () => {
      try {
        if (demoTransfer) { demoTransfer({ productId: product.id, location, quantity: amount, reason: reason.trim() }); onSuccess("Demonstration stock transfer recorded."); onClose(); return; }
        const result = await transferManagerStockAction({ productId: product.id, location, quantity: amount, reason: reason.trim(), requestId });
        if (result.ok) {
          try {
            const stored = window.sessionStorage.getItem(storageKey);
            if (stored && (JSON.parse(stored) as { requestId?: string }).requestId === requestId) window.sessionStorage.removeItem(storageKey);
          } catch { /* The server result is authoritative. */ }
          pendingRequest.current = null;
          router.refresh(); onSuccess(result.message); onClose();
        } else { setMessage(result.message); setReview(false); submitting.current = false; }
      } catch { setMessage("Transfer could not be confirmed. Retry with the same details."); setReview(false); submitting.current = false; }
    });
  }

  return <div role="dialog" aria-modal="true" aria-label={`Stock Transfer for ${product.product_name}`} className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/80 p-3 backdrop-blur-sm sm:p-5">
    <div className={operationPanelClass}>
      <StockOperationHeader product={product} title="Stock Transfer" onClose={onClose} />
      <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Current stock">{([["Bank Stock", stock.bank], ["Floor Available", stock.floor], ["Reserved Stock", stock.reserved], ["Total Stock", stock.total]] as const).map(([label, value]) => <div key={label} className="rounded-xl border border-emerald-300/30 bg-[linear-gradient(145deg,rgba(20,80,48,0.7),rgba(8,39,25,0.88))] px-3 py-2.5"><p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-100/70">{label}</p><p className="mt-1 text-xl font-extrabold tabular-nums text-lime-100">{value}</p></div>)}</div>
      <div className="mt-5 grid gap-3">
        <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2 rounded-xl border border-emerald-300/20 bg-[#0a2417] p-3"><label className="grid min-w-0 gap-1.5 text-xs font-semibold text-emerald-100/80">Transfer From<select className={operationFieldClass} value={location} onChange={event => { setLocation(event.target.value as "bank" | "floor"); setReview(false); }}><option value="bank">Bank</option><option value="floor">Floor</option></select></label><ArrowRight className="mb-3 text-lime-300" size={18} aria-hidden="true" /><div className="grid gap-1.5 text-xs font-semibold text-emerald-100/80"><span>Transfer To</span><span className="flex min-h-11 items-center rounded-xl border border-emerald-300/25 bg-[#153b28] px-3 text-sm font-bold text-white">{location === "bank" ? "Floor" : "Bank"}</span></div></div>
        <p className="text-xs font-semibold text-emerald-100/70">Available to transfer from {location === "bank" ? "Bank" : "Floor"}: {available}. Reserved stock is protected.</p>
        <label className="grid gap-1.5 text-xs font-semibold text-emerald-100/80">Quantity to Transfer<input className={operationFieldClass} type="number" min="1" max={available} step="1" value={quantity} onChange={event => { setQuantity(event.target.value); setReview(false); }} /></label>
        <label className="grid gap-1.5 text-xs font-semibold text-emerald-100/80">Reason for Transfer<input className={operationFieldClass} maxLength={500} value={reason} onChange={event => { setReason(event.target.value); setReview(false); }} /></label>
        {!review ? <button type="button" disabled={!valid || pending} onClick={() => setReview(true)} className={operationActionClass}>Review Transfer</button> : <div className="rounded-xl border border-emerald-300/30 bg-[#123321] p-3"><p className="text-sm font-bold text-white">Confirm {amount} units from {location} to {location === "bank" ? "floor" : "bank"}?</p><div className="mt-3 overflow-x-auto rounded-lg border border-emerald-300/20"><table aria-label="Transfer preview" className="w-full min-w-[360px] text-left text-xs sm:text-sm"><thead className="bg-[#1a4930]"><tr><th className="px-3 py-2">Location</th><th className="px-3 py-2 text-right">Before</th><th className="px-3 py-2 text-right">After</th></tr></thead><tbody>{rows.map(([label, before, after]) => <tr key={label} className="border-t border-emerald-300/15 even:bg-emerald-300/5"><th scope="row" className="px-3 py-2">{label}</th><td className="px-3 py-2 text-right">{before}</td><td className="px-3 py-2 text-right font-bold text-lime-100">{after}</td></tr>)}</tbody></table></div><div className="mt-3 flex gap-2"><button type="button" onClick={save} disabled={!valid || pending} className={operationActionClass}>{pending ? "Saving..." : "Confirm Transfer"}</button><button type="button" onClick={() => setReview(false)} className="min-h-10 rounded-xl border border-emerald-300/30 bg-[#153622] px-4 py-2 text-sm font-semibold">Back</button></div></div>}
        {message && <p role="alert" className="rounded-lg border border-amber-300/25 bg-amber-500/10 p-2 text-sm text-amber-100">{message}</p>}
      </div>
    </div>
  </div>;
}
