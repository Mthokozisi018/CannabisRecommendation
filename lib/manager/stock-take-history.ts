import "server-only";

import { z } from "zod";
import { requireActiveManager } from "@/lib/manager/auth";
import { requireAssignedStoreId } from "@/lib/store-scope";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const stockTakeHistoryFiltersSchema = z.object({
  search: z.string().trim().max(100).default(""),
  startDate: z.union([date, z.literal("")]).default(""),
  endDate: z.union([date, z.literal("")]).default(""),
  category: z.string().max(100).default(""),
  subcategory: z.string().max(100).default(""),
  cultivationType: z.string().max(100).default(""),
  productName: z.string().max(200).default(""),
  packaging: z.string().max(30).default(""),
  location: z.enum(["", "bank", "floor"]).default(""),
  actorId: z.union([z.string().uuid(), z.literal("")]).default(""),
  status: z.enum(["", "loss", "gain", "accurate"]).default(""),
  reason: z.string().max(500).default(""),
  sort: z.enum(["newest", "oldest"]).default("newest"),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().refine(value => [25, 50, 100].includes(value)).default(25)
});
export type StockTakeHistoryFilters = z.infer<typeof stockTakeHistoryFiltersSchema>;
export type StockTakeHistoryRow = {
  id: string; session_id: string; product_id: string | null; product_name_snapshot: string;
  product_image_snapshot: string | null; category_snapshot: string; package_size_grams_snapshot: number | null;
  subcategory_snapshot?: string | null; cultivation_type_snapshot?: string | null;
  unit_snapshot: "grams" | "units"; location: "bank" | "floor"; previous_quantity: number;
  counted_quantity: number; difference: number; discrepancy_reason: string | null; notes: string | null;
  loss_value: number | null; completed_at: string; reference: string; actor_id: string | null;
  actor_name_snapshot: string; session_reason: string | null; session_notes: string | null;
};
export type StockTakeHistorySummary = {
  total_stock_takes: number; products_counted: number; stock_losses: number; stock_gains: number;
  accurate_counts: number; inventory_loss_value: number; unknown_cost_losses: number;
  last_stock_take: string | null;
};
export type StockTakeHistoryResult = {
  rows: StockTakeHistoryRow[]; summary: StockTakeHistorySummary; page: number; pageSize: number;
};
export type StockTakeHistoryOptions = {
  categories: string[]; packaging: number[]; actors: { id: string | null; name: string }[]; reasons: string[];
  products?: { name: string; category: string; subcategory: string | null; cultivationType: string | null; count: number }[];
};

export async function searchManagerStockTakeHistory(input: unknown): Promise<StockTakeHistoryResult> {
  const filters = stockTakeHistoryFiltersSchema.parse(input);
  if (filters.startDate && filters.endDate && filters.startDate > filters.endDate) {
    throw new Error("Start date must be on or before end date.");
  }
  const { supabase, profile } = await requireActiveManager();
  requireAssignedStoreId(profile, "Manager");
  const { data, error } = await supabase.rpc("search_manager_stock_take_history", { p_filters: filters });
  if (error || !data) throw new Error("Stock-taking history could not be loaded.");
  return data as StockTakeHistoryResult;
}

export async function getManagerStockTakeFilterOptions(): Promise<StockTakeHistoryOptions> {
  const { supabase, profile } = await requireActiveManager();
  requireAssignedStoreId(profile, "Manager");
  const { data, error } = await supabase.rpc("manager_stock_take_filter_options");
  if (error || !data) throw new Error("Stock-taking filters could not be loaded.");
  return data as StockTakeHistoryOptions;
}

export async function getManagerStockTakeSession(sessionId: string) {
  const id = z.string().uuid().parse(sessionId);
  const { supabase, profile } = await requireActiveManager();
  const storeId = requireAssignedStoreId(profile, "Manager");
  const [{ data: session, error: sessionError }, { data: entries, error: entriesError }] = await Promise.all([
    supabase.from("stock_take_sessions").select("id,reference,reason,notes,actor_name_snapshot,completed_at")
      .eq("store_id", storeId).eq("id", id).maybeSingle(),
    supabase.from("stock_take_entries").select("id,product_name_snapshot,category_snapshot,package_size_grams_snapshot,unit_snapshot,location,previous_quantity,counted_quantity,difference,discrepancy_reason,notes,loss_value")
      .eq("store_id", storeId).eq("session_id", id).order("completed_at")
  ]);
  if (sessionError || entriesError) throw new Error("Stock-taking session could not be loaded.");
  if (!session) throw new Error("Stock-taking session was not found.");
  return { session, entries: entries ?? [] };
}
