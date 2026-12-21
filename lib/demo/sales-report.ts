import type { POSReceipt } from "@/lib/pos-receipt";
import type { ManagerSalesReport, ManagerSalesTransaction, SalesReportFilters } from "@/lib/manager/sales-overview";
import type { CustomerPurchaseOverview, CustomerPurchaseOverviewInput } from "@/lib/manager/customer-purchase-overview";
import { currentCalendarKpiBounds, currentJohannesburgMonth, datePartsInTimeZone, getMonthWeeks, pad } from "@/lib/manager/report-calendar";
import { netSaleCents } from "@/lib/sales-money";
import { baselineDemoReceptionist, initialDemoStaff } from "@/lib/demo/staff-data";

const PAGE_SIZE = 10;
const CUSTOMER_PAGE_SIZE = 20;
export const demoSalesFilters = (): SalesReportFilters => ({ month: currentJohannesburgMonth(), week: "all", search: "", receptionist: "all", category: "all", page: 1 });
const moneyNet = (sale: ManagerSalesTransaction) => netSaleCents({ total: sale.recordedTotal, refunded_amount: sale.refundedAmount });

function transaction(receipt: POSReceipt, staffNames: Record<string, string>): ManagerSalesTransaction {
  const parts = datePartsInTimeZone(new Date(receipt.created_at));
  const localDate = `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`;
  const name = receipt.customer?.full_name?.trim() || "Walk-in customer";
  const pieces = name.split(/\s+/);
  const items = receipt.items.map((item) => ({
    product: item.product_name_snapshot, category: item.category_snapshot || "Uncategorized",
    subcategory: item.strain_snapshot || "Unspecified",
    cultivationType: item.category_snapshot?.toLowerCase() === "flower" && ["Indoor", "Greenhouse", "Outdoor"].includes(item.cultivation_snapshot || "") ? item.cultivation_snapshot as "Indoor" | "Greenhouse" | "Outdoor" : null,
    quantity: item.quantity, unitPrice: item.unit_price, subtotal: item.line_total
  }));
  const itemSubtotal = items.reduce((sum, item) => sum + item.subtotal, 0);
  return {
    saleId: receipt.id, receiptReference: receipt.id, createdAt: receipt.created_at, localDate,
    date: new Intl.DateTimeFormat("en-ZA", { day: "2-digit", month: "short", year: "numeric", timeZone: "Africa/Johannesburg" }).format(new Date(receipt.created_at)),
    time: `${pad(parts.hour)}:${pad(parts.minute)}`, customerId: receipt.customer?.phone_display || null,
    customerFirstName: pieces[0], customerSurname: pieces.slice(1).join(" "), customerName: name,
    customerPhone: receipt.customer?.phone_display || "No cellphone on record",
    receptionistId: null, receptionistName: baselineDemoReceptionist(receipt.id) ?? staffNames[receipt.id] ?? initialDemoStaff[0].full_name!,
    paymentMethod: receipt.payment_method, itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
    recordedTotal: receipt.total, refundedAmount: receipt.refunded_amount,
    hasRelevantHistory: receipt.refunded_amount > 0 || receipt.events.some((event) => event.kind === "payment_correction" || event.kind === "refund"),
    itemSubtotal, needsReconciliation: Math.abs(itemSubtotal - receipt.total) >= 0.01, items
  };
}

export function demoTransactions(receipts: POSReceipt[], staffNames: Record<string, string> = {}): ManagerSalesTransaction[] {
  return receipts.map(receipt => transaction(receipt, staffNames)).sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.saleId.localeCompare(a.saleId));
}

export function buildDemoSalesReport(receipts: POSReceipt[], input: SalesReportFilters, includeAll = false, now = new Date(), staffNames: Record<string, string> = {}): ManagerSalesReport {
  const all = demoTransactions(receipts, staffNames);
  const bounds = currentCalendarKpiBounds(now);
  const sumBounds = (start: Date, end: Date) => all.filter((sale) => new Date(sale.createdAt) >= start && new Date(sale.createdAt) < end).reduce((sum, sale) => sum + moneyNet(sale), 0) / 100;
  const month = all.filter((sale) => sale.localDate.startsWith(`${input.month}-`));
  const weeks = getMonthWeeks(input.month);
  const selectedWeek = weeks.find((week) => week.value === input.week);
  const inWeek = selectedWeek ? month.filter((sale) => sale.localDate >= selectedWeek.startDate && sale.localDate <= selectedWeek.endDate) : month;
  const query = input.search.trim().toLocaleLowerCase("en-ZA");
  const filtered = inWeek.filter((sale) => (input.receptionist === "all" || sale.receptionistName === input.receptionist) &&
    (input.category === "all" || sale.items.some((item) => item.category === input.category)) &&
    (!query || [sale.saleId, sale.receiptReference, sale.customerName, sale.customerPhone, sale.receptionistName, ...sale.items.map((item) => item.product)].some((value) => value.toLocaleLowerCase("en-ZA").includes(query))));
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, input.page), totalPages);
  const periodLabel = selectedWeek?.label ?? new Intl.DateTimeFormat("en-ZA", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${input.month}-01T00:00:00Z`));
  return {
    filters: { ...input, week: selectedWeek?.value ?? "all", page }, periodLabel, weeks,
    receptionistOptions: [...new Set(month.map((sale) => sale.receptionistName))].sort(),
    categoryOptions: [...new Set(month.flatMap((sale) => sale.items.map((item) => item.category)))].sort(),
    summary: { uniqueCustomers: new Set(filtered.filter((sale) => moneyNet(sale) > 0).map((sale) => sale.customerId).filter(Boolean)).size,
      revenue: filtered.reduce((sum, sale) => sum + moneyNet(sale), 0) / 100, transactionCount: filtered.length },
    kpis: { revenueThisWeek: sumBounds(bounds.week.start, bounds.week.end), revenueThisMonth: sumBounds(bounds.month.start, bounds.month.end), revenueThisYear: sumBounds(bounds.year.start, bounds.year.end), currentYearLabel: bounds.currentYearLabel, currentWeekLabel: bounds.currentWeekLabel, currentMonthLabel: bounds.currentMonthLabel },
    transactions: includeAll ? filtered : filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), totalTransactions: filtered.length, totalPages,
    emptyReason: !month.length ? "no-month-sales" : selectedWeek && !inWeek.length ? "no-week-sales" : !filtered.length ? "no-search-results" : null
  };
}

export function buildDemoCustomerOverview(receipts: POSReceipt[], input: CustomerPurchaseOverviewInput, staffNames: Record<string, string> = {}): CustomerPurchaseOverview {
  const report = buildDemoSalesReport(receipts, { ...input.filters, page: 1 }, true, new Date(), staffNames);
  const customers = new Map<string, CustomerPurchaseOverview["rows"][number]>();
  for (const sale of report.transactions) {
    if (!sale.customerId || moneyNet(sale) <= 0) continue;
    const existing = customers.get(sale.customerId) ?? { customerId: sale.customerId, name: sale.customerFirstName || sale.customerName, surname: sale.customerSurname || "—", phoneNumber: sale.customerPhone, timesPurchased: 0, totalSpent: 0 };
    existing.timesPurchased += 1;
    existing.totalSpent += moneyNet(sale) / 100;
    customers.set(sale.customerId, existing);
  }
  const query = input.search.toLocaleLowerCase("en-ZA");
  const matching = [...customers.values()].filter((row) => [row.name, row.surname, row.phoneNumber, `${row.name} ${row.surname}`].some((value) => value.toLocaleLowerCase("en-ZA").includes(query)));
  matching.sort((a, b) => { const difference = input.sort.startsWith("purchases") ? a.timesPurchased - b.timesPurchased : a.totalSpent - b.totalSpent; return (input.sort.endsWith("desc") ? -difference : difference) || a.surname.localeCompare(b.surname); });
  const totalPages = Math.max(1, Math.ceil(matching.length / CUSTOMER_PAGE_SIZE));
  const page = Math.min(Math.max(1, input.page), totalPages);
  return { rows: matching.slice((page - 1) * CUSTOMER_PAGE_SIZE, page * CUSTOMER_PAGE_SIZE), totalCustomers: customers.size, matchingCustomers: matching.length, page, totalPages };
}

export function demoRevenueToday(receipts: POSReceipt[], now = new Date()): number {
  const parts = datePartsInTimeZone(now);
  const today = `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`;
  return demoTransactions(receipts).filter((sale) => sale.localDate === today).reduce((sum, sale) => sum + moneyNet(sale), 0) / 100;
}
