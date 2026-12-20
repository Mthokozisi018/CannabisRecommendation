import type { ReceptionistProduct } from "@/lib/receptionist/products";
import type { POSReceipt } from "@/lib/pos-receipt";

// Only product names, category, price and stock counts were selected from the
// source store. IDs, people, notes, payments and remote image URLs are excluded.
const sourceProducts: Array<[string, string, string, number, number]> = [
  ["Afghan Kush", "Flower", "Indica", 100, 49],
  ["Apollo", "Flower", "Hybrid", 35, 0],
  ["Apollo", "Pre-Rolls", "Sativa", 30, 18],
  ["BIC Lighter Classic", "Accessories", "Lighters", 35, 17],
  ["Blue Dream", "Flower", "Hybrid", 120, 30],
  ["Blueberry", "Flower", "Indica", 120, 28],
  ["Blunt Wraps", "Accessories", "Rolling Papers", 50, 19],
  ["Brownie", "Edibles", "Brownies", 120, 9],
  ["Clipper Lighter", "Accessories", "Lighters", 35, 15],
  ["Durban Poison", "Flower", "Sativa", 100, 40],
  ["Gelato", "Flower", "Hybrid", 150, 27],
  ["Gelato", "Pre-Rolls", "Indica", 100, 40],
  ["Girl Scout Cookies", "Flower", "Hybrid", 120, 22],
  ["Golden Flower", "Flower", "Sativa", 140, 85],
  ["Gorilla Glue", "Flower", "Hybrid", 100, 28],
  ["Granddaddy Purple", "Flower", "Indica", 150, 24],
  ["Green Crack", "Flower", "Hybrid", 120, 38],
  ["Jack Herer", "Flower", "Sativa", 120, 33]
];

const categorySlug = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const imageFor = (category: string) => ({
  Flower: "/placeholder-images/Flower.png",
  "Pre-Rolls": "/placeholder-images/PreRolls.png",
  Edibles: "/placeholder-images/backed Goods.png",
  Accessories: "/placeholder-images/lighter.png"
})[category] ?? "/images/store-image-coming-soon.png";

export const baselineProducts: ReceptionistProduct[] = sourceProducts.map(([name, categoryName, subcategory, sellingPrice, quantityAvailable], index) => ({
  id: `demo-product-${index + 1}`,
  name,
  categoryName,
  categorySlug: categorySlug(categoryName),
  subcategory,
  cultivationType: categoryName === "Flower" || categoryName === "Pre-Rolls" ? "Indoor" : null,
  description: `${name} demonstration product. Product details and transactions are simulated.`,
  imageUrl: imageFor(categoryName),
  imagePath: null,
  sizeLabel: categoryName === "Flower" ? "1g" : null,
  strainType: subcategory,
  sellingPrice,
  productStatus: "active",
  isVisibleOnPos: true,
  isActive: true,
  isNew: false,
  quantityAvailable,
  lowStockThreshold: 10
}));

export const baselineSuppliers = [
  { id: "supplier-1", name: "Demo Supply Co.", category: "Flower", balance: 1250 },
  { id: "supplier-2", name: "Sample Packaging Works", category: "Accessories", balance: 480 },
  { id: "supplier-3", name: "Fictional Foods", category: "Edibles", balance: 720 }
];

export type DemoSale = { id: string; date: string; total: number; items: number; method: string };
export const baselineSales: DemoSale[] = [
  { id: "SALE-1001", date: "2026-12-16", total: 420, items: 3, method: "Cash" },
  { id: "SALE-1002", date: "2026-12-17", total: 185, items: 2, method: "Card (simulated)" },
  { id: "SALE-1003", date: "2026-12-18", total: 300, items: 2, method: "Cash" }
];

export const baselineReceipts: POSReceipt[] = baselineSales.map((sale) => ({
  id: sale.id,
  checkout_id: `demo-${sale.id}`,
  created_at: `${sale.date}T10:00:00+02:00`,
  subtotal: sale.total,
  total: sale.total,
  payment_method: sale.method.startsWith("Card") ? "card" : "cash",
  cash_amount: sale.method.startsWith("Card") ? 0 : sale.total,
  card_amount: sale.method.startsWith("Card") ? sale.total : 0,
  refunded_amount: 0,
  version: 1,
  payment_provider: null,
  customer: { full_name: "Demo Customer", phone_display: "082 000 0000" },
  items: [{ id: `${sale.id}-item`, product_name_snapshot: "Demonstration purchase", category_snapshot: "Flower", strain_snapshot: null, cultivation_snapshot: null, image_snapshot: "/placeholder-images/Flower.png", quantity: sale.items, unit_price: sale.total / sale.items, line_total: sale.total }],
  events: []
}));
