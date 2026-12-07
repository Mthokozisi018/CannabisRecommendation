"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireActiveManager, requireAdminClient } from "@/lib/manager/auth";
import { requireAssignedStoreId } from "@/lib/store-scope";
import { assertRateLimit, verifyOrigin } from "@/lib/security";
import { invalidateStoreDisplayCache } from "@/lib/cache/redis";
import { normalizeProductImage, productImageObjectPath } from "@/lib/product-image-upload";
import { isProductCategory, isValidSubcategory, CULTIVATION_TYPES } from "@/lib/manager/options";
import { isValidPackageWeight, MAX_PACKAGE_WEIGHT_GRAMS } from "@/lib/manager/package-sizes";
import { normalizeProductName } from "@/lib/manager/product-names";
import { barcodeError, normalizeBarcode } from "@/lib/barcodes";

const money = z.number().finite().min(0).max(1000000).refine(value => Math.round(value * 100) === value * 100, "Use two decimal places.");
const rowSchema = z.object({
  productId: z.string().uuid().nullable(), productName: z.string().trim().max(160).transform(normalizeProductName),
  category: z.string().refine(isProductCategory), subcategory: z.string().min(1).max(120),
  cultivationType: z.string().nullable(), packageSizeGrams: z.number().finite().positive().max(MAX_PACKAGE_WEIGHT_GRAMS).refine(isValidPackageWeight, "Use up to three decimal places.").nullable(),
  quantity: z.number().int().positive().max(1000000), sellingPrice: money,
  unitCost: money, acquisitionType: z.enum(["purchase", "consignment"]),
  thcPerUnitMg: z.number().nonnegative().nullable(), thcPerPacketMg: z.number().nonnegative().nullable(),
  barcode: z.string().optional()
}).superRefine((value, ctx) => {
  if (!isProductCategory(value.category) || !isValidSubcategory(value.category, value.subcategory))
    ctx.addIssue({ code: "custom", message: "Choose a valid product type." });
  if (!value.productId && !value.productName) ctx.addIssue({ code: "custom", message: "Enter a product name." });
  if (value.packageSizeGrams && value.category !== "Flower") ctx.addIssue({ code: "custom", message: "Packaging applies to Flower only." });
  if (["Flower", "Pre-Rolls"].includes(value.category) && !CULTIVATION_TYPES.includes(value.cultivationType as never))
    ctx.addIssue({ code: "custom", message: "Choose a cultivation type." });
  if (value.barcode && barcodeError(value.barcode)) ctx.addIssue({ code: "custom", message: barcodeError(value.barcode)!, path: ["barcode"] });
});
const receiptSchema = z.object({ requestId: z.string().uuid(), supplierId: z.string().uuid(), rows: z.array(rowSchema).min(1).max(100) });

export async function receiveStockBatchAction(form: FormData) {
  try {
    await verifyOrigin();
    const { supabase, user, profile } = await requireActiveManager();
    await assertRateLimit(`manager:stock-batch:${user.id}`, 30, 60_000);
    const parsed = receiptSchema.parse(JSON.parse(String(form.get("receipt") ?? "{}")));
    const ids = parsed.rows.filter(row => row.productId).map(row => row.productId);
    if (new Set(ids).size !== ids.length) throw new Error("A product can appear only once in a receipt.");
    const storeId = requireAssignedStoreId(profile, "Manager");
    const admin = requireAdminClient();
    const images = await Promise.all(parsed.rows.map(async (_, index) => {
      const file = form.get(`image-${index}`);
      return file instanceof File && file.size ? await normalizeProductImage(file) : null;
    }));
    const { data, error } = await supabase.rpc("receive_stock_batch_with_barcodes_atomic", {
      p_request_id: parsed.requestId, p_supplier_id: parsed.supplierId,
      p_rows: parsed.rows.map(row => row.barcode === undefined ? row : { ...row, barcode: normalizeBarcode(row.barcode) })
    });
    if (error) throw new Error(error.code === "23505" && /barcode/i.test(error.message)
      ? "This barcode is already assigned to another product in your store." : error.message);
    const receipt = Array.isArray(data) ? data[0] : data;
    if (!receipt?.delivery_id) throw new Error("Stock receipt could not be confirmed.");
    const productMap = new Map<number, string>((receipt.products ?? []).map((entry: { index: number; productId: string }) => [entry.index, entry.productId]));
    let imageFailures = 0;
    for (const [index, image] of images.entries()) {
      if (!image) continue;
      const productId = productMap.get(index);
      if (!productId) { imageFailures++; continue; }
      const path = productImageObjectPath(storeId, productId);
      const upload = await admin.storage.from("product-images").upload(path, image.data, { contentType: image.contentType, upsert: false });
      if (upload.error) { imageFailures++; continue; }
      const { data: url } = admin.storage.from("product-images").getPublicUrl(path);
      const { error: updateError } = await admin.from("products").update({ image_bucket: "product-images", image_path: path, image_url: url.publicUrl }).eq("store_id", storeId).eq("id", productId);
      if (updateError) { imageFailures++; await admin.storage.from("product-images").remove([path]); }
    }
    for (const [index, row] of parsed.rows.entries()) {
      if (form.get(`removeImage-${index}`) !== "1" || !row.productId || images[index]) continue;
      const productId = productMap.get(index);
      if (productId !== row.productId) { imageFailures++; continue; }
      const { data: product, error: readError } = await admin.from("products").select("image_bucket,image_path").eq("store_id", storeId).eq("id", productId).single();
      if (readError || !product) { imageFailures++; continue; }
      const { error: updateError } = await admin.from("products").update({ image_bucket: null, image_path: null, image_url: null }).eq("store_id", storeId).eq("id", productId);
      if (updateError) { imageFailures++; continue; }
      if (product.image_bucket === "product-images" && product.image_path) await admin.storage.from("product-images").remove([product.image_path]);
    }
    await invalidateStoreDisplayCache(storeId);
    revalidatePath("/dashboard/manager/inventory");
    revalidatePath("/dashboard/manager/inventory/manage");
    revalidatePath("/dashboard/manager/suppliers");
    revalidatePath("/dashboard/receptionist/products");
    return { ok: true as const, reference: receipt.delivery_reference as string,
      message: imageFailures ? `Stock saved as ${receipt.delivery_reference}; ${imageFailures} product image(s) could not be updated.` : `Stock saved as ${receipt.delivery_reference}.` };
  } catch (error) {
    const message = error instanceof z.ZodError ? error.issues[0]?.message : error instanceof Error ? error.message : "Stock receipt failed.";
    return { ok: false as const, message: message ?? "Stock receipt failed." };
  }
}
