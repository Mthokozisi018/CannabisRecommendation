import type { ReceptionistProduct } from "@/lib/receptionist/products";
import type { ManagerInventoryProduct } from "@/lib/manager/data";
import type { StockLocation, StockLocationEvent } from "@/lib/manager/stock-locations";
import type { StockTakeHistoryFilters, StockTakeHistoryOptions, StockTakeHistoryResult, StockTakeHistoryRow } from "@/lib/manager/stock-take-history";

export type DemoInventoryEvent = StockLocationEvent;

export function initialDemoLocations(products: ReceptionistProduct[]): Record<string, StockLocation> {
  return Object.fromEntries(products.map((product, index) => {
    const total = product.quantityAvailable;
    const floor = Math.min(total, Math.max(0, Math.round(total * (index % 4 === 0 ? 0.7 : 0.4))));
    return [product.id, { bank: total - floor, floor, reserved: 0, total }];
  }));
}

export function demoManagerProducts(products: ReceptionistProduct[]): ManagerInventoryProduct[] {
  return products.map((product) => ({
    id: product.id, product_name: product.name, brand: product.name, category: product.categoryName as ManagerInventoryProduct["category"],
    subcategory: product.subcategory, cultivation_type: product.cultivationType ?? null,
    package_size_grams: product.packageSizeGrams ?? null, barcode: product.barcode ?? null,
    barcode_active: product.barcodeActive ?? true, barcode_source: product.barcode ? "internal" : null,
    description: product.description, thc_per_unit_mg: product.thcPerUnitMg ?? null, thc_per_packet_mg: product.thcPerPacketMg ?? null,
    facet_values: null, price: product.sellingPrice, product_status: product.productStatus === "inactive" ? "inactive" : "active",
    is_visible_on_pos: product.isVisibleOnPos !== false, image_bucket: null, image_path: product.imagePath ?? null, image_url: product.imageUrl ?? null,
    created_at: "2026-01-01T10:00:00.000Z", updated_at: "2026-01-01T10:00:00.000Z",
    inventory_stock: { current_quantity: product.quantityAvailable, low_stock_threshold: product.lowStockThreshold ?? 10, updated_at: "2026-01-01T10:00:00.000Z" }
  }));
}

export function applyDemoManagerProduct(products: ReceptionistProduct[], updated: ManagerInventoryProduct): ReceptionistProduct[] {
  return products.map(product => product.id === updated.id ? { ...product,
    name: updated.product_name, subcategory: updated.subcategory, cultivationType: updated.cultivation_type,
    sellingPrice: updated.price, isVisibleOnPos: updated.is_visible_on_pos, productStatus: updated.product_status,
    isActive: updated.product_status === "active", barcode: updated.barcode, barcodeActive: updated.barcode_active,
    imageUrl: updated.image_url, packageSizeGrams: updated.package_size_grams ?? null,
    quantityAvailable: updated.inventory_stock?.current_quantity ?? product.quantityAvailable
  } : product);
}

export function demoStockTakeOptions(products: ReceptionistProduct[], events: DemoInventoryEvent[]): StockTakeHistoryOptions {
  const counted = events.filter(event => event.kind === "Stock count");
  return { categories: [...new Set(products.map(product => product.categoryName))], packaging: [...new Set(products.map(product => product.packageSizeGrams).filter((value): value is number => value != null))],
    actors: [{ id: null, name: "Demo Manager" }], reasons: [...new Set(counted.map(event => event.reason).filter((reason): reason is string => Boolean(reason)))],
    products: products.map(product => ({ name: product.name, category: product.categoryName, subcategory: product.subcategory, cultivationType: product.cultivationType ?? null, count: counted.filter(event => event.product_id === product.id).length })) };
}

export function demoStockTakeHistory(products: ReceptionistProduct[], events: DemoInventoryEvent[], filters: StockTakeHistoryFilters): StockTakeHistoryResult {
  const rows: StockTakeHistoryRow[] = events.filter(event => event.kind === "Stock count").map(event => {
    const product = products.find(item => item.id === event.product_id);
    return { id: event.id, session_id: event.id, product_id: event.product_id, product_name_snapshot: product?.name ?? "Demo product", product_image_snapshot: product?.imageUrl ?? null,
      category_snapshot: product?.categoryName ?? "Flower", package_size_grams_snapshot: product?.packageSizeGrams ?? null, subcategory_snapshot: product?.subcategory ?? null,
      cultivation_type_snapshot: product?.cultivationType ?? null, unit_snapshot: product?.categoryName === "Flower" && !product.packageSizeGrams ? "grams" as const : "units" as const, location: event.location as "bank" | "floor",
      previous_quantity: event.previous_quantity, counted_quantity: event.new_quantity, difference: event.quantity_changed, discrepancy_reason: event.reason, notes: null,
      loss_value: event.quantity_changed < 0 ? Math.abs(event.quantity_changed) * (product?.sellingPrice ?? 0) * 0.6 : 0, completed_at: event.created_at,
      reference: `DEMO-COUNT-${event.id.slice(0, 8)}`, actor_id: null, actor_name_snapshot: "Demo Manager", session_reason: null, session_notes: null };
  }).filter(row => (!filters.category || row.category_snapshot === filters.category) && (!filters.subcategory || row.subcategory_snapshot === filters.subcategory)
    && (!filters.cultivationType || row.cultivation_type_snapshot === filters.cultivationType) && (!filters.productName || row.product_name_snapshot === filters.productName)
    && (!filters.location || row.location === filters.location) && (!filters.reason || row.discrepancy_reason === filters.reason)
    && (!filters.status || (filters.status === "loss" ? row.difference < 0 : filters.status === "gain" ? row.difference > 0 : row.difference === 0))
    && (!filters.startDate || row.completed_at.slice(0, 10) >= filters.startDate) && (!filters.endDate || row.completed_at.slice(0, 10) <= filters.endDate)
    && (!filters.search || `${row.product_name_snapshot} ${row.reference} ${row.discrepancy_reason}`.toLowerCase().includes(filters.search.toLowerCase())));
  rows.sort((a, b) => filters.sort === "oldest" ? a.completed_at.localeCompare(b.completed_at) : b.completed_at.localeCompare(a.completed_at));
  const summary = { total_stock_takes: rows.length, products_counted: rows.length, stock_losses: rows.filter(row => row.difference < 0).length,
    stock_gains: rows.filter(row => row.difference > 0).length, accurate_counts: rows.filter(row => row.difference === 0).length,
    inventory_loss_value: rows.reduce((sum, row) => sum + (row.loss_value ?? 0), 0), unknown_cost_losses: 0, last_stock_take: rows[0]?.completed_at ?? null };
  return { rows: rows.slice((filters.page - 1) * filters.pageSize, filters.page * filters.pageSize), summary, page: filters.page, pageSize: filters.pageSize };
}
