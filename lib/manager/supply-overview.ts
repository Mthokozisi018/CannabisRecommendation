import "server-only";
import { z } from "zod";
import { requireActiveManager } from "@/lib/manager/auth";
import { requireAssignedStoreId } from "@/lib/store-scope";
import { buildSupplyReport, parseSupplyFilters, type SupplyDelivery, type SupplyLine, type SupplyTransaction } from "@/lib/manager/supply-report-model";

export const overviewFiltersSchema = z.object({
  period: z.enum(["week", "month", "year", "all"]).default("all"),
  supplier: z.union([z.literal("all"), z.string().uuid()]).default("all"),
  recordedBy: z.union([z.literal("all"), z.string().uuid()]).default("all"),
  category: z.enum(["all", "Flower", "Pre-Rolls", "Edibles", "Accessories", "Concentrates", "Vape"]).default("all"),
  page: z.number().int().min(1).max(10000).default(1),
}).strict();
export type OverviewFilters = z.infer<typeof overviewFiltersSchema>;
export type SupplyOverviewResult = {
  filters: OverviewFilters; transactions: SupplyTransaction[]; total: number;
  totalPages: number; suppliers: { id: string; name: string }[];
  recorders: { id: string; name: string }[];
};
type RpcDelivery = SupplyDelivery & { items: SupplyLine[] };
type RpcResult = { rows: RpcDelivery[]; total: number; page: number;
  suppliers: { id: string; name: string }[]; recorders: { id: string; name: string }[] };

export async function getSupplyOverview(input: unknown = {}): Promise<SupplyOverviewResult> {
  const filters = overviewFiltersSchema.parse(input);
  const { supabase, profile } = await requireActiveManager();
  requireAssignedStoreId(profile, "Manager");
  const { data, error } = await supabase.rpc("manager_supply_overview_page", {
    p_period: filters.period, p_supplier: filters.supplier === "all" ? null : filters.supplier,
    p_recorder: filters.recordedBy === "all" ? null : filters.recordedBy,
    p_category: filters.category === "all" ? null : filters.category, p_page: filters.page,
  });
  if (error || !data) throw new Error("Supply overview could not be loaded.");
  const result = data as RpcResult;
  const recorderNames = new Map(result.recorders.map(person => [person.id, person.name]));
  const report = buildSupplyReport({ deliveries: result.rows, items: result.rows.flatMap(row => row.items),
    suppliers: result.suppliers.map(supplier => ({ ...supplier, status: "active" })), staff: [] },
    parseSupplyFilters({ month: "all" }));
  return {
    filters: { ...filters, page: result.page }, total: result.total,
    totalPages: Math.max(1, Math.ceil(result.total / 10)),
    transactions: report.transactions.map(transaction => ({ ...transaction,
      recordedBy: transaction.recordedById ? recorderNames.get(transaction.recordedById) ?? transaction.recordedBy : transaction.recordedBy })),
    suppliers: result.suppliers, recorders: result.recorders,
  };
}
