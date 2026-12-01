import "server-only";

import { requireActiveManager } from "@/lib/manager/auth";
import { requireAssignedStoreId } from "@/lib/store-scope";

export type LatestStockCount = {
  product_id: string;
  completed_at: string;
  location: "bank" | "floor";
  actor_name_snapshot: string;
};

export async function listLatestManagerStockCounts(productIds: string[]): Promise<Record<string, LatestStockCount>> {
  if (productIds.length === 0) return {};
  const { supabase, profile } = await requireActiveManager();
  const storeId = requireAssignedStoreId(profile, "Manager");
  const latest: Record<string, LatestStockCount> = {};
  // Query each group of products together and stop scanning once all have a count.
  // History can exceed PostgREST's per-request row limit, so page until exhausted.
  for (let start = 0; start < productIds.length; start += 150) {
    const ids = productIds.slice(start, start + 150);
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await supabase.from("stock_take_entries")
        .select("product_id,completed_at,location,session:stock_take_sessions!inner(actor_name_snapshot)")
        .eq("store_id", storeId).in("product_id", ids)
        .order("completed_at", { ascending: false }).order("id", { ascending: false })
        .range(offset, offset + 999);
      if (error) throw new Error("Latest stock counts could not be loaded.");
      for (const row of data ?? []) {
        if (!row.product_id || latest[row.product_id]) continue;
        const session = Array.isArray(row.session) ? row.session[0] : row.session;
        if (!session) continue;
        latest[row.product_id] = { product_id: row.product_id, completed_at: row.completed_at,
          location: row.location as "bank" | "floor", actor_name_snapshot: session.actor_name_snapshot };
      }
      if ((data?.length ?? 0) < 1000 || ids.every(id => latest[id])) break;
    }
  }
  return latest;
}
