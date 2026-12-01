import "server-only";

import { requireActiveManager } from "@/lib/manager/auth";
import { requireAssignedStoreId } from "@/lib/store-scope";

export type SupplierStockMetric = { supplierId: string; productId: string; acquisitionType: string; unit: "grams" | "units"; received: number; sold: number; remaining: number; accrued: number };
export type SupplierConsignmentSummary = { received: number; sold: number; remaining: number; accrued: number; paid: number; owed: number; credit: number };

export async function getManagerConsignmentOverview() {
  const { supabase, profile } = await requireActiveManager();
  const storeId = requireAssignedStoreId(profile, "Manager");
  const bySupplier: Record<string, SupplierConsignmentSummary> = {};
  const metrics: SupplierStockMetric[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data: rows, error } = await supabase.rpc("manager_supplier_stock_snapshot", { p_offset: offset });
    if (error) throw new Error("Consignment figures could not be loaded.");
    for (const row of rows ?? []) {
      const metric: SupplierStockMetric = { supplierId: row.supplier_id, productId: row.product_id, acquisitionType: row.acquisition_type, unit: row.stock_unit,
        received: Number(row.received_quantity), sold: Number(row.sold_quantity),
        remaining: Number(row.remaining_quantity), accrued: Number(row.accrued_amount) };
      metrics.push(metric);
      if (metric.acquisitionType !== "consignment") continue;
      const summary = bySupplier[metric.supplierId] ?? { received: 0, sold: 0, remaining: 0, accrued: 0, paid: 0, owed: 0, credit: 0 };
      summary.received += metric.received; summary.sold += metric.sold; summary.remaining += metric.remaining;
      summary.accrued += metric.accrued;
      bySupplier[metric.supplierId] = summary;
    }
    if ((rows?.length ?? 0) < 1000) break;
  }
  for (let offset = 0; ; offset += 1000) {
    const { data: payments, error } = await supabase.from("supplier_consignment_payments")
      .select("supplier_id,amount").eq("store_id", storeId).order("id").range(offset, offset + 999);
    if (error) throw new Error("Consignment figures could not be loaded.");
    for (const payment of payments ?? []) {
      const summary = bySupplier[payment.supplier_id] ?? { received: 0, sold: 0, remaining: 0, accrued: 0, paid: 0, owed: 0, credit: 0 };
      summary.paid += Number(payment.amount); bySupplier[payment.supplier_id] = summary;
    }
    if ((payments?.length ?? 0) < 1000) break;
  }
  for (const summary of Object.values(bySupplier)) {
    summary.owed = Math.max(0, summary.accrued - summary.paid);
    summary.credit = Math.max(0, summary.paid - summary.accrued);
  }
  const total = Object.values(bySupplier).reduce<SupplierConsignmentSummary>((sum, value) => ({
    received: sum.received + value.received, sold: sum.sold + value.sold, remaining: sum.remaining + value.remaining,
    accrued: sum.accrued + value.accrued, paid: sum.paid + value.paid,
    owed: sum.owed + value.owed, credit: sum.credit + value.credit
  }), { received: 0, sold: 0, remaining: 0, accrued: 0, paid: 0, owed: 0, credit: 0 });
  return { metrics, bySupplier, total };
}

export type SupplierCustomerPurchase = { id: string; customerName: string; productName: string; packageSizeGrams: number | null;
  quantity: number; date: string; reference: string };

export async function getSupplierCustomerPurchases(supplierId: string, offset = 0): Promise<SupplierCustomerPurchase[]> {
  const { supabase, profile } = await requireActiveManager();
  requireAssignedStoreId(profile, "Manager");
  const { data, error } = await supabase.rpc("manager_supplier_customer_purchases", {
    p_supplier_id: supplierId, p_offset: offset
  });
  if (error) throw new Error("Supplier purchase history unavailable.");
  return (data ?? []).map((row: { id: string; customer_name: string; product_name: string; package_size_grams: number | null; quantity: number; purchased_at: string; transaction_reference: string }) => ({ id: row.id, customerName: row.customer_name,
    productName: row.product_name, packageSizeGrams: row.package_size_grams == null ? null : Number(row.package_size_grams),
    quantity: Number(row.quantity), date: row.purchased_at, reference: row.transaction_reference }));
}
