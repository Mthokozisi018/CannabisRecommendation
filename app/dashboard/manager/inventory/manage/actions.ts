"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireActiveManager } from "@/lib/manager/auth";
import { CULTIVATION_TYPES, isProductCategory, PRODUCT_SUBCATEGORIES } from "@/lib/manager/options";
import { hasAddStockClassification } from "@/lib/manager/add-stock-validation";
import type { AddStockSupplier } from "@/lib/manager/add-stock-suppliers";
import { assertRateLimit, verifyOrigin } from "@/lib/security";
import { requireAssignedStoreId } from "@/lib/store-scope";
import { invalidateStoreDisplayCache } from "@/lib/cache/redis";
import { barcodeError, normalizeBarcode } from "@/lib/barcodes";
import { randomBytes } from "node:crypto";

function barcodeFailure(error: { code?: string; message: string } | null) {
  if (error?.code === "23505") return "This barcode is already assigned to another product in your store.";
  return "Barcode could not be saved. Please try again.";
}

async function refreshBarcodeViews(storeId: string) {
  await invalidateStoreDisplayCache(storeId);
  revalidatePath("/dashboard/manager/inventory/manage");
  revalidatePath("/dashboard/manager/inventory");
  revalidatePath("/dashboard/receptionist/products");
}

export async function saveProductBarcodeAction(productId: string, value: string, source: "manufacturer" | "internal" = "manufacturer") {
  try {
    await verifyOrigin();
    const { supabase, user, profile } = await requireActiveManager();
    await assertRateLimit(`manager:barcode-save:${user.id}`, 40, 60_000);
    const id = z.string().uuid().parse(productId);
    const barcode = normalizeBarcode(value);
    const problem = barcodeError(barcode);
    if (problem) return { ok: false as const, message: problem };
    if (source === "internal" && !/^GC-[0-9A-F]{20}$/.test(barcode)) return { ok: false as const, message: "Generate a GreenChoice barcode before saving." };
    const storeId = requireAssignedStoreId(profile, "Manager");
    const { data: product, error: productError } = await supabase.from("products")
      .select("id,product_name,package_size_grams,product_status,is_visible_on_pos")
      .eq("id", id).eq("store_id", storeId).is("deleted_at", null).maybeSingle();
    if (productError || !product || product.product_status !== "active" || product.is_visible_on_pos === false) {
      return { ok: false as const, message: "Select an active sellable product in your store." };
    }
    const { data: conflict, error: conflictError } = await supabase.from("products")
      .select("id").eq("store_id", storeId).eq("barcode", barcode)
      .eq("barcode_active", true).is("deleted_at", null).neq("id", id).limit(1);
    if (conflictError) return { ok: false as const, message: barcodeFailure(conflictError) };
    if (conflict?.length) return { ok: false as const, message: "This barcode is already assigned to another product in your store." };
    const { data, error } = await supabase.from("products")
      .update({ barcode, barcode_active: true, barcode_source: source })
      .eq("id", id).eq("store_id", storeId).is("deleted_at", null)
      .select("id,barcode,barcode_active,barcode_source").single();
    if (error) return { ok: false as const, message: barcodeFailure(error) };
    if (!data) return { ok: false as const, message: "Product is not available in your store." };
    await refreshBarcodeViews(storeId);
    return { ok: true as const, message: `Barcode successfully assigned to ${product.product_name}${product.package_size_grams ? ` — ${product.package_size_grams}g` : ""}.`,
      barcode: data.barcode as string, barcodeActive: true, barcodeSource: source };
  } catch {
    return { ok: false as const, message: "Barcode could not be saved. Please try again." };
  }
}

export async function setProductBarcodeActiveAction(productId: string, active: boolean) {
  try {
    await verifyOrigin();
    const { supabase, user, profile } = await requireActiveManager();
    await assertRateLimit(`manager:barcode-status:${user.id}`, 40, 60_000);
    const id = z.string().uuid().parse(productId);
    const storeId = requireAssignedStoreId(profile, "Manager");
    const { data, error } = await supabase.from("products")
      .update({ barcode_active: active })
      .eq("id", id).eq("store_id", storeId).is("deleted_at", null).not("barcode", "is", null)
      .select("id,barcode,barcode_active").single();
    if (error) return { ok: false as const, message: barcodeFailure(error) };
    if (!data) return { ok: false as const, message: "Barcode assignment is unavailable." };
    await refreshBarcodeViews(storeId);
    return { ok: true as const, message: active ? "Barcode reactivated." : "Barcode deactivated.", barcodeActive: active };
  } catch {
    return { ok: false as const, message: "Barcode status could not be changed. Please try again." };
  }
}

export async function generateInternalBarcodeAction() {
  try {
    await verifyOrigin();
    const { supabase, user, profile } = await requireActiveManager();
    await assertRateLimit(`manager:barcode-generate:${user.id}`, 40, 60_000);
    const storeId = requireAssignedStoreId(profile, "Manager");
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const barcode = `GC-${randomBytes(10).toString("hex").toUpperCase()}`;
      const { data, error } = await supabase.from("products").select("id")
        .eq("store_id", storeId).eq("barcode", barcode).eq("barcode_active", true)
        .is("deleted_at", null).limit(1);
      if (error) break;
      if (!data?.length) return { ok: true as const, barcode };
    }
    return { ok: false as const, message: "Could not generate a unique barcode. Please retry." };
  } catch {
    return { ok: false as const, message: "Barcode generation is unavailable. Please retry." };
  }
}

export type AddStockSupplierState = { ok: boolean; message: string; supplier?: AddStockSupplier };
const schema = z.object({
  name: z.string().trim().min(2, "Enter a supplier name.").max(160),
  contactPerson: z.string().trim().max(160),
  email: z.union([z.literal(""), z.string().trim().email()]),
  phone: z.string().trim().max(40),
  category: z.string().refine(isProductCategory, "Select a category."),
  subcategory: z.string().min(1, "Select a product type first.")
}).superRefine((value, ctx) => {
  if (!isProductCategory(value.category)) return;
  const allowed = hasAddStockClassification(value.category) ? CULTIVATION_TYPES : PRODUCT_SUBCATEGORIES[value.category];
  if (!allowed.includes(value.subcategory as never)) ctx.addIssue({ code: "custom", message: "Select a valid supplier category.", path: ["subcategory"] });
});

export async function registerAddStockSupplier(_previous: AddStockSupplierState, form: FormData): Promise<AddStockSupplierState> {
  try {
    await verifyOrigin();
    const { supabase, user } = await requireActiveManager();
    await assertRateLimit(`manager:supplier-save:${user.id}`, 30, 60 * 60_000);
    const parsed = schema.parse(Object.fromEntries(["name", "contactPerson", "email", "phone", "category", "subcategory"].map((key) => [key, form.get(key) ?? ""])));
    const categories = [{ category: parsed.category, subcategory: parsed.subcategory }];
    const { data, error } = await supabase.rpc("save_supplier_atomic", {
      p_supplier_id: null, p_name: parsed.name, p_contact_person: parsed.contactPerson,
      p_phone: parsed.phone, p_email: parsed.email, p_address: "", p_notes: "", p_status: "active", p_categories: categories
    });
    if (error) return { ok: false, message: error.message.includes("duplicate_supplier") ? "This supplier already exists in your store. Select the existing supplier." : "Supplier could not be saved. Please try again." };
    const result = Array.isArray(data) ? data[0] : data;
    if (!result?.supplier_id) throw new Error("Supplier could not be saved.");
    revalidatePath("/dashboard/manager/inventory/manage");
    return { ok: true, message: "Supplier registered.", supplier: { id: result.supplier_id, name: parsed.name, categories } };
  } catch (error) {
    return { ok: false, message: error instanceof z.ZodError ? error.issues[0].message : error instanceof Error ? error.message : "Supplier could not be saved." };
  }
}
