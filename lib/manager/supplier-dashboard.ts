import "server-only";

import { cache } from "react";
import { z } from "zod";
import { requireActiveManager } from "@/lib/manager/auth";
import { requireAssignedStoreId } from "@/lib/store-scope";

export const directoryFiltersSchema = z.object({
  search: z.string().trim().max(120).default(""),
  supplyType: z.enum(["", "Consignment", "Direct Purchase", "Both", "Not recorded"]).default(""),
  sort: z.enum(["asc", "desc"]).default("asc"),
  page: z.number().int().min(1).max(100000).default(1),
  pageSize: z.number().int().min(1).max(100).default(25)
});
export const supplierTabSchema = z.enum(["sold", "received", "remaining", "payments"]);
export const supplierTabFiltersSchema = z.object({
  search: z.string().trim().max(120).default(""),
  startDate: z.iso.date().optional(),
  endDate: z.iso.date().optional(),
  category: z.string().max(80).default(""),
  packaging: z.string().max(30).default(""),
  supplyType: z.enum(["", "purchase", "consignment"]).default(""),
  paymentStatus: z.enum(["", "Paid", "Partially Paid", "Unpaid", "Not Applicable"]).default(""),
  page: z.number().int().min(1).max(100000).default(1),
  pageSize: z.number().int().min(1).max(100).default(25)
});
export const customerShareFiltersSchema = z.object({
  search: z.string().trim().max(120).default(""),
  category: z.string().trim().max(80).default(""),
  startDate: z.iso.date().optional(),
  endDate: z.iso.date().optional(),
  page: z.number().int().min(1).max(100000).default(1)
}).refine(value => !value.startDate || !value.endDate || value.startDate <= value.endDate, {
  message: "Start date must be on or before end date."
});
const idSchema = z.string().uuid();
export type DirectoryFilters = z.infer<typeof directoryFiltersSchema>;
export type SupplierTab = z.infer<typeof supplierTabSchema>;
export type TabFilters = z.infer<typeof supplierTabFiltersSchema>;
export type CustomerShareFilters = z.infer<typeof customerShareFiltersSchema>;
export type CustomerShareRow = {
  customer_id: string; product_id: string; customer_name: string; category: string; product_name: string;
};
export type CustomerShareResult = {
  rows: CustomerShareRow[]; total: number; categories: string[];
  unattributed_count: number; excluded_partial_count: number;
};
export type SupplierDirectoryRow = {
  id: string; name: string; phone: string | null; email: string | null; status: string;
  supply_type: "Consignment" | "Direct Purchase" | "Both" | "Not recorded"; products_supplied: number;
};
export type PageResult<T> = { rows: T[]; total: number };
export type QuantityGroup = { grams: number; packages: number; units: number };
export type SupplierOverview = {
  supplier: { id: string; name: string; phone: string | null; email: string | null; contact_person: string | null; status: string };
  received: QuantityGroup; sold: QuantityGroup; remaining: QuantityGroup;
  liabilities: number; paid: number; outstanding: number; credit: number;
};
export type SupplierSoldRow = {
  id: string; sale_id: string; sold_at: string; product_name: string; image_url: string | null;
  category: string; package_size_grams: number | null; unit: string; quantity: number;
  supply_type: string; supplier_unit_cost: number; selling_price: number; supplier_amount: number;
  net_liability: number; allocated_payment: number; payment_status: string;
  customer_name: string | null; customer_phone: string | null; receptionist: string; refunded_amount: number;
};
export type SupplierReceivedRow = {
  id: string; product_name: string; image_url: string | null; category: string;
  package_size_grams: number | null; unit: string; quantity: number; supply_type: string;
  unit_cost: number; line_total: number; received_at: string; received_by: string; delivery_reference: string;
};
export type SupplierRemainingRow = {
  id: string; product_name: string; image_url: string | null; category: string;
  package_size_grams: number | null; unit: string; original_quantity: number; sold_quantity: number;
  other_adjustments: number; bank_quantity: number; floor_quantity: number; reserved_quantity: number;
  remaining_quantity: number; unit_cost: number; remaining_value: number; supply_type: string;
};
export type SupplierPaymentRow = {
  id: string; payment_date: string; created_at: string; amount: number; payment_method: string;
  payment_reference: string | null; notes: string | null; remaining_balance: number | null;
  entry_kind: "payment" | "reversal"; reverses_payment_id: string | null; recorded_by: string;
  sales?: SupplierPaymentSale[]; payment_status?: string;
};
export type SupplierPaymentSale = {
  allocation_id: string; sale_id: string; sold_at: string; product_name: string;
  image_url: string | null; category: string; package_size_grams: number | null;
  quantity: number; unit: string; supplier_unit_cost: number; selling_price: number;
  net_liability: number; allocated_payment: number; payment_amount: number; payment_status: string;
};
export type SupplierPaymentDetail = {
  id: string; payment_date: string; created_at: string; amount: number; method: string;
  reference: string | null; notes: string | null; remaining_balance: number | null;
  entry_kind: "payment" | "reversal"; reverses_payment_id: string | null;
  recorded_by: string; sales: SupplierPaymentSale[];
};
export type SupplierTabRow = SupplierSoldRow | SupplierReceivedRow | SupplierRemainingRow | SupplierPaymentRow;
export type SupplierFilterOptions = { categories: string[]; packaging: number[] };
export type StatementTotals = {
  openingBalance: number; closingBalance: number; consignmentSold: number;
  stockReceived: number; payments: number; adjustments: number;
  adjustmentRows: { date: string; saleId: string; amount: number; reason: string }[];
};

const managerClient = cache(async function managerClient() {
  const { supabase, profile } = await requireActiveManager();
  requireAssignedStoreId(profile, "Manager");
  return supabase;
});
function result<T>(data: unknown, error: { message: string } | null, label: string): T {
  if (error || !data) throw new Error(`${label} could not be loaded.`);
  return data as T;
}
export async function getSupplierDirectory(input: unknown = {}): Promise<PageResult<SupplierDirectoryRow>> {
  const filters = directoryFiltersSchema.parse(input);
  const supabase = await managerClient();
  const { data, error } = await supabase.rpc("manager_supplier_directory", {
    p_search: filters.search, p_supply_type: filters.supplyType, p_sort: filters.sort,
    p_page: filters.page, p_page_size: filters.pageSize
  });
  return result(data, error, "Supplier directory");
}
export async function getSupplierOverview(supplierId: string): Promise<SupplierOverview> {
  const supabase = await managerClient();
  const { data, error } = await supabase.rpc("manager_supplier_overview", { p_supplier_id: idSchema.parse(supplierId) });
  return result(data, error, "Supplier overview");
}
export async function getSupplierSupplyType(supplierId: string): Promise<string> {
  const supabase = await managerClient();
  const { data, error } = await supabase.rpc("manager_supplier_supply_type", { p_supplier_id: idSchema.parse(supplierId) });
  return result(data, error, "Supplier type");
}
export async function getSupplierFilterOptions(supplierId: string): Promise<SupplierFilterOptions> {
  const supabase = await managerClient();
  const { data, error } = await supabase.rpc("manager_supplier_filter_options", { p_supplier_id: idSchema.parse(supplierId) });
  return result(data, error, "Supplier filters");
}
export async function getSupplierCustomerShare(supplierId: string, input: unknown = {}): Promise<CustomerShareResult> {
  const filters = customerShareFiltersSchema.parse(input);
  const supabase = await managerClient();
  const { data, error } = await supabase.rpc("manager_supplier_customer_share", {
    p_supplier_id: idSchema.parse(supplierId), p_search: filters.search, p_category: filters.category,
    p_start: filters.startDate ?? null, p_end: filters.endDate ?? null, p_page: filters.page
  });
  return result(data, error, "Customer Share");
}
export async function getSupplierTab(supplierId: string, tab: SupplierTab, input: unknown = {}): Promise<PageResult<SupplierTabRow>> {
  const filters = supplierTabFiltersSchema.parse(input);
  const supabase = await managerClient();
  const { data, error } = await supabase.rpc("manager_supplier_tab", {
    p_supplier_id: idSchema.parse(supplierId), p_tab: supplierTabSchema.parse(tab), p_filters: filters
  });
  const page = result<PageResult<SupplierTabRow>>(data, error, "Supplier records");
  if (tab !== "payments" || !page.rows.length) return page;
  const details = await getSupplierPaymentLinks(supplierId, page.rows.map(row => row.id));
  const byId = new Map(details.map(detail => [detail.id, detail]));
  return { ...page, rows: page.rows.map(item => {
    const row = item as SupplierPaymentRow;
    const sales = byId.get(row.id)?.sales ?? [];
    const payment_status = row.entry_kind === "reversal" ? "Reversed"
      : !sales.length ? "Recorded"
        : sales.every(sale => sale.payment_status === "Paid") ? "Paid"
          : sales.some(sale => sale.allocated_payment > 0) ? "Partially Paid" : "Unpaid";
    return { ...row, sales, payment_status };
  }) };
}
export async function getSupplierPaymentLinks(supplierId: string, paymentIds: string[] = [], allocationId?: string): Promise<SupplierPaymentDetail[]> {
  const supabase = await managerClient();
  const ids = z.array(idSchema).max(100).parse(paymentIds);
  const { data, error } = await supabase.rpc("manager_supplier_payment_links", {
    p_supplier_id: idSchema.parse(supplierId), p_payment_ids: ids.length ? ids : null,
    p_allocation_id: allocationId ? idSchema.parse(allocationId) : null
  });
  return result(data, error, "Supplier payment details");
}
export async function getSupplierOpenSales(supplierId: string): Promise<SupplierSoldRow[]> {
  const statuses = ["Unpaid", "Partially Paid"] as const;
  const initial = await Promise.all(statuses.map(paymentStatus => getSupplierTab(supplierId, "sold", {
    paymentStatus, page: 1, pageSize: 100
  })));
  const rows = initial.flatMap(page => page.rows as SupplierSoldRow[]);
  const pages = initial.flatMap((page, index) => Array.from({ length: Math.max(0,Math.ceil(page.total/100)-1) },
    (_, offset) => ({ paymentStatus: statuses[index], page: offset+2 })));
  for (let index=0; index<pages.length; index+=5) {
    const batch = await Promise.all(pages.slice(index,index+5).map(item => getSupplierTab(supplierId,"sold", {
      paymentStatus: item.paymentStatus, page: item.page, pageSize: 100
    })));
    batch.forEach(page => rows.push(...page.rows as SupplierSoldRow[]));
  }
  return rows.filter(row => row.supply_type === "consignment" && row.net_liability > row.allocated_payment)
    .sort((a,b) => a.sold_at.localeCompare(b.sold_at) || a.id.localeCompare(b.id));
}
export async function getSupplierStatementTotals(supplierId: string, startDate: string, endDate: string): Promise<StatementTotals> {
  const supabase = await managerClient();
  const { data, error } = await supabase.rpc("manager_supplier_statement_totals", {
    p_supplier_id: idSchema.parse(supplierId),
    p_start: z.iso.date().parse(startDate), p_end: z.iso.date().parse(endDate)
  });
  return result(data, error, "Supplier statement");
}
