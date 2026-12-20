"use client";

import { useEffect, useState } from "react";
import { loadManagerStockEventsAction } from "@/app/dashboard/manager/inventory/stock-actions";
import type { ManagerInventoryProduct } from "@/lib/manager/data";
import type { StockLocationEvent } from "@/lib/manager/stock-locations";
import { StockOperationHeader, operationPanelClass } from "./StockOperationHeader";

export function StockMovementHistoryDialog({ product, onClose, demoEvents }: { product: ManagerInventoryProduct; onClose: () => void; demoEvents?: StockLocationEvent[] }) {
  const [events, setEvents] = useState<StockLocationEvent[]>(demoEvents ?? []);
  const [message, setMessage] = useState(demoEvents ? "" : "Loading movements...");
  useEffect(() => {
    if (demoEvents) return;
    let active = true;
    loadManagerStockEventsAction(product.id).then(result => {
      if (!active) return;
      if (result.ok) { setEvents(result.events); setMessage(""); }
      else setMessage(result.message);
    });
    return () => { active = false; };
  }, [demoEvents, product.id]);
  return <div role="dialog" aria-modal="true" aria-label={`Movement History for ${product.product_name}`} className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/80 p-3 backdrop-blur-sm sm:p-5"><div className={operationPanelClass}><StockOperationHeader product={product} title="Movement History" onClose={onClose} /><div className="mt-5 max-h-[60vh] overflow-auto rounded-xl border border-emerald-300/20 bg-[#071c12]"><table className="w-full min-w-[500px] text-left text-sm"><thead className="bg-[#103b26] text-emerald-50"><tr>{["Date", "Action", "Location", "Change", "Reason"].map(label => <th key={label} scope="col" className="px-3 py-2.5">{label}</th>)}</tr></thead><tbody>{events.map(event => <tr key={event.id} className="border-t border-emerald-200/10 even:bg-emerald-300/5"><td className="px-3 py-2">{new Date(event.created_at).toLocaleString("en-ZA", { timeZone: "Africa/Johannesburg" })}</td><td className="px-3 py-2">{event.packaging ? "Packaging conversion" : event.kind}</td><td className="px-3 py-2 capitalize">{event.location}</td><td className="px-3 py-2 tabular-nums">{event.quantity_changed}</td><td className="px-3 py-2">{event.packaging ? <span className="block min-w-[220px]"><strong>{event.packaging.reference}</strong><span className="block break-words text-xs text-emerald-100/75">{event.packaging.source_name_snapshot} ({event.packaging.source_quantity}) → {event.packaging.target_name_snapshot} ({event.packaging.target_quantity})</span><span className="block text-xs text-emerald-100/60">{event.packaging.package_count} packages · {event.packaging.actor_name_snapshot}</span></span> : event.reason}</td></tr>)}</tbody></table>{message && <p role="status" className="p-4 text-white/70">{message}</p>}{!message && events.length === 0 && <p className="p-4 text-white/60">No stock movements recorded.</p>}</div></div></div>;
}
