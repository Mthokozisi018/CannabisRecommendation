export const UNKNOWN_BARCODE_MESSAGE = "Product not found. This barcode is not registered in your store.";

/** Keep leading zeros: UPC-A and EAN values are identifiers, never numbers. */
export function normalizeBarcode(value: string): string {
  return value.replace(/[\r\n]+$/g, "").trim();
}

export function barcodeError(value: string): string | null {
  const barcode = normalizeBarcode(value);
  if (!barcode) return "Enter or scan a product barcode.";
  if (barcode.length > 128 || !/^[\x20-\x7e]+$/.test(barcode)) {
    return "Use a barcode with 1 to 128 printable characters.";
  }
  return null;
}

export function findBarcodeProduct<T extends { barcode?: string | null; barcodeActive?: boolean; barcode_active?: boolean }>(products: readonly T[], value: string): T | null {
  const barcode = normalizeBarcode(value);
  return products.find(product => product.barcode === barcode && product.barcodeActive !== false && product.barcode_active !== false) ?? null;
}
