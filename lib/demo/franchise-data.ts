import type { POSReceipt } from "@/lib/pos-receipt";
import type { FranchiseStaff, FranchiseStore, LoginRecord } from "@/lib/franchise/types";
import type { DailySnapshot, OverviewPeriod } from "@/lib/franchise/overview-periods";
import type { SupplySnapshot, SupplyStore } from "@/lib/master-supply/data";
import { baselineProducts } from "./frontend-data";
import { datePartsInTimeZone, pad } from "@/lib/manager/report-calendar";
import { currentCalendarKpiBounds } from "@/lib/manager/report-calendar";
import { FRANCHISE_STORE_IMAGE } from "@/lib/franchise/types";
import { demoTransactions } from "./sales-report";
import type { ManagerLoginFilters, ManagerLoginPage } from "@/lib/franchise/manager-login-history";

export type DemoFranchiseSale = { storeId: string; receipt: POSReceipt; staffName: string };
const franchiseId = "demo-franchise";
const places = [
  ["Hatfield", "Pretoria", "0083"], ["Menlyn", "Pretoria", "0181"],
  ["Centurion", "Centurion", "0157"], ["Brooklyn", "Pretoria", "0181"],
  ["Pretoria Central", "Pretoria", "0002"]
] as const;
const managerNames = ["Casey Mokoena", "Taylor Naidoo", "Jordan Molefe", "Avery Jacobs", "Zanele Dube"];
const firstNames = ["Thando", "Lerato", "Sipho", "Nandi", "Kabelo", "Ayanda", "Nomsa", "Zola", "Amina", "Daniel", "Thandi", "Lebo", "Mia", "Peter", "Fatima"];
const lastNames = ["Nkosi", "Mokoena", "Dlamini", "Maseko", "Cele", "Khumalo", "Ndlovu", "Naidoo", "Jacobs", "Molefe", "Patel", "Botha", "Williams", "Dube", "Ismail"];
const dayKey = (date: Date) => { const d = datePartsInTimeZone(date); return `${d.year}-${pad(d.month)}-${pad(d.day)}`; };

export function initialDemoFranchiseStores(): FranchiseStore[] {
  const now = new Date();
  return places.map(([area, city, postal], index) => ({ id: `demo-franchise-store-${index + 1}`, franchise_id: franchiseId, name: `GreenChoice ${area}`, slug: `greenchoice-${area.toLowerCase().replaceAll(" ", "-")}`,
    is_active: index < 4, store_access_status: index < 4 ? "active" : "inactive", physical_store_address: `${18 + index * 7} ${["Burnett Street", "Atterbury Road", "Jean Avenue", "Brooklyn Road", "Church Square"][index]}`,
    city, province: "Gauteng", postal_code: postal, store_phone_number: `060 555 02${pad(index + 1)}`, store_contact_email: `showcase-${area.toLowerCase().replaceAll(" ", "-")}@example.test`,
    store_image_url: FRANCHISE_STORE_IMAGE, opening_hours: Object.fromEntries(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map(day => [day, { open: "09:00", close: day === "Saturday" ? "16:00" : "18:00", closed: false }])),
    created_at: new Date(now.getTime() - (420 - index * 25) * 86400000).toISOString() }));
}

export function initialDemoFranchiseStaff(stores: FranchiseStore[]): FranchiseStaff[] {
  return stores.flatMap((store, index) => {
    const manager = managerNames[index];
    return [manager, ...Array.from({ length: 3 }, (_, staffIndex) => `${firstNames[(index * 3 + staffIndex) % firstNames.length]} ${lastNames[(index * 3 + staffIndex) % lastNames.length]}`)].map((name, staffIndex) => ({
      id: `demo-franchise-staff-${index}-${staffIndex}`, auth_user_id: `demo-franchise-user-${index}-${staffIndex}`, store_id: store.id, full_name: name,
      first_name: name.split(" ")[0], surname: name.split(" ").slice(1).join(" "), email: `${name.toLowerCase().replaceAll(" ", ".")}.${index}@example.test`,
      phone_number: `060 555 1${index}${staffIndex}`, mobile_number: null, role: staffIndex === 0 ? "manager" as const : "receptionist" as const,
      account_status: "active", assigned_at: store.created_at, created_at: store.created_at
    }));
  });
}

export function initialDemoFranchiseLogins(stores: FranchiseStore[], staff: FranchiseStaff[]): LoginRecord[] {
  const today = datePartsInTimeZone(new Date());
  return stores.flatMap((store, storeIndex) => Array.from({ length: 24 }, (_, index) => {
    const manager = staff.find(person => person.store_id === store.id && person.role === "manager")!;
    return { id: `demo-login-${storeIndex}-${index}`, user_id: manager.auth_user_id, store_id: store.id,
      created_at: new Date(Date.UTC(today.year, today.month - 1, today.day - Math.floor(index / 2), 6 + index % 7, (index * 11) % 60)).toISOString(),
      result: index % 11 === 8 ? "failed" : "success", details: { role: "manager", ipAddress: `198.51.100.${20 + storeIndex * 25 + index % 20}`, userAgent: index % 3 === 0 ? "Chrome / Windows" : index % 3 === 1 ? "Safari / iPadOS" : "Chrome / Android" } };
  }));
}

export function demoFranchiseLoginPage(logins: LoginRecord[], storeId: string, filters: ManagerLoginFilters = { from: "", to: "", manager: "", status: "all", page: 1 }): ManagerLoginPage {
  const rows = logins.filter(row => row.store_id === storeId && (!filters.from || dayKey(new Date(row.created_at)) >= filters.from) && (!filters.to || dayKey(new Date(row.created_at)) <= filters.to)
    && (!filters.manager || row.user_id === filters.manager) && (filters.status === "all" || row.result === filters.status)).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const offset = (filters.page - 1) * 25;
  return { rows: rows.slice(offset, offset + 25), hasNext: offset + 25 < rows.length, filters };
}

export function initialDemoFranchiseSales(stores: FranchiseStore[]): DemoFranchiseSale[] {
  const today = datePartsInTimeZone(new Date());
  return Array.from({ length: 1800 }, (_, index) => {
    const storeIndex = (index * 7 + Math.floor(index / 17)) % stores.length;
    const store = stores[storeIndex];
    const offset = Math.floor(index / 5) % 360;
    const date = new Date(Date.UTC(today.year, today.month - 1, today.day - offset, 4 + index % 9, index * 7 % 60));
    const itemCount = 1 + index % 3;
    const items = Array.from({ length: itemCount }, (_, itemIndex) => {
      const product = baselineProducts[(index * 11 + itemIndex * 19) % baselineProducts.length];
      const quantity = 1 + (index + itemIndex + storeIndex) % 4;
      return { id: `demo-franchise-item-${index}-${itemIndex}`, product_name_snapshot: product.name, category_snapshot: product.categoryName, strain_snapshot: product.subcategory,
        cultivation_snapshot: product.cultivationType, image_snapshot: product.imageUrl, quantity, unit_price: product.sellingPrice, line_total: quantity * product.sellingPrice };
    });
    const total = items.reduce((sum, item) => sum + item.line_total, 0);
    const customerIndex = (index * 13) % 320;
    const customerName = `${firstNames[customerIndex % firstNames.length]} ${lastNames[Math.floor(customerIndex / firstNames.length) % lastNames.length]}`;
    const paymentMethod = (["cash", "card", "split"] as const)[index % 3];
    const cash = paymentMethod === "cash" ? total : paymentMethod === "split" ? Math.floor(total / 2) : 0;
    const receipt: POSReceipt = { id: `DEMO-FR-${index + 1}`, checkout_id: `demo-franchise-checkout-${index + 1}`, created_at: date.toISOString(), subtotal: total, total,
      payment_method: paymentMethod, cash_amount: cash, card_amount: total - cash, refunded_amount: index % 61 === 23 ? total : 0, version: 1, payment_provider: null,
      customer: { full_name: customerName, phone_display: `060 700 ${String(customerIndex).padStart(4, "0")}` }, items, events: [] };
    return { storeId: store.id, receipt, staffName: `${firstNames[(storeIndex * 3 + index % 3) % firstNames.length]} ${lastNames[(storeIndex * 3 + index % 3) % lastNames.length]}` };
  });
}

export function demoFranchiseKpis(sales: DemoFranchiseSale[], storeId?: string, now = new Date()) {
  const relevant = storeId ? sales.filter(item => item.storeId === storeId) : sales;
  const bounds = currentCalendarKpiBounds(now);
  const sum = (start: Date, end: Date) => relevant.filter(item => { const date = new Date(item.receipt.created_at); return date >= start && date < end; }).reduce((total, item) => total + item.receipt.total - item.receipt.refunded_amount, 0);
  return [
    { label: "Revenue This Week", value: sum(bounds.week.start, bounds.week.end), currency: true },
    { label: "Revenue This Month", value: sum(bounds.month.start, bounds.month.end), currency: true },
    { label: "Revenue This Year", value: sum(bounds.year.start, bounds.year.end), currency: true },
    { label: "Total Customers", value: new Set(relevant.map(item => item.receipt.customer?.phone_display).filter(Boolean)).size }
  ];
}

export function demoFranchiseStoreDetails(sales: DemoFranchiseSale[], storeId: string, period: { from: string; to: string }) {
  const relevant = sales.filter(item => item.storeId === storeId && dayKey(new Date(item.receipt.created_at)) >= period.from && dayKey(new Date(item.receipt.created_at)) <= period.to);
  const category = new Map<string, number>();
  const product = new Map<string, { key: string; name: string; quantity: number; revenue: number }>();
  for (const { receipt } of relevant) for (const item of receipt.items) {
    const net = item.line_total * (1 - receipt.refunded_amount / Math.max(1, receipt.total));
    const name = item.product_name_snapshot || "Fictional product";
    const group = item.category_snapshot || "Uncategorized";
    category.set(group, (category.get(group) ?? 0) + net);
    const key = `${group}:${name}`;
    const row = product.get(key) ?? { key, name, quantity: 0, revenue: 0 };
    row.quantity += item.quantity; row.revenue += net; product.set(key, row);
  }
  const names = Object.fromEntries(relevant.map(item => [item.receipt.id, item.staffName]));
  return { from: period.from, to: period.to,
    categories: [...category].map(([label, value]) => ({ label, value: Math.round(value * 100) / 100 })).sort((a, b) => b.value - a.value),
    products: [...product.values()].sort((a, b) => b.revenue - a.revenue),
    transactions: demoTransactions(relevant.map(item => item.receipt), names).slice(0, 20), transactionCount: relevant.length };
}

export function demoFranchiseDaily(sales: DemoFranchiseSale[], period?: Pick<OverviewPeriod, "from" | "to">, storeId?: string): DailySnapshot {
  const rows = new Map<string, { store_id: string; day: string; revenue: number; transactions: number }>();
  for (const { storeId: id, receipt } of sales) {
    const day = dayKey(new Date(receipt.created_at));
    if ((storeId && id !== storeId) || (period && (day < period.from || day > period.to))) continue;
    const key = `${id}:${day}`; const row = rows.get(key) ?? { store_id: id, day, revenue: 0, transactions: 0 };
    row.revenue += receipt.total - receipt.refunded_amount; row.transactions++; rows.set(key, row);
  }
  const all = [...rows.values()].sort((a, b) => a.day.localeCompare(b.day));
  return { from: period?.from ?? all[0]?.day ?? dayKey(new Date()), to: period?.to ?? dayKey(new Date()), daily: all };
}

export function initialDemoSupplySnapshot(stores: FranchiseStore[]): SupplySnapshot {
  const today = new Date();
  const date = (days: number) => new Date(today.getTime() - days * 86400000).toISOString();
  const products = baselineProducts.slice(0, 70).map((product, index) => ({ id: `demo-master-${index + 1}`, franchise_id: franchiseId, sku: `GC-MS-${String(index + 1).padStart(3, "0")}`, name: product.name,
    category: product.categoryName, subcategory: product.subcategory || "", strain_type: product.strainType, cultivation_type: product.cultivationType,
    price: product.sellingPrice, supplier_cost_price: Math.round(product.sellingPrice * .6), image_url: product.imageUrl, description: product.description || "Fictional GreenChoice product.",
    on_hand: 520 + index % 9 * 24, reserved: 0, total_received: 520 + index % 9 * 24, last_received_at: date(2), created_at: date(365) }));
  const distributions: SupplySnapshot["distributions"] = [];
  const stocks: SupplySnapshot["stocks"] = [];
  const allocations: SupplySnapshot["allocations"] = [];
  for (const [storeIndex, store] of stores.entries()) for (let batch = 0; batch < 11; batch++) {
    const items = Array.from({ length: 4 }, (_, itemIndex) => { const product = products[(storeIndex * 13 + batch * 7 + itemIndex * 11) % products.length]; const quantity = 12 + (storeIndex * 3 + batch + itemIndex * 5) % 24; product.on_hand -= quantity; return { product_id: product.id, quantity, received_quantity: quantity }; });
    const distributionId = `demo-distribution-${storeIndex}-${batch}`;
    distributions.push({ id: distributionId, franchise_id: franchiseId, store_id: store.id, request_id: null, status: "delivered", delivery_method: batch % 2 ? "collection" : "standard",
      notes: "Fictional stock distribution", distributed_by: "demo-franchise-admin", received_by: `demo-franchise-user-${storeIndex}-0`, dispatched_at: date(batch * 6 + 2), received_at: date(batch * 6 + 1), created_at: date(batch * 6 + 2), master_supply_distribution_items: items });
    items.forEach((item, itemIndex) => { const product = products.find(entry => entry.id === item.product_id)!; const sold = Math.floor(item.quantity * (0.25 + storeIndex * .04));
      const current = stocks.find(row => row.store_id === store.id && row.master_product_id === product.id);
      if (current) { current.quantity += item.quantity - sold; current.received_total += item.quantity; current.sold_total += sold; }
      else stocks.push({ store_id: store.id, franchise_id: franchiseId, master_product_id: product.id, product_id: `demo-store-product-${storeIndex}-${product.id}`, quantity: item.quantity - sold, received_total: item.quantity, sold_total: sold });
      allocations.push({ sale_item_id: `demo-allocation-${storeIndex}-${batch}-${itemIndex}`, sale_id: `demo-supply-sale-${storeIndex}-${batch}-${itemIndex}`, store_id: store.id, master_product_id: product.id, distribution_id: distributionId,
        quantity: sold, created_at: date(batch * 6), pos_sale_items: { quantity: sold, line_total: sold * product.price }, pos_sales: { status: "completed", refunded_amount: 0, total: sold * product.price } }); });
  }
  const requests: SupplySnapshot["requests"] = Array.from({ length: 15 }, (_, index) => ({ id: `demo-request-${index}`, franchise_id: franchiseId, store_id: stores[index % stores.length].id,
    requested_by: `demo-franchise-user-${index % stores.length}-0`, status: (["pending", "pending", "approved", "rejected", "fulfilled"] as const)[index % 5], notes: `Fictional restock request ${index + 1}`,
    created_at: date(index * 2 + 1), reviewed_at: index % 5 < 2 ? null : date(index * 2),
    master_supply_request_items: [{ product_id: products[index * 3 % products.length].id, requested_quantity: 20 + index * 2, approved_quantity: index % 5 === 2 || index % 5 === 4 ? 20 + index * 2 : index % 5 === 3 ? 0 : null }] }));
  const names = Object.fromEntries(stores.map((store, index) => [`demo-franchise-user-${index}-0`, managerNames[index]]));
  names["demo-franchise-admin"] = "Showcase Administrator";
  return { franchiseId, products, stores: stores as SupplyStore[], requests, distributions, stocks, allocations,
    receipts: products.map((product, index) => ({ id: `demo-master-receipt-${index}`, product_id: product.id, quantity: product.total_received, reason: "Fictional central stock received", created_at: date(365), actor_id: "demo-franchise-admin" })),
    restocks: [], adjustments: [], names, demo: true };
}
