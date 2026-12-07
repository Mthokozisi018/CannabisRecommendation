"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireActiveManager } from "@/lib/manager/auth";
import { requireAssignedStoreId } from "@/lib/store-scope";
import { verifyOrigin, assertRateLimit } from "@/lib/security";
import { invalidateStoreDisplayCache } from "@/lib/cache/redis";
import type { PackagingConfiguration } from "@/lib/manager/packaging-configurations";

const configurationSchema = z.object({
  name: z.string().trim().min(1).max(80),
  weightGrams: z.number().positive().max(1_000_000)
    .refine(value => Math.abs(value * 1000 - Math.round(value * 1000)) < 0.000001,
      "Enter a weight with up to three decimal places.")
});

const conversionSchema = z.object({
  requestId: z.string().uuid(),
  sourceProductId: z.string().uuid(),
  targetPackageSize: z.number().positive().max(1_000_000).nullable(),
  packageCount: z.number().int().min(1).max(100_000),
  location: z.enum(["bank", "floor"]),
  newVariantPrice: z.number().positive().max(1_000_000).nullable()
});

const managerErrors = [
  "Product unavailable for packaging", "Invalid packaging request", "Invalid package size",
  "Invalid source packaging metadata", "Select a saved package size",
  "Select loose stock as the destination", "Original product name could not be identified",
  "Product name is too long for a package variant", "Enter a selling price for the new package variant",
  "Source and destination cannot be the same product", "Package size cannot be unpacked into whole stock units",
  "Select a package quantity that uses whole stock units", "Packaging quantity too large",
  "Insufficient available stock or destination capacity", "Insufficient unreserved stock in a single supplier lot for each package"
];

export async function savePackagingConfigurationAction(input: unknown) {
  try {
    await verifyOrigin();
    const parsed = configurationSchema.parse(input);
    const { supabase, user, profile } = await requireActiveManager();
    const storeId = requireAssignedStoreId(profile, "Manager");
    await assertRateLimit(`manager:package-config:${user.id}`, 20, 60_000);
    const { data, error } = await supabase.from("packaging_configurations")
      .insert({ store_id: storeId, name: parsed.name, weight_grams: parsed.weightGrams, created_by: user.id })
      .select("id,name,weight_grams").single();
    if (error) {
      if (error.code === "23505") return { ok: false as const, message: "That package name or weight already exists for this store." };
      return { ok: false as const, message: "Package could not be saved. Please try again." };
    }
    revalidatePath("/dashboard/manager/inventory");
    return { ok: true as const, configuration: {
      id: data.id, name: data.name, weightGrams: Number(data.weight_grams)
    } satisfies PackagingConfiguration };
  } catch (error) {
    return { ok: false as const, message: error instanceof z.ZodError
      ? error.issues[0]?.message ?? "Enter a valid package name and weight."
      : "Package could not be saved. Please try again." };
  }
}

export async function convertProductPackagingAction(input: unknown) {
  try {
    await verifyOrigin();
    const parsed = conversionSchema.parse(input);
    const { supabase, user, profile } = await requireActiveManager();
    const storeId = requireAssignedStoreId(profile, "Manager");
    await assertRateLimit(`manager:packaging:${user.id}`, 30, 60_000);
    const { data, error } = await supabase.rpc("convert_product_packaging_atomic", {
      p_request_id: parsed.requestId,
      p_source_product_id: parsed.sourceProductId,
      p_target_package_size: parsed.targetPackageSize,
      p_package_count: parsed.packageCount,
      p_location: parsed.location,
      p_new_variant_price: parsed.newVariantPrice
    });
    if (error) throw new Error(managerErrors.find(message => error.message.includes(message)) ?? "Packaging conversion could not be saved. Please try again.");
    // The database conversion has committed at this point. A cache failure must not
    // make a retry look like a failed conversion with a new request ID.
    try { await invalidateStoreDisplayCache(storeId); } catch { /* next refresh reads through the cache */ }
    revalidatePath("/dashboard/manager/inventory");
    revalidatePath("/dashboard/receptionist");
    revalidatePath("/dashboard/manager/suppliers");
    return { ok: true as const, message: "Packaging conversion saved.", result: data as {
      reference: string; sourceProductId: string; targetProductId: string;
      sourceQuantity: number; targetQuantity: number;
    } };
  } catch (error) {
    return { ok: false as const, message: error instanceof Error ? error.message : "Packaging conversion failed." };
  }
}
