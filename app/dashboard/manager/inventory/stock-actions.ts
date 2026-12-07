"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireActiveManager } from "@/lib/manager/auth";
import { verifyOrigin, assertRateLimit } from "@/lib/security";
import { listManagerStockEvents } from "@/lib/manager/stock-locations";
import { invalidateStoreDisplayCache } from "@/lib/cache/redis";
import { requireAssignedStoreId } from "@/lib/store-scope";

const base = z.object({ productId: z.string().uuid(), location: z.enum(["bank", "floor"]), reason: z.string().trim().min(5).max(500) });
const countSchema = base.omit({ reason: true }).extend({
  count: z.number().int().min(0).max(1000000), expected: z.number().int().min(0),
  requestId: z.string().uuid(), reason: z.string().trim().max(500), noReasonProvided: z.boolean()
}).refine(input => input.noReasonProvided ? input.reason.length === 0 : input.reason.length >= 5,
  "Enter a reason or select No reason provided.");
const transferSchema = base.extend({ quantity: z.number().int().positive().max(1000000), requestId: z.string().uuid() });

async function refresh(storeId: string) {
  await invalidateStoreDisplayCache(storeId);
  revalidatePath("/dashboard/manager/inventory");
  revalidatePath("/dashboard/receptionist/products");
  revalidatePath("/dashboard/manager/suppliers");
}

export async function transferManagerStockAction(input: unknown) {
  try {
    await verifyOrigin();
    const { supabase, user, profile } = await requireActiveManager();
    await assertRateLimit(`manager:stock-transfer:${user.id}`, 60, 60_000);
    const parsed = transferSchema.parse(input);
    const { data, error } = await supabase.rpc("transfer_stock_location_atomic", {
      p_product_id: parsed.productId, p_from: parsed.location, p_quantity: parsed.quantity,
      p_reason: parsed.reason, p_request_id: parsed.requestId
    });
    if (error) throw error;
    await refresh(requireAssignedStoreId(profile, "Manager"));
    return { ok: true as const, message: "Stock transferred.", movementId: data };
  } catch (error) { return { ok: false as const, message: error instanceof Error ? error.message : "Transfer failed." }; }
}

export async function countManagerStockAction(input: unknown) {
  try {
    await verifyOrigin();
    const { supabase, user, profile } = await requireActiveManager();
    await assertRateLimit(`manager:stock-count:${user.id}`, 60, 60_000);
    const parsed = countSchema.parse(input);
    const explanation = parsed.noReasonProvided ? "No reason provided" : parsed.reason;
    const { data, error } = await supabase.rpc("count_stock_location_with_history_atomic", {
      p_product_id: parsed.productId, p_location: parsed.location, p_count: parsed.count,
      p_expected: parsed.expected, p_reason: explanation,
      p_discrepancy_reason: explanation, p_notes: "",
      p_request_id: parsed.requestId
    });
    if (error) throw error;
    await refresh(requireAssignedStoreId(profile, "Manager"));
    return { ok: true as const, message: "Physical count saved.", result: Array.isArray(data) ? data[0] : data };
  } catch (error) { return { ok: false as const, message: error instanceof Error ? error.message : "Stock count failed." }; }
}

export async function loadManagerStockEventsAction(productId: string) {
  try {
    await verifyOrigin();
    const id = z.string().uuid().parse(productId);
    return { ok: true as const, events: await listManagerStockEvents(id) };
  } catch { return { ok: false as const, message: "Stock movement history unavailable." }; }
}
