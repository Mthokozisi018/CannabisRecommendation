"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { AlertTriangle, Eye, EyeOff, Package, SquarePen, Trash2 } from "lucide-react";
import { initialState, PendingSpinner, type ManagerFormAction } from "@/components/manager/forms/shared";
import type { ManagerInventoryProduct } from "@/lib/manager/data";

export function InventoryProductActions({ product, onEdit, onPackage, visibilityAction, archiveAction, onProductArchived, onVisibilityChanged, compact = false, packageEnabled = true }: {
  product: ManagerInventoryProduct;
  onEdit: (id: string) => void;
  onPackage: (id: string) => void;
  visibilityAction: ManagerFormAction;
  archiveAction: ManagerFormAction;
  onProductArchived: (id: string, message: string) => void;
  onVisibilityChanged: (id: string, visible: boolean, message: string) => void;
  compact?: boolean;
  packageEnabled?: boolean;
}) {
  const [visibilityState, visibilityFormAction, visibilityPending] = useActionState(visibilityAction, initialState);
  const [deleteState, deleteFormAction, deletePending] = useActionState(archiveAction, initialState);
  const [confirmVisibility, setConfirmVisibility] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const handledVisibility = useRef<typeof visibilityState | null>(null);
  const handledDelete = useRef<typeof deleteState | null>(null);
  const visible = product.is_visible_on_pos !== false;
  const visibilityTitle = visible ? "Remove from POS" : "Put Back on POS";
  const eligible = packageEnabled && (product.category === "Flower" || product.category === "Pre-Rolls");
  const button = `inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-bold transition focus-visible:ring-2 focus-visible:ring-emerald-200 ${compact ? "w-full sm:w-auto" : "w-full"}`;

  useEffect(() => {
    if (!visibilityState.ok || visibilityState.productId !== product.id || typeof visibilityState.isVisibleOnPos !== "boolean" || handledVisibility.current === visibilityState) return;
    handledVisibility.current = visibilityState;
    setConfirmVisibility(false);
    onVisibilityChanged(product.id, visibilityState.isVisibleOnPos, visibilityState.message);
  }, [onVisibilityChanged, product.id, visibilityState]);
  useEffect(() => {
    if (!deleteState.ok || deleteState.productId !== product.id || handledDelete.current === deleteState) return;
    handledDelete.current = deleteState;
    setConfirmDelete(false);
    onProductArchived(product.id, deleteState.message);
  }, [deleteState, onProductArchived, product.id]);

  return <>
    <div className={compact ? "flex flex-wrap gap-1.5" : "mt-auto grid gap-1.5 pt-2"}>
      <button type="button" onClick={() => onEdit(product.id)} className={`${button} border-emerald-400/50 bg-emerald-600 text-white hover:bg-emerald-500`}><SquarePen size={15} aria-hidden="true" />Edit Product</button>
      {eligible && <button type="button" onClick={() => onPackage(product.id)} className={`${button} border-emerald-300/55 bg-[#176b42] text-white shadow-[0_4px_14px_rgba(16,185,129,0.18)] hover:bg-[#218052] hover:shadow-[0_6px_20px_rgba(16,185,129,0.28)]`}><Package size={15} aria-hidden="true" />Package Product</button>}
      <button type="button" onClick={() => setConfirmVisibility(true)} className={`${button} ${visible ? "border-amber-200/30 bg-amber-500/12 text-amber-100 hover:border-amber-200/55" : "border-emerald-300/35 bg-emerald-500/15 text-emerald-100 hover:border-emerald-300/65"}`}>
        {visible ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}{visibilityTitle}
      </button>
      <button type="button" onClick={() => setConfirmDelete(true)} className={`${button} border-red-300/35 bg-red-500/15 text-red-100 hover:border-red-200/65`}><Trash2 size={15} aria-hidden="true" />Delete Product</button>
      {!visibilityState.ok && visibilityState.message && <p role="alert" className="text-xs text-red-200">{visibilityState.message}</p>}
      {!deleteState.ok && deleteState.message && <p role="alert" className="text-xs text-red-200">{deleteState.message}</p>}
    </div>
    {confirmVisibility && <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 px-4 py-6 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={visibilityTitle}>
      <form action={visibilityFormAction} className="w-full max-w-sm rounded-xl border border-emerald-300/30 bg-[#071a10] p-5 text-white shadow-2xl">
        <input type="hidden" name="productId" value={product.id} /><input type="hidden" name="isVisibleOnPos" value={String(!visible)} />
        <div className="flex gap-3"><AlertTriangle size={22} className="shrink-0 text-amber-200" /><div><h2 className="text-lg font-extrabold">{visibilityTitle}</h2><p className="mt-2 text-sm text-white/70">{visible ? "This product will be hidden from the receptionist POS. It will not be deleted." : "This product will be shown on the receptionist POS again."}</p></div></div>
        <div className="mt-5 flex justify-end gap-2"><button type="button" onClick={() => setConfirmVisibility(false)} className="rounded-lg border border-white/25 px-4 py-2">Cancel</button><button disabled={visibilityPending} className="inline-flex items-center gap-2 rounded-lg bg-lime-500 px-4 py-2 font-bold text-black disabled:opacity-50">{visibilityPending && <PendingSpinner />}{visibilityTitle}</button></div>
      </form>
    </div>}
    {confirmDelete && <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 px-4 py-6 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Delete Product">
      <form action={deleteFormAction} className="w-full max-w-sm rounded-xl border border-red-300/35 bg-[#071a10] p-5 text-white shadow-2xl">
        <input type="hidden" name="productId" value={product.id} />
        <div className="flex gap-3"><Trash2 size={22} className="shrink-0 text-red-200" /><div><h2 className="text-lg font-extrabold">Delete Product</h2><p className="mt-2 text-sm text-white/70">This product will be removed from Manage Inventory and hidden from the receptionist POS. Stock history and sales records will remain.</p></div></div>
        <div className="mt-5 flex justify-end gap-2"><button type="button" onClick={() => setConfirmDelete(false)} className="rounded-lg border border-white/25 px-4 py-2">Cancel</button><button disabled={deletePending} className="inline-flex items-center gap-2 rounded-lg bg-red-500 px-4 py-2 font-bold disabled:opacity-50">{deletePending && <PendingSpinner />}Delete Product</button></div>
      </form>
    </div>}
  </>;
}
