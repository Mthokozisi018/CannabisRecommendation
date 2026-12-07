"use client";

import { useEffect, useRef, useState } from "react";
import { ScanBarcode } from "lucide-react";
import { barcodeError, normalizeBarcode } from "@/lib/barcodes";

export function BarcodeScanInput({ label, onScan, focusToken, placeholder = "Scan or enter a barcode", className = "" }: {
  label: string;
  onScan: (barcode: string) => void | Promise<void>;
  focusToken?: number;
  placeholder?: string;
  className?: string;
}) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const valueRef = useRef("");
  const onScanRef = useRef(onScan);
  const queueRef = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => { onScanRef.current = onScan; }, [onScan]);
  useEffect(() => { if (focusToken) inputRef.current?.focus(); }, [focusToken]);

  function submit() {
    const problem = barcodeError(valueRef.current);
    if (problem) { setError(problem); return; }
    const barcode = normalizeBarcode(valueRef.current);
    valueRef.current = "";
    setValue("");
    setError("");
    queueRef.current = queueRef.current.catch(() => undefined).then(async () => {
      try { await onScanRef.current(barcode); }
      catch { setError("Scan could not be processed. Try again."); }
    });
    inputRef.current?.focus();
  }

  return <div className={className}>
    <label className="block text-sm font-bold text-white" htmlFor={`barcode-${label.replace(/\W/g, "-").toLowerCase()}`}>
      <span className="inline-flex items-center gap-2"><ScanBarcode size={17} aria-hidden="true" />{label}</span>
    </label>
    <div className="mt-1 flex gap-2">
      <input ref={inputRef} id={`barcode-${label.replace(/\W/g, "-").toLowerCase()}`} type="text" inputMode="text"
        autoComplete="off" spellCheck={false} value={value} placeholder={placeholder}
        onChange={event => { valueRef.current = event.target.value; setValue(event.target.value); if (error) setError(""); }}
        onKeyDown={event => { if (event.key === "Enter" || event.key === "Return" || event.code === "NumpadEnter") { event.preventDefault(); if (!event.repeat) submit(); } }}
        className="min-w-0 flex-1 rounded-xl border border-emerald-300/40 bg-[#0b1c12] px-4 py-2.5 text-white placeholder:text-white/45 focus:border-emerald-200 focus:outline-none" />
      <button type="button" onClick={submit} className="rounded-xl border border-emerald-300/50 bg-emerald-800/70 px-3 py-2 text-sm font-bold text-white hover:bg-emerald-700/80">Find</button>
    </div>
    {error && <p role="alert" className="mt-1 text-xs text-amber-200">{error}</p>}
  </div>;
}
