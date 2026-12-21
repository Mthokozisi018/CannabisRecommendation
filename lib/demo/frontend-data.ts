import type { ReceptionistProduct } from "@/lib/receptionist/products";
import type { POSReceipt } from "@/lib/pos-receipt";
import { datePartsInTimeZone } from "@/lib/manager/report-calendar";
import productionEdibles from "./production-edibles.json";

// The general demo catalogue uses simulated stock. Edibles from the source
// account are substituted below with their exact product details and local images.
const sourceProducts: Array<[string, string, string, number, number, string?, number?]> = [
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
  ["Jack Herer", "Flower", "Sativa", 120, 33],
  ["Sample Sativa Greenhouse", "Flower", "Sativa", 95, 26, "Greenhouse"],
  ["Sample Sativa Outdoor", "Flower", "Sativa", 80, 31, "Outdoor"],
  ["Sample Indica Greenhouse", "Flower", "Indica", 100, 23, "Greenhouse"],
  ["Sample Indica Outdoor", "Flower", "Indica", 85, 28, "Outdoor"],
  ["Sample Hybrid Greenhouse", "Flower", "Hybrid", 105, 35, "Greenhouse"],
  ["Sample Hybrid Outdoor", "Flower", "Hybrid", 90, 32, "Outdoor"],
  ["Sample Indoor Sativa Pack", "Flower", "Sativa", 330, 12, "Indoor", 3.5],
  ["Sample Greenhouse Indica Pack", "Flower", "Indica", 280, 11, "Greenhouse", 3.5],
  ["Sample Outdoor Hybrid Pack", "Flower", "Hybrid", 250, 13, "Outdoor", 3.5],
  ["Sample Hybrid Pre-Roll", "Pre-Rolls", "Hybrid", 65, 20, "Indoor"],
  ["Sample Sativa Greenhouse Pre-Roll", "Pre-Rolls", "Sativa", 45, 18, "Greenhouse"],
  ["Sample Sativa Outdoor Pre-Roll", "Pre-Rolls", "Sativa", 40, 22, "Outdoor"],
  ["Sample Indica Greenhouse Pre-Roll", "Pre-Rolls", "Indica", 45, 21, "Greenhouse"],
  ["Sample Indica Outdoor Pre-Roll", "Pre-Rolls", "Indica", 40, 19, "Outdoor"],
  ["Sample Hybrid Greenhouse Pre-Roll", "Pre-Rolls", "Hybrid", 45, 17, "Greenhouse"],
  ["Sample Hybrid Outdoor Pre-Roll", "Pre-Rolls", "Hybrid", 40, 16, "Outdoor"],
  ["Sample Gummies", "Edibles", "Gummies", 90, 21],
  ["Sample Chocolate", "Edibles", "Chocolates", 90, 18],
  ["Sample Cookie", "Edibles", "Cookies", 75, 25],
  ["Sample Edible Drink", "Edibles", "Drinks", 65, 16],
  ["Sample Grinder", "Accessories", "Grinders", 130, 10],
  ["Sample Rolling Papers", "Accessories", "Rolling Papers", 35, 34],
  ["Sample Pipe", "Accessories", "Pipes", 110, 12],
  ["Sample Storage Container", "Accessories", "Storage Containers", 70, 15],
  ["Sample Tray", "Accessories", "Trays", 95, 9],
  ["Sample Sativa Cartridge", "Vape Cartridges", "Vape Cartridge", 280, 17, "Sativa"],
  ["Sample Indica Cartridge", "Vape Cartridges", "Vape Cartridge", 280, 15, "Indica"],
  ["Sample Hybrid Cartridge", "Vape Cartridges", "Vape Cartridge", 280, 16, "Hybrid"],
  ["Sample Sativa Disposable Vape", "Vape Cartridges", "Disposable Vape", 340, 13, "Sativa"],
  ["Sample Indica Disposable Vape", "Vape Cartridges", "Disposable Vape", 340, 14, "Indica"],
  ["Sample Hybrid Disposable Vape", "Vape Cartridges", "Disposable Vape", 340, 11, "Hybrid"]
  ,["Citrus Sunrise", "Flower", "Sativa", 125, 6, "Indoor"]
  ,["Moonlight Mint", "Flower", "Indica", 135, 0, "Greenhouse"]
  ,["Forest Haze", "Flower", "Hybrid", 115, 42, "Outdoor"]
  ,["Amber Dream", "Flower", "Sativa", 110, 8, "Greenhouse"]
  ,["Velvet Sky", "Flower", "Indica", 145, 37, "Indoor"]
  ,["Silver Leaf", "Flower", "Hybrid", 105, 55, "Outdoor"]
  ,["Citrus Sunrise Pack", "Flower", "Sativa", 375, 12, "Indoor", 3.5]
  ,["Forest Haze Pack", "Flower", "Hybrid", 300, 9, "Outdoor", 3.5]
  ,["Velvet Sky Pack", "Flower", "Indica", 420, 5, "Indoor", 3.5]
  ,["Amber Dream Pre-Roll", "Pre-Rolls", "Sativa", 55, 18, "Greenhouse"]
  ,["Moonlight Mint Pre-Roll", "Pre-Rolls", "Indica", 60, 0, "Indoor"]
  ,["Forest Haze Pre-Roll", "Pre-Rolls", "Hybrid", 45, 24, "Outdoor"]
  ,["Honey Gummies", "Edibles", "Gummies", 95, 7]
  ,["Cocoa Bites", "Edibles", "Chocolates", 105, 15]
  ,["Mint Cookie", "Edibles", "Cookies", 75, 3]
  ,["Sparkling Citrus", "Edibles", "Drinks", 60, 19]
  ,["Pocket Grinder", "Accessories", "Grinders", 115, 6]
  ,["Glass Pipe", "Accessories", "Pipes", 155, 12]
  ,["Rolling Tray", "Accessories", "Trays", 90, 0]
  ,["Citrus Cartridge", "Vape Cartridges", "Vape Cartridge", 295, 14, "Sativa"]
  ,["Mint Disposable", "Vape Cartridges", "Disposable Vape", 355, 8, "Indica"]
];

const categorySlug = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const baseProducts: ReceptionistProduct[] = sourceProducts.map(([name, categoryName, subcategory, sellingPrice, quantityAvailable, cultivationType, packageSizeGrams], index) => ({
  id: `demo-product-${index + 1}`,
  name,
  categoryName,
  categorySlug: categorySlug(categoryName),
  subcategory,
  cultivationType: cultivationType ?? (categoryName === "Flower" || categoryName === "Pre-Rolls" ? "Indoor" : null),
  description: `${name} demonstration product. Product details and transactions are simulated.`,
  imageUrl: null,
  imagePath: null,
  barcode: index % 3 ? null : `260000${String(index + 1).padStart(7, "0")}`,
  barcodeActive: true,
  sizeLabel: categoryName === "Flower" ? packageSizeGrams ? `${packageSizeGrams}g pack` : "1g" : categoryName === "Pre-Rolls" ? "1 pre-roll" : null,
  packageSizeGrams: packageSizeGrams ?? null,
  strainType: categoryName === "Vape Cartridges" ? cultivationType ?? null : subcategory,
  sellingPrice,
  productStatus: "active",
  isVisibleOnPos: index % 17 !== 9,
  isActive: true,
  isNew: false,
  quantityAvailable,
  lowStockThreshold: index % 11 === 0 ? 10 : 5
}));

export const baselineProducts: ReceptionistProduct[] = [
  ...baseProducts.filter(product => product.categoryName !== "Edibles"),
  ...productionEdibles.map(product => ({
    ...product,
    categorySlug: "edibles",
    cultivationType: null,
    imagePath: null,
    barcode: null,
    barcodeActive: false,
    strainType: null,
    productStatus: "active",
    isVisibleOnPos: true,
    isActive: true,
    isNew: false,
    quantityAvailable: 24,
    lowStockThreshold: 5,
  }))
];

export const baselineSuppliers = [
  { id: "supplier-1", name: "Demo Supply Co.", category: "Flower", balance: 1250 },
  { id: "supplier-2", name: "Sample Packaging Works", category: "Accessories", balance: 480 },
  { id: "supplier-3", name: "Fictional Foods", category: "Edibles", balance: 720 }
];

export type DemoSale = { id: string; date: string; total: number; items: number; method: string };

const fictionalCustomers = [
  ["Zanele Mokoena", "081 555 0101"], ["Sipho Dlamini", "081 555 0102"],
  ["Aisha Patel", "081 555 0103"], ["Thandi Ndlovu", "081 555 0104"],
  ["Daniel Jacobs", "081 555 0105"], ["Nomsa Khumalo", "081 555 0106"],
  ["Peter van der Merwe", "081 555 0107"], ["Lebo Molefe", "081 555 0108"],
  ["Mia Williams", "081 555 0109"], ["Kabelo Maseko", "081 555 0110"],
  ["Fatima Ismail", "081 555 0111"], ["Johan Botha", "081 555 0112"]
] as const;

// Fictional, deterministic demo history spanning several weeks, months and years.
// Dates are anchored to the visitor's current local day so the live KPI cards stay useful.
export const baselineReceipts: POSReceipt[] = Array.from({ length: 58 }, (_, index) => {
  const dayOffsets = [0, 1, 2, 4, 5, 6, 8, 10, 12, 15, 18, 20, 23, 27, 31, 35, 39, 44, 50, 56, 63, 70, 80, 90, 105, 120, 135, 150, 165, 180, 195, 210, 225, 240, 255, 270, 285, 300, 320, 340, 365, 385, 410, 440, 470, 500, 530, 560, 590, 620, 650, 680, 710, 740, 770, 800, 830, 860];
  const today = new Date();
  const local = datePartsInTimeZone(today);
  const date = new Date(Date.UTC(local.year, local.month - 1, local.day - dayOffsets[index], 8 + index % 10, (index * 7) % 60));
  const selected = [index * 5 % baselineProducts.length, (index * 7 + 9) % baselineProducts.length, (index * 11 + 13) % baselineProducts.length].slice(0, 1 + index % 3);
  const items = selected.map((productIndex, itemIndex) => {
    const product = baselineProducts[productIndex];
    const quantity = 1 + (index + itemIndex) % 3;
    return { id: `DEMO-HIST-${index + 1}-${itemIndex + 1}`, product_name_snapshot: product.name, category_snapshot: product.categoryName, strain_snapshot: product.subcategory, cultivation_snapshot: product.cultivationType, image_snapshot: null, quantity, unit_price: product.sellingPrice, line_total: quantity * product.sellingPrice };
  });
  const total = items.reduce((sum, item) => sum + item.line_total, 0);
  const method = (["cash", "card", "split"] as const)[index % 3];
  const cashAmount = method === "cash" ? total : method === "split" ? Math.floor(total / 2) : 0;
  const cardAmount = total - cashAmount;
  const refundedAmount = index % 17 === 9 ? total : index % 19 === 6 ? items[0].line_total : 0;
  const [fullName, phone] = fictionalCustomers[index % fictionalCustomers.length];
  const correction = index % 13 === 7;
  const payment = { method, cashAmount, cardAmount };
  return {
    id: `DEMO-HIST-${String(index + 1).padStart(4, "0")}`, checkout_id: `demo-history-${index + 1}`, created_at: date.toISOString(),
    subtotal: total, total, payment_method: method, cash_amount: cashAmount, card_amount: cardAmount, refunded_amount: refundedAmount,
    version: 1 + Number(correction) + Number(refundedAmount > 0), payment_provider: null,
    customer: { full_name: fullName, phone_display: phone }, items,
    events: [
      ...(correction ? [{ id: `correction-${index}`, kind: "payment_correction", reason: "Customer requested a different payment method", actor_name: "Demo Receptionist", created_at: date.toISOString(), before_payment: { method: "cash" as const, cashAmount: total, cardAmount: 0 }, after_payment: payment, amount: 0 }] : []),
      ...(refundedAmount ? [{ id: `refund-${index}`, kind: "refund", reason: "Demonstration return", actor_name: "Demo Receptionist", created_at: date.toISOString(), before_payment: payment, after_payment: payment, amount: refundedAmount }] : [])
    ]
  };
});

export const baselineSales: DemoSale[] = baselineReceipts.map((receipt) => ({ id: receipt.id, date: receipt.created_at.slice(0, 10), total: receipt.total - receipt.refunded_amount, items: receipt.items.reduce((sum, item) => sum + item.quantity, 0), method: receipt.payment_method || "Cash" }));
