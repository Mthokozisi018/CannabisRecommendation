"use server";

import { requireActiveManager } from "@/lib/manager/auth";
import { requireAssignedStoreId } from "@/lib/store-scope";
import { assertRateLimit } from "@/lib/security";
import { barcodeError, normalizeBarcode } from "@/lib/barcodes";

export async function lookupManagerBarcodeAction(value: string) {
  const barcode = normalizeBarcode(value);
  const problem = barcodeError(barcode);
  if (problem) return { ok: false as const, barcode, message: problem };
  try {
    const { supabase, user, profile } = await requireActiveManager();
    const storeId = requireAssignedStoreId(profile, "Manager");
    await assertRateLimit(`manager:barcode-test:${user.id}`, 120, 60_000);
    const { data, error } = await supabase.from("products")
      .select("id,product_name,category,package_size_grams")
      .eq("store_id", storeId).eq("barcode", barcode).eq("barcode_active", true).is("deleted_at", null).maybeSingle();
    if (error) throw error;
    return data ? { ok: true as const, barcode, productName: data.product_name as string, category: data.category as string,
      packageSizeGrams: data.package_size_grams as number | null, message: "Scanner input received. Product found in your store." }
      : { ok: false as const, barcode, message: "Scanner input received. Product not found in your store." };
  } catch {
    return { ok: false as const, barcode, message: "Barcode lookup is unavailable. Please try again." };
  }
}
