"use client";

import { createPortal } from "react-dom";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, Search } from "lucide-react";

export type HistoryFilterOption = { value: string; label: string };

export function StockTakeHistoryFilter({ label, value, display, active, options, onSelect, searchable = false, keepOpenOnSelect, children }: {
  label: string;
  value: string;
  display: string;
  active: boolean;
  options: HistoryFilterOption[];
  onSelect: (value: string) => void;
  searchable?: boolean;
  keepOpenOnSelect?: (value: string) => boolean;
  children?: ReactNode;
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [position, setPosition] = useState({ left: 12, top: 12 });
  const matches = options.filter(option => option.label.toLocaleLowerCase().includes(search.toLocaleLowerCase()));

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!buttonRef.current?.contains(event.target as Node) && !menuRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    const closeResize = () => setOpen(false);
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeEscape);
    window.addEventListener("resize", closeResize);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeEscape);
      window.removeEventListener("resize", closeResize);
    };
  }, [open]);

  return <>
    <button ref={buttonRef} type="button" aria-label={`${label} filter`} aria-expanded={open} onClick={() => {
      const rect = buttonRef.current?.getBoundingClientRect();
      if (rect) setPosition({ left: Math.max(12, Math.min(rect.left, window.innerWidth - 276)), top: Math.max(12, Math.min(rect.bottom + 6, window.innerHeight - 310)) });
      setSearch(""); setOpen(!open);
    }} className="grid min-w-32 max-w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-1 gap-y-1 text-left text-xs font-extrabold uppercase tracking-[0.03em] text-emerald-50">
      <span className="col-span-2 whitespace-nowrap">{label}</span>
      <span title={display} className={`min-w-0 max-w-36 truncate rounded-full border px-2 py-0.5 text-[11px] font-semibold normal-case tracking-normal ${active ? "border-emerald-300/60 bg-emerald-600/75 text-white" : "border-emerald-300/30 bg-emerald-700/35 text-emerald-100"}`}>{display}</span>
      <ChevronDown size={14} className="shrink-0 text-emerald-200" aria-hidden="true" />
    </button>
    {open && createPortal(<div ref={menuRef} role="dialog" aria-label={`${label} options`} style={{ position: "fixed", left: position.left, top: position.top, width: 264 }} className="z-[80] max-h-[min(70vh,380px)] overflow-y-auto rounded-xl border border-emerald-300/45 bg-[#092418] p-2 text-white shadow-[0_16px_36px_rgba(0,0,0,0.65)] backdrop-blur-xl">
      {searchable && <label className="relative mb-2 block"><Search size={15} className="absolute left-3 top-3 text-emerald-200" aria-hidden="true" /><input autoFocus aria-label={`Search ${label.toLowerCase()}`} value={search} onChange={event => setSearch(event.target.value)} className="min-h-10 w-full rounded-lg border border-emerald-300/30 bg-[#06180f] pl-9 pr-2 text-sm outline-none focus:border-emerald-300" placeholder="Search products" /></label>}
      <div className="grid gap-1">{matches.map(option => <button key={option.value} type="button" aria-pressed={value === option.value} title={option.label} onClick={() => { onSelect(option.value); if (!keepOpenOnSelect?.(option.value)) setOpen(false); }} className={`min-h-9 truncate rounded-lg px-3 py-2 text-left text-sm transition hover:bg-emerald-700/60 ${value === option.value ? "bg-emerald-600 font-bold" : "text-white/85"}`}>{option.label}</button>)}</div>
      {matches.length === 0 && <p className="px-3 py-2 text-sm text-white/60">No matching products.</p>}
      {children && <div className="mt-2 border-t border-emerald-300/20 pt-2">{children}</div>}
    </div>, document.body)}
  </>;
}
