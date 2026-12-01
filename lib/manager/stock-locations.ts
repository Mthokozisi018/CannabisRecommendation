import "server-only";

import { requireActiveManager } from "@/lib/manager/auth";
import { requireAssignedStoreId } from "@/lib/store-scope";

export type StockLocation = { bank: number; floor: number; reserved: number; total: number };
export type StockLocationEvent = {
  id: string; product_id: string; kind: string; location: string; quantity_changed: number;
  previous_quantity: number; new_quantity: number; reason: string | null; created_at: string;
  packaging_conversion_id?: string | null;
  packaging?: { reference: string; source_name_snapshot: string; target_name_snapshot: string;
    source_quantity: number; target_quantity: number; package_count: number;
    actor_name_snapshot: string; created_at: string } | null;
};

export async function listManagerStockLocations(): Promise<Record<string, StockLocation> | null> {
  const { supabase, profile } = await requireActiveManager();
  const storeId = requireAssignedStoreId(profile, "Manager");
  const result: Record<string, StockLocation> = {};
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase.from("stock_lots")
      .select("product_id,bank_quantity,floor_quantity,reserved_quantity")
      .eq("store_id", storeId).order("id").range(offset, offset + 999);
    if (error) {
      if (error.message.toLowerCase().includes("stock_lots") &&
          (error.code === "42P01" || error.code === "PGRST205" || error.message.toLowerCase().includes("schema cache"))) return null;
      throw new Error("Stock locations could not be loaded.");
    }
    for (const row of data ?? []) {
      const current = result[row.product_id] ?? { bank: 0, floor: 0, reserved: 0, total: 0 };
      current.bank += Number(row.bank_quantity);
      current.floor += Number(row.floor_quantity);
      current.reserved += Number(row.reserved_quantity);
      current.total = current.bank + current.floor + current.reserved;
      result[row.product_id] = current;
    }
    if ((data?.length ?? 0) < 1000) break;
  }
  return result;
}

export async function listManagerStockEvents(productId: string): Promise<StockLocationEvent[]> {
  const { supabase, profile } = await requireActiveManager();
  const storeId = requireAssignedStoreId(profile, "Manager");
  const { data, error } = await supabase.from("stock_location_events")
    .select("id,product_id,kind,location,quantity_changed,previous_quantity,new_quantity,reason,created_at,packaging_conversion_id")
    .eq("store_id", storeId).eq("product_id", productId)
    .order("created_at", { ascending: false }).limit(100);
  if (error) {
    if (!error.message.includes("packaging_conversion_id")) throw new Error("Stock movement history could not be loaded.");
    const fallback = await supabase.from("stock_location_events")
      .select("id,product_id,kind,location,quantity_changed,previous_quantity,new_quantity,reason,created_at")
      .eq("store_id", storeId).eq("product_id", productId)
      .order("created_at", { ascending: false }).limit(100);
    if (fallback.error) throw new Error("Stock movement history could not be loaded.");
    return (fallback.data ?? []) as StockLocationEvent[];
  }
  const events = (data ?? []) as StockLocationEvent[];
  const ids = [...new Set(events.map(event => event.packaging_conversion_id).filter((id): id is string => Boolean(id)))];
  if (!ids.length) return events;
  const conversions = await supabase.from("stock_packaging_conversions")
    .select("id,reference,source_name_snapshot,target_name_snapshot,source_quantity,target_quantity,package_count,actor_name_snapshot,created_at")
    .eq("store_id", storeId).in("id", ids);
  if (conversions.error) throw new Error("Packaging history could not be loaded.");
  const byId = new Map((conversions.data ?? []).map(item => [item.id, item]));
  return events.map(event => ({ ...event, packaging: event.packaging_conversion_id ? byId.get(event.packaging_conversion_id) ?? null : null }));
}
