import type { ReceptionistProduct } from "@/lib/receptionist/products";
import type { POSReceipt } from "@/lib/pos-receipt";
import type { SupplierSummary } from "@/lib/manager/suppliers";
import type { CustomerShareFilters, CustomerShareResult, DirectoryFilters, PageResult, QuantityGroup, SupplierDirectoryRow, SupplierFilterOptions, SupplierOverview, SupplierPaymentDetail, SupplierPaymentRow, SupplierReceivedRow, SupplierRemainingRow, SupplierSoldRow, SupplierTab, SupplierTabRow, TabFilters } from "@/lib/manager/supplier-dashboard";
import type { OverviewFilters, SupplyOverviewResult } from "@/lib/manager/supply-overview";
import type { SupplyLine, SupplyTransaction } from "@/lib/manager/supply-report-model";
import { currentCalendarKpiBounds, datePartsInTimeZone, pad } from "@/lib/manager/report-calendar";
import { baselineDemoReceptionist, initialDemoStaff } from "@/lib/demo/staff-data";

export type DemoSupplier = { profile: SupplierSummary; supplyType: "Consignment" | "Direct Purchase" };
export type DemoSupplierPayment = SupplierPaymentRow & { allocationIds: string[] };
export type DemoSupplierSoldRow = SupplierSoldRow & { supplier_id: string };
export type DemoSupplierLedger = { anchorDate: string; suppliers: DemoSupplier[]; allocations: Record<string, number>; payments: DemoSupplierPayment[]; initialQuantities: Record<string, number>; deliveries: Array<{ supplierId: string; row: SupplierReceivedRow }>; supplierAssignments: Record<string, string>; supplierUnitCosts: Record<string, number>; supplyArrangements: Record<string, "purchase" | "consignment">; receiptStaffNames: Record<string, string> };
const fictional = [
  ["Emerald Gardens", "Consignment", "Nandi Maseko", "081 555 0201", "emerald@example.test"],
  ["Evergreen Supply", "Direct Purchase", "David Nkosi", "081 555 0202", "evergreen@example.test"],
  ["Botanical Brothers", "Consignment", "Ayanda Mbele", "081 555 0203", "botanical@example.test"],
  ["Mountain Harvest", "Consignment", "Karabo Mokoena", "081 555 0204", "mountain@example.test"],
  ["Premium Packaging", "Direct Purchase", "Leah Jacobs", "081 555 0205", "packaging@example.test"]
] as const;
const buyerNames = ["Zanele Mokoena", "Sipho Dlamini", "Aisha Patel", "Thandi Ndlovu", "Daniel Jacobs", "Nomsa Khumalo"];
const round = (value: number) => Math.round(value * 100) / 100;
const localDay = (date: string) => { const p = datePartsInTimeZone(new Date(date)); return `${p.year}-${pad(p.month)}-${pad(p.day)}`; };
const pageResult = <T,>(rows: T[], page: number, pageSize: number): PageResult<T> => ({ rows: rows.slice((page - 1) * pageSize, page * pageSize), total: rows.length });
const supplierForProduct = (product: ReceptionistProduct) => {
  if (product.categoryName === "Accessories") return 4;
  if (product.categoryName === "Edibles") return 1;
  if (product.categoryName === "Pre-Rolls") return 2;
  if (product.categoryName === "Vape Cartridges") return product.id.match(/\d+$/) && Number(product.id.match(/\d+$/)?.[0]) % 2 ? 0 : 3;
  return Number(product.id.match(/\d+$/)?.[0] ?? 0) % 3 === 0 ? 0 : Number(product.id.match(/\d+$/)?.[0] ?? 0) % 3 === 1 ? 2 : 3;
};
const productForItem = (products: ReceptionistProduct[], item: POSReceipt["items"][number]) => products.find((product) => product.name === item.product_name_snapshot && product.categoryName === item.category_snapshot);
const unit = (product: ReceptionistProduct): "grams" | "units" => product.categoryName === "Flower" && !product.packageSizeGrams ? "grams" : "units";

export function initialDemoSupplierLedger(products: ReceptionistProduct[], receipts: POSReceipt[]): DemoSupplierLedger {
  const now = new Date().toISOString();
  const anchorDate = localDay(now);
  const suppliers: DemoSupplier[] = fictional.map(([name, supplyType, contactPerson, phone, email], index) => {
    const own = products.filter((product) => supplierForProduct(product) === index);
    return { supplyType, profile: {
      id: `demo-supplier-${index + 1}`, name, contactPerson, phone, email,
      address: "Fictional demo address", description: null, logoUrl: null, logoPath: null,
      streetAddress: `${100 + index} Market Lane`, suburb: "Central", city: "Johannesburg", postalCode: `200${index}`,
      paymentTerms: supplyType === "Consignment" ? "30 days" : "On delivery", minimumOrderAmount: null, deliveryTimeDays: "3", notes: "Fictional demonstration supplier.",
      status: "active", createdAt: now, updatedAt: now, categories: [...new Set(own.map((product) => product.categoryName))].map((category, mappingIndex) => ({ id: `demo-category-${index}-${mappingIndex}`, category, subcategory: own.find((product) => product.categoryName === category)?.subcategory || "" })),
      deliveryCount: 4, totalSpent: 0, totalStockSupplied: 0, lastDeliveryAt: now,
      products: own.map((product) => ({ id: product.id, name: product.name, category: product.categoryName, subcategory: product.subcategory, strainType: product.strainType, cultivationType: product.cultivationType, currentStock: product.quantityAvailable, imageUrl: product.imageUrl }))
    } };
  });
  const initialQuantities = Object.fromEntries(products.map(product => [product.id, product.quantityAvailable]));
  const sold = allSoldRows({ anchorDate, suppliers, allocations: {}, payments: [], initialQuantities, deliveries: [], supplierAssignments: {}, supplierUnitCosts: {}, supplyArrangements: {}, receiptStaffNames: {} }, products, receipts);
  const allocations: Record<string, number> = {};
  const payments: DemoSupplierPayment[] = [];
  sold.forEach((row, index) => {
    if (row.supply_type !== "consignment" || row.net_liability <= 0) return;
    const mod = index % 20;
    const paid = mod < 16 ? row.net_liability : mod < 19 ? 0 : round(row.net_liability / 2);
    if (!paid) return;
    allocations[row.id] = paid;
    payments.push({ id: `demo-payment-${index}`, payment_date: localDay(row.sold_at), created_at: row.sold_at, amount: paid, payment_method: index % 2 ? "EFT" : "Cash", payment_reference: `DEMO-PAY-${index + 1}`, notes: "Fictional supplier payment", remaining_balance: round(row.net_liability - paid), entry_kind: "payment", reverses_payment_id: null, recorded_by: "Demo Manager", payment_status: "Paid", allocationIds: [row.id] });
  });
  return { anchorDate, suppliers, allocations, payments, initialQuantities, deliveries: [], supplierAssignments: {}, supplierUnitCosts: {}, supplyArrangements: {}, receiptStaffNames: {} };
}

export function allSoldRows(ledger: DemoSupplierLedger, products: ReceptionistProduct[], receipts: POSReceipt[]): DemoSupplierSoldRow[] {
  const result: DemoSupplierSoldRow[] = [];
  receipts.forEach((receipt, receiptIndex) => receipt.items.forEach((item) => {
    const product = productForItem(products, item);
    if (!product) return;
    const assignedId = receipt.id.startsWith("DEMO-HIST-") ? null : ledger.supplierAssignments[product.id];
    const supplier = assignedId ? ledger.suppliers.find(entry => entry.profile.id === assignedId) : ledger.suppliers[supplierForProduct(product)];
    if (!supplier) return;
    const supplierCost = assignedId ? ledger.supplierUnitCosts[product.id] ?? round(product.sellingPrice * 0.6) : round(product.sellingPrice * 0.6);
    const supplyType = assignedId ? ledger.supplyArrangements[product.id] ?? (supplier.supplyType === "Consignment" ? "consignment" : "purchase") : supplier.supplyType === "Consignment" ? "consignment" : "purchase";
    const liability = supplyType === "consignment" ? round(supplierCost * item.quantity * Math.max(0, 1 - receipt.refunded_amount / Math.max(1, receipt.total))) : 0;
    const id = `${receipt.id}:${item.id}`;
    const paid = Math.min(liability, ledger.allocations[id] || 0);
    result.push({ id, supplier_id: supplier.profile.id, sale_id: receipt.id, sold_at: receipt.created_at, product_name: product.name, image_url: product.imageUrl,
      category: product.categoryName, package_size_grams: product.packageSizeGrams ?? null, unit: unit(product), quantity: item.quantity,
      supply_type: supplyType, supplier_unit_cost: supplierCost,
      selling_price: item.unit_price, supplier_amount: round(supplierCost * item.quantity), net_liability: liability,
      allocated_payment: paid, payment_status: supplyType === "purchase" ? "Not Applicable" : liability <= 0 || paid >= liability ? "Paid" : paid > 0 ? "Partially Paid" : "Unpaid",
      customer_name: receipt.customer?.full_name || buyerNames[receiptIndex % buyerNames.length], customer_phone: receipt.customer?.phone_display || null,
      receptionist: baselineDemoReceptionist(receipt.id) ?? ledger.receiptStaffNames[receipt.id] ?? initialDemoStaff[0].full_name!, refunded_amount: receipt.refunded_amount
    });
  }));
  return result.sort((a, b) => b.sold_at.localeCompare(a.sold_at));
}

function supplierProducts(ledger: DemoSupplierLedger, supplierId: string, products: ReceptionistProduct[]) {
  const supplier = ledger.suppliers.find((item) => item.profile.id === supplierId);
  const ids = new Set(supplier?.profile.products.map(product => product.id) ?? []);
  return supplier ? products.filter(product => ids.has(product.id)) : [];
}
export function demoSupplierReceived(ledger: DemoSupplierLedger, supplierId: string, products: ReceptionistProduct[], receipts: POSReceipt[]): SupplierReceivedRow[] {
  const sold = allSoldRows(ledger, products, receipts).filter(row => row.sale_id.startsWith("DEMO-HIST-"));
  const own = supplierProducts(ledger, supplierId, products);
  const baseline = own.filter(product => product.id in ledger.initialQuantities).map((product, index) => {
    const soldQty = sold.filter((row) => row.supplier_id === supplierId && row.product_name === product.name && row.category === product.categoryName).reduce((sum, row) => sum + row.quantity, 0);
    const quantity = ledger.initialQuantities[product.id] + soldQty;
    const unitCost = round(product.sellingPrice * 0.6);
    const date = new Date(`${ledger.anchorDate}T14:00:00Z`); date.setUTCDate(date.getUTCDate() - 1 - index * 4);
    return { id: `received-${supplierId}-${product.id}`, product_name: product.name, image_url: product.imageUrl, category: product.categoryName, package_size_grams: product.packageSizeGrams ?? null,
      unit: unit(product), quantity, supply_type: ledger.suppliers.find((item) => item.profile.id === supplierId)?.supplyType === "Consignment" ? "consignment" : "purchase",
      unit_cost: unitCost, line_total: round(quantity * unitCost), received_at: date.toISOString(), received_by: ["Demo Manager", ...initialDemoStaff.map(item => item.full_name!)][index % 4], delivery_reference: `DEMO-DEL-${supplierId}-${index % 4 + 1}` };
  });
  return [...ledger.deliveries.filter(entry => entry.supplierId === supplierId).map(entry => entry.row), ...baseline];
}

export function demoSupplierRemaining(ledger: DemoSupplierLedger, supplierId: string, products: ReceptionistProduct[], receipts: POSReceipt[]): SupplierRemainingRow[] {
  const allocated = new Map<string, number>();
  return demoSupplierReceived(ledger, supplierId, products, receipts).map((row) => {
    const product = products.find((item) => item.name === row.product_name && item.categoryName === row.category && (item.packageSizeGrams ?? null) === row.package_size_grams);
    const key = `${row.product_name}|${row.category}|${row.package_size_grams}`;
    const remaining = Math.min(row.quantity, Math.max(0, (product?.quantityAvailable ?? 0) - (allocated.get(key) ?? 0)));
    allocated.set(key, (allocated.get(key) ?? 0) + remaining);
    const soldQty = Math.max(0, row.quantity - remaining);
    return { id: row.id, product_name: row.product_name, image_url: row.image_url, category: row.category, package_size_grams: row.package_size_grams,
      unit: row.unit, original_quantity: row.quantity, sold_quantity: soldQty, other_adjustments: 0, bank_quantity: 0, floor_quantity: remaining, reserved_quantity: 0,
      remaining_quantity: remaining, unit_cost: row.unit_cost, remaining_value: round(remaining * row.unit_cost), supply_type: row.supply_type };
  });
}

export function demoSupplierOverview(ledger: DemoSupplierLedger, supplierId: string, products: ReceptionistProduct[], receipts: POSReceipt[]): SupplierOverview {
  const supplier = ledger.suppliers.find((item) => item.profile.id === supplierId)!;
  const ownSold = allSoldRows(ledger, products, receipts).filter((row) => row.supplier_id === supplierId);
  const received = demoSupplierReceived(ledger, supplierId, products, receipts);
  const remaining = demoSupplierRemaining(ledger, supplierId, products, receipts);
  const group = (rows: { quantity: number; unit: string }[]): QuantityGroup => ({ grams: rows.filter((row) => row.unit === "grams").reduce((sum, row) => sum + row.quantity, 0), packages: rows.filter((row) => row.unit === "packages").reduce((sum, row) => sum + row.quantity, 0), units: rows.filter((row) => row.unit === "units").reduce((sum, row) => sum + row.quantity, 0) });
  const liabilities = round(ownSold.reduce((sum, row) => sum + row.net_liability, 0));
  const paid = round(ownSold.reduce((sum, row) => sum + row.allocated_payment, 0));
  const consignmentReceived = received.filter(row => row.supply_type === "consignment");
  const consignmentSold = ownSold.filter(row => row.supply_type === "consignment");
  const consignmentRemaining = remaining.filter(row => row.supply_type === "consignment");
  const zero: QuantityGroup = { grams: 0, packages: 0, units: 0 };
  return { supplier: { id: supplierId, name: supplier.profile.name, phone: supplier.profile.phone, email: supplier.profile.email, contact_person: supplier.profile.contactPerson, status: supplier.profile.status },
    received: consignmentReceived.length ? group(consignmentReceived) : zero, sold: consignmentSold.length ? group(consignmentSold) : zero, remaining: consignmentRemaining.length ? group(consignmentRemaining.map((row) => ({ quantity: row.remaining_quantity, unit: row.unit }))) : zero,
    liabilities, paid, outstanding: round(Math.max(0, liabilities - paid)), credit: 0 };
}

export function demoSupplierDirectory(ledger: DemoSupplierLedger, filters: DirectoryFilters): PageResult<SupplierDirectoryRow> {
  const query = filters.search.toLowerCase();
  const rows = ledger.suppliers.map(({ profile, supplyType }) => ({ id: profile.id, name: profile.name, phone: profile.phone, email: profile.email, status: profile.status, supply_type: supplyType, products_supplied: profile.products.length }))
    .filter((row) => row.status === "active" && (!query || row.name.toLowerCase().includes(query)) && (!filters.supplyType || row.supply_type === filters.supplyType))
    .sort((a, b) => (filters.sort === "asc" ? 1 : -1) * a.name.localeCompare(b.name));
  return pageResult(rows, filters.page, filters.pageSize);
}

export function demoSupplyOverview(ledger: DemoSupplierLedger, products: ReceptionistProduct[], receipts: POSReceipt[], filters: OverviewFilters): SupplyOverviewResult {
  const transactions: SupplyTransaction[] = ledger.suppliers.flatMap((supplier) => {
    const received = demoSupplierReceived(ledger, supplier.profile.id, products, receipts).filter(row => row.id.startsWith("received-"));
    const groups = [0, 1, 2, 3].map((group) => received.filter((_, index) => index % 4 === group)).filter((group) => group.length);
    return groups.map((rows, index) => {
      const items: SupplyLine[] = rows.map((row) => ({ id: row.id, delivery_id: `delivery-${supplier.profile.id}-${index}`, product_id: row.id, product_name_snapshot: row.product_name, category_snapshot: row.category, quantity: row.quantity, unit: row.unit === "grams" ? "grams" : "units", unit_cost: row.unit_cost, line_total: row.line_total }));
      const totalCost = round(rows.reduce((sum, row) => sum + row.line_total, 0));
      const createdAt = rows[0].received_at;
      return { id: `delivery-${supplier.profile.id}-${index}`, supplierId: supplier.profile.id, supplierName: supplier.profile.name, recordedById: `recorder-${index % 4}`, recordedBy: ["Demo Manager", ...initialDemoStaff.map(item => item.full_name!)][index % 4], createdAt, receivedAt: createdAt,
        dateTime: new Intl.DateTimeFormat("en-ZA", { timeZone: "Africa/Johannesburg", dateStyle: "medium", timeStyle: "short" }).format(new Date(createdAt)), reference: `DEMO-SUP-${index + 1}-${supplier.profile.id}`,
        notes: null, categories: [...new Set(rows.map((row) => row.category))], items, totalCost, itemSubtotal: totalCost, needsReconciliation: false };
    });
  });
  for (const delivery of ledger.deliveries) {
    const supplier = ledger.suppliers.find(item => item.profile.id === delivery.supplierId);
    if (!supplier) continue;
    const row = delivery.row;
    const item: SupplyLine = { id: row.id, delivery_id: row.delivery_reference, product_id: row.id, product_name_snapshot: row.product_name, category_snapshot: row.category, quantity: row.quantity, unit: row.unit === "grams" ? "grams" : "units", unit_cost: row.unit_cost, line_total: row.line_total };
    transactions.push({ id: row.delivery_reference, supplierId: delivery.supplierId, supplierName: supplier.profile.name, recordedById: "recorder-0", recordedBy: row.received_by, createdAt: row.received_at, receivedAt: row.received_at,
      dateTime: new Intl.DateTimeFormat("en-ZA", { timeZone: "Africa/Johannesburg", dateStyle: "medium", timeStyle: "short" }).format(new Date(row.received_at)), reference: row.delivery_reference,
      notes: null, categories: [row.category], items: [item], totalCost: row.line_total, itemSubtotal: row.line_total, needsReconciliation: false });
  }
  transactions.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const bounds = currentCalendarKpiBounds();
  const filtered = transactions.filter((row) => {
    const date = new Date(row.createdAt);
    const inPeriod = filters.period === "all" || (filters.period === "week" && date >= bounds.week.start && date < bounds.week.end) || (filters.period === "month" && date >= bounds.month.start && date < bounds.month.end) || (filters.period === "year" && date >= bounds.year.start && date < bounds.year.end);
    return inPeriod && (filters.supplier === "all" || row.supplierId === filters.supplier) && (filters.recordedBy === "all" || row.recordedById === filters.recordedBy) && (filters.category === "all" || row.categories.includes(filters.category));
  });
  const totalPages = Math.max(1, Math.ceil(filtered.length / 10)); const page = Math.min(filters.page, totalPages);
  return { filters: { ...filters, page }, transactions: filtered.slice((page - 1) * 10, page * 10), total: filtered.length, totalPages,
    suppliers: ledger.suppliers.map((row) => ({ id: row.profile.id, name: row.profile.name })), recorders: ["Demo Manager", ...initialDemoStaff.map(item => item.full_name!)].map((name, index) => ({ id: `recorder-${index}`, name })) };
}

export function demoSupplierTab(ledger: DemoSupplierLedger, supplierId: string, tab: SupplierTab, filters: TabFilters, products: ReceptionistProduct[], receipts: POSReceipt[]): PageResult<SupplierTabRow> {
  const soldRows = allSoldRows(ledger, products, receipts);
  const rows: SupplierTabRow[] = tab === "sold" ? soldRows.filter((row) => row.supplier_id === supplierId)
    : tab === "received" ? demoSupplierReceived(ledger, supplierId, products, receipts)
    : tab === "remaining" ? demoSupplierRemaining(ledger, supplierId, products, receipts)
    : ledger.payments.filter((payment) => payment.allocationIds.some((id) => soldRows.some((row) => row.id === id && row.supplier_id === supplierId)))
      .map((payment) => ({ ...payment, sales: soldRows.filter((row) => payment.allocationIds.includes(row.id)).map((row) => ({ allocation_id: row.id, sale_id: row.sale_id, sold_at: row.sold_at, product_name: row.product_name, image_url: row.image_url, category: row.category, package_size_grams: row.package_size_grams, quantity: row.quantity, unit: row.unit, supplier_unit_cost: row.supplier_unit_cost, selling_price: row.selling_price, net_liability: row.net_liability, allocated_payment: row.allocated_payment, payment_amount: payment.amount, payment_status: row.payment_status })) }));
  const query = filters.search.toLowerCase();
  const filtered = rows.filter((row) => {
    if (tab === "payments") { const payment = row as SupplierPaymentRow; return (!filters.startDate || payment.payment_date >= filters.startDate) && (!filters.endDate || payment.payment_date <= filters.endDate); }
    const item = row as SupplierSoldRow | SupplierReceivedRow | SupplierRemainingRow;
    if (query && !item.product_name.toLowerCase().includes(query)) return false;
    if (filters.category && item.category !== filters.category) return false;
    if (filters.packaging && (filters.packaging === "loose" ? item.package_size_grams !== null || item.category !== "Flower" : filters.packaging === "none" ? item.package_size_grams !== null || item.category === "Flower" : String(item.package_size_grams) !== filters.packaging)) return false;
    if (filters.supplyType && item.supply_type !== filters.supplyType) return false;
    if (tab === "sold") { const sold = item as SupplierSoldRow; if (filters.paymentStatus && sold.payment_status !== filters.paymentStatus) return false; if (filters.startDate && localDay(sold.sold_at) < filters.startDate) return false; if (filters.endDate && localDay(sold.sold_at) > filters.endDate) return false; }
    if (tab === "received") { const received = item as SupplierReceivedRow; if (filters.startDate && localDay(received.received_at) < filters.startDate) return false; if (filters.endDate && localDay(received.received_at) > filters.endDate) return false; }
    return true;
  });
  return pageResult(filtered, filters.page, filters.pageSize);
}

export function demoSupplierOptions(ledger: DemoSupplierLedger, supplierId: string, products: ReceptionistProduct[]): SupplierFilterOptions {
  const own = supplierProducts(ledger, supplierId, products);
  return { categories: [...new Set(own.map((product) => product.categoryName))].sort(), packaging: [...new Set(own.map((product) => product.packageSizeGrams).filter((value): value is number => value !== null))].sort((a, b) => a - b) };
}

export function demoCustomerShare(ledger: DemoSupplierLedger, supplierId: string, products: ReceptionistProduct[], receipts: POSReceipt[], filters: CustomerShareFilters): CustomerShareResult {
  const rows = allSoldRows(ledger, products, receipts).filter((row) => row.supplier_id === supplierId)
    .filter((row) => (!filters.search || `${row.customer_name} ${row.product_name}`.toLowerCase().includes(filters.search.toLowerCase())) && (!filters.category || row.category === filters.category) && (!filters.startDate || localDay(row.sold_at) >= filters.startDate) && (!filters.endDate || localDay(row.sold_at) <= filters.endDate))
    .map((row) => ({ customer_id: row.customer_phone || row.customer_name || "walk-in", product_id: row.id, customer_name: row.customer_name || "Walk-in customer", category: row.category, product_name: row.product_name }));
  return { rows: pageResult(rows, filters.page, 25).rows, total: rows.length, categories: demoSupplierOptions(ledger, supplierId, products).categories, unattributed_count: 0, excluded_partial_count: 0 };
}

export function demoPaymentDetails(ledger: DemoSupplierLedger, saleItemId: string, sold: SupplierSoldRow[]): SupplierPaymentDetail[] {
  return ledger.payments.filter((payment) => payment.allocationIds.includes(saleItemId)).map((payment) => ({ id: payment.id, payment_date: payment.payment_date, created_at: payment.created_at, amount: payment.amount, method: payment.payment_method, reference: payment.payment_reference, notes: payment.notes, remaining_balance: payment.remaining_balance, entry_kind: payment.entry_kind, reverses_payment_id: payment.reverses_payment_id, recorded_by: payment.recorded_by,
    sales: sold.filter((row) => payment.allocationIds.includes(row.id)).map((row) => ({ allocation_id: row.id, sale_id: row.sale_id, sold_at: row.sold_at, product_name: row.product_name, image_url: row.image_url, category: row.category, package_size_grams: row.package_size_grams, quantity: row.quantity, unit: row.unit, supplier_unit_cost: row.supplier_unit_cost, selling_price: row.selling_price, net_liability: row.net_liability, allocated_payment: row.allocated_payment, payment_amount: payment.amount, payment_status: row.payment_status })) }));
}
