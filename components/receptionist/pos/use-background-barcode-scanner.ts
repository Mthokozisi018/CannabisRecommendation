"use client";

import { useEffect } from "react";
import { HIDBarcodeBuffer } from "@/components/receptionist/pos/hid-scanner";

const PREFIX_STORAGE_KEY = "greenchoice:pos-scanner-prefix";

function isEditable(element: Element | null) {
  return Boolean(element?.closest('input, textarea, select, [contenteditable="true"], [role="textbox"]'));
}

export function useBackgroundBarcodeScanner(onScan: (barcode: string) => void, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    // A scanner without Enter can be configured to send F9 before each barcode.
    let prefix: "F9" | null = null;
    try { if (window.localStorage.getItem(PREFIX_STORAGE_KEY) === "F9") prefix = "F9"; } catch { /* Enter-suffix scanning remains available. */ }
    const buffer = new HIDBarcodeBuffer(prefix);
    let flushTimer: number | undefined;
    const clearPending = () => {
      window.clearTimeout(flushTimer);
      buffer.reset();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (document.visibilityState !== "visible" || event.isComposing || event.repeat || event.ctrlKey || event.altKey || event.metaKey ||
          document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]') ||
          isEditable(event.target instanceof Element ? event.target : null) || isEditable(document.activeElement)) {
        clearPending();
        return;
      }
      if (event.key === "F9" && prefix === "F9") event.preventDefault();
      else if (event.key.length === 1 && /^[\x20-\x7e]$/.test(event.key)) event.preventDefault();
      else if (event.key === "Enter" && buffer.hasPendingInput) event.preventDefault();

      const barcode = buffer.push(event.key, performance.now());
      window.clearTimeout(flushTimer);
      if (barcode) onScan(barcode);
      else if (buffer.isPrefixed && buffer.hasPendingInput) {
        flushTimer = window.setTimeout(() => {
          const completed = buffer.flushPrefixed();
          if (completed) onScan(completed);
        }, 120);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("blur", clearPending);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("blur", clearPending);
      clearPending();
    };
  }, [enabled, onScan]);
}
