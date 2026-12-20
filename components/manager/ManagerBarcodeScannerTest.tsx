"use client";

import { useState } from "react";
import { BarcodeScanInput } from "@/components/BarcodeScanInput";
import { lookupManagerBarcodeAction } from "@/app/dashboard/manager/store/barcode-actions";

type TestResult = Awaited<ReturnType<typeof lookupManagerBarcodeAction>>;

export function ManagerBarcodeScannerTest({ demoLookup }: { demoLookup?: (barcode: string) => TestResult }) {
  const [result, setResult] = useState<TestResult | null>(null);
  const [loading, setLoading] = useState(false);

  async function testBarcode(barcode: string) {
    setResult(null);
    setLoading(true);
    try { setResult(demoLookup ? demoLookup(barcode) : await lookupManagerBarcodeAction(barcode)); }
    finally { setLoading(false); }
  }

  return <section className="mt-5 rounded-lg border border-[#36d179]/65 bg-[#031008]/90 p-5 shadow-[0_20px_50px_rgba(0,0,0,0.28)] sm:p-6" aria-labelledby="scanner-test-title">
    <h2 id="scanner-test-title" className="text-xl font-extrabold">Barcode Scanner</h2>
    <h3 className="mt-2 text-base font-bold text-emerald-100">Test Your Barcode Scanner</h3>
    <p className="mt-1 text-sm text-white/70">Connect your USB or Bluetooth barcode scanner, click the field below, and scan a barcode.</p>
    <p className="mt-1 text-sm text-white/60">If your scanner does not send Enter, click Find after scanning. This tests input and store product lookup; it cannot detect a physical connection.</p>
    <BarcodeScanInput label="Scanner test field" onScan={testBarcode} className="mt-4 max-w-xl" />
    {loading && <p role="status" className="mt-3 text-sm text-emerald-100">Checking barcode…</p>}
    {result && <div role="status" className={`mt-3 rounded-lg border p-3 text-sm ${result.ok ? "border-emerald-300/40 bg-emerald-800/25 text-emerald-50" : "border-amber-300/35 bg-amber-900/20 text-amber-100"}`}>
      <p className="font-bold">Scanner Input Received</p>
      <p className="mt-1">Barcode: <strong className="break-all">{result.barcode}</strong></p>
      {result.ok ? <><p className="mt-1">Product: <strong>{result.productName}</strong></p><p>Packaging: {result.packageSizeGrams ? `${result.packageSizeGrams}g` : "Standard"}</p><p>Status: Registered</p></> : <p className="mt-1">{result.message.includes("not found") ? "Barcode received, but no matching product was found." : result.message}</p>}
    </div>}
  </section>;
}
