"use client";

import { useActionState, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ArrowLeft, Clock3, History, ImagePlus, Info, LayoutGrid, List, PackageSearch, Save, Settings2, SquarePen, Trash2, Upload, Warehouse, X } from "lucide-react";
import { archiveProductAction, updateProductCardAction, updateProductPosVisibilityAction } from "@/app/dashboard/manager/actions";
import { Money } from "@/components/GreenChoiceDashboard";
import { PackagingSticker } from "@/components/PackagingSticker";
import { packagingStickerLabel } from "@/lib/manager/package-sizes";
import { Field, formatStockQuantity, initialState, ManualNumberInput, Message, PendingNotice, PendingSpinner, type ManagerFormAction } from "@/components/manager/forms/shared";
import { FilterPanel } from "@/components/receptionist/pos/FilterPanel";
import { ProductBadges } from "@/components/receptionist/pos/ProductBadges";
import { categoryUsesSecondaryFilter, cultivationKey, displaySubcategory, getCultivationOptions, normalize, resolveProductSelection, subcategoryKey } from "@/components/receptionist/pos/pos-helpers";
import { categoryAllowsCultivationType, categoryButtonOrder, categorySlug, CULTIVATION_TYPES, isProductCategory, PRODUCT_SUBCATEGORIES } from "@/lib/manager/options";
import { getPreRollCultivationCardImage, getProductImage } from "@/lib/product-images";
import type { ManagerInventoryProduct } from "@/lib/manager/data";
import type { ReceptionistCategory, ReceptionistProduct } from "@/lib/receptionist/products";
import type { POSMessage, SubcategoryOption } from "@/components/receptionist/pos/pos-types";
import { StockCountReviewDialog } from "@/components/manager/StockCountReviewDialog";
import { StockTransferDialog } from "@/components/manager/StockTransferDialog";
import { StockMovementHistoryDialog } from "@/components/manager/StockMovementHistoryDialog";
import { InventoryProductActions } from "@/components/manager/InventoryProductActions";
import { StockTakeHistoryPage } from "@/components/manager/StockTakeHistoryPage";
import { PackageProductDialog } from "@/components/manager/PackageProductDialog";
import { BarcodeScanInput } from "@/components/BarcodeScanInput";
import { BarcodeManagement } from "@/components/manager/BarcodeManagement";
import { findBarcodeProduct, UNKNOWN_BARCODE_MESSAGE } from "@/lib/barcodes";
import type { StockLocation, StockLocationEvent } from "@/lib/manager/stock-locations";
import type { LatestStockCount } from "@/lib/manager/latest-stock-counts";
import type { StockTakeHistoryFilters, StockTakeHistoryOptions, StockTakeHistoryResult } from "@/lib/manager/stock-take-history";

type BrowserProduct = ReceptionistProduct & {
  managerProduct: ManagerInventoryProduct;
};

type InventoryView = "manage" | "barcodes" | "low-stock" | "stock-taking" | "bank-floor";
type DisplayMode = "block" | "list";
type StockDialogSelection = { productId: string; mode: "transfer" | "history"; location: "bank" | "floor" };
const inventoryDisplayModeKey = "greenchoice.manager.inventory.displayMode";
const inventoryDisplayModeEvent = "greenchoice:inventory-display-mode";
function getDisplayMode(): DisplayMode {
  try {
    const savedMode = window.localStorage.getItem(inventoryDisplayModeKey);
    return savedMode === "list" ? "list" : "block";
  } catch {
    return "block";
  }
}

function subscribeDisplayMode(onChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === inventoryDisplayModeKey) onChange();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(inventoryDisplayModeEvent, onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(inventoryDisplayModeEvent, onChange);
  };
}

function brandTitle(product: BrowserProduct) {
  const brand = product.managerProduct.brand?.trim();
  return brand && brand.toLowerCase() !== product.name.toLowerCase() ? brand : null;
}

function packageCount(product: ManagerInventoryProduct) {
  const value = product.facet_values?.packageCount;
  if (value === null || value === undefined || value === "") return "";
  return String(value);
}

function toBrowserProduct(product: ManagerInventoryProduct): BrowserProduct {
  const categoryName = product.category || "Uncategorized";
  const stock = product.inventory_stock;

  return {
    id: product.id,
    name: product.product_name || "Unnamed product",
    categoryName,
    categorySlug: categorySlug(categoryName),
    subcategory: product.subcategory || "General",
    cultivationType: product.cultivation_type,
    description: product.description || "",
    thcPerUnitMg: product.thc_per_unit_mg,
    thcPerPacketMg: product.thc_per_packet_mg,
    imageUrl: product.image_url,
    imagePath: product.image_path,
    sizeLabel: product.package_size_grams ? `${product.package_size_grams}g` : null,
    barcode: product.barcode ?? null,
    barcodeActive: product.barcode_active !== false,
    strainType: product.subcategory,
    sellingPrice: Number(product.price ?? 0),
    productStatus: product.product_status || "inactive",
    isVisibleOnPos: product.is_visible_on_pos !== false,
    isActive: product.product_status === "active",
    isNew: product.created_at ? Date.now() - new Date(product.created_at).getTime() < 1000 * 60 * 60 * 24 * 30 : false,
    quantityAvailable: Number(stock?.current_quantity ?? 0),
    lowStockThreshold: Number(stock?.low_stock_threshold ?? 0),
    managerProduct: product
  };
}

function deriveCategories(products: BrowserProduct[]) {
  const categoryMap = new Map<string, ReceptionistCategory>();
  products.forEach((product) => {
    const existing = categoryMap.get(product.categorySlug);
    if (existing) {
      existing.count += 1;
      return;
    }
    categoryMap.set(product.categorySlug, { name: product.categoryName, slug: product.categorySlug, count: 1 });
  });
  return Array.from(categoryMap.values()).sort((a, b) => categoryButtonOrder(a.name) - categoryButtonOrder(b.name) || a.name.localeCompare(b.name));
}

function subcategoryOptions(products: BrowserProduct[], selectedCategory: ReceptionistCategory | null): SubcategoryOption[] {
  if (!selectedCategory) return [];
  const optionMap = new Map<string, SubcategoryOption>();

  products.forEach((product) => {
    const matchesCategory = product.categorySlug === selectedCategory.slug || normalize(product.categoryName) === normalize(selectedCategory.name);
    if (!matchesCategory || !product.subcategory) return;

    const key = subcategoryKey(product.subcategory);
    const existing = optionMap.get(key);
    if (existing) {
      existing.count += 1;
      return;
    }
    optionMap.set(key, { label: displaySubcategory(product.subcategory), value: product.subcategory, count: 1 });
  });

  const allowedSubcategories = isProductCategory(selectedCategory.name) ? PRODUCT_SUBCATEGORIES[selectedCategory.name] : null;
  const options = Array.from(optionMap.values()).filter((item) => !allowedSubcategories || allowedSubcategories.includes(item.value as never));
  const preferredOrder = allowedSubcategories ? [...allowedSubcategories] : [];

  return options.sort((a, b) => {
    const aIndex = preferredOrder.findIndex((item) => subcategoryKey(item) === subcategoryKey(a.value));
    const bIndex = preferredOrder.findIndex((item) => subcategoryKey(item) === subcategoryKey(b.value));
    if (aIndex !== -1 || bIndex !== -1) return (aIndex === -1 ? Number.MAX_SAFE_INTEGER : aIndex) - (bIndex === -1 ? Number.MAX_SAFE_INTEGER : bIndex);
    return a.label.localeCompare(b.label);
  });
}

function filteredProducts(input: {
  products: BrowserProduct[];
  selectedCategory: ReceptionistCategory | null;
  subcategory: string;
  showCultivationFilter: boolean;
  cultivationType: string;
}) {
  const { products, selectedCategory, subcategory, showCultivationFilter, cultivationType } = input;
  if (!selectedCategory || !subcategory || (showCultivationFilter && !cultivationType)) return [];
  const selectedSubcategory = subcategoryKey(subcategory);

  return products.filter((product) => {
    const matchesCategory = product.categorySlug === selectedCategory.slug || normalize(product.categoryName) === normalize(selectedCategory.name);
    const matchesCultivation = !showCultivationFilter || cultivationKey(product.cultivationType) === cultivationKey(cultivationType);
    return matchesCategory && matchesCultivation && subcategoryKey(product.subcategory) === selectedSubcategory;
  }).sort((a, b) => a.name.localeCompare(b.name));
}

function isFlowerProduct(product: Pick<BrowserProduct, "categoryName" | "categorySlug">) {
  return product.categorySlug === "flower" || normalize(product.categoryName) === "flower";
}

function stockUnit(product: Pick<BrowserProduct, "categoryName" | "categorySlug">) {
  return product.categorySlug === "flower" || normalize(product.categoryName) === "flower" ? "g" : "units";
}

function needsLowStockAttention(product: BrowserProduct) {
  const quantity = Number(product.quantityAvailable ?? 0);
  const threshold = Number(product.lowStockThreshold ?? 0);
  if (quantity <= 0) return true;
  return threshold > 0 && quantity <= threshold;
}

function StockSquare({ product }: { product: BrowserProduct }) {
  const quantity = Number.isFinite(product.quantityAvailable) ? product.quantityAvailable : 0;
  const lowStock = needsLowStockAttention(product);
  const flower = isFlowerProduct(product) && !product.managerProduct.package_size_grams;
  return (
    <div className={`grid shrink-0 place-items-center rounded-lg border text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.1)] ${flower ? "h-28 w-28" : "h-24 w-24"} ${lowStock ? "border-amber-200/50 bg-[linear-gradient(160deg,rgba(180,83,9,0.34),rgba(7,16,12,0.96))]" : "border-emerald-300/35 bg-[linear-gradient(160deg,rgba(16,185,129,0.24),rgba(7,16,12,0.96))]"}`}>
      <span className="px-2">
        <span className="block text-[0.62rem] font-black uppercase leading-tight tracking-[0.08em] text-white/64">Stock Available</span>
        {flower ? (
          <span className="mt-1 block text-white">
            <span className="block max-w-24 truncate text-[clamp(2rem,7vw,2.55rem)] font-black leading-none tabular-nums">{quantity}</span>
            <span className="mt-1 block text-[0.63rem] font-black uppercase leading-[0.95rem] text-emerald-200">Estimated grams</span>
          </span>
        ) : (
          <>
            <span className="mt-1 block max-w-[5.25rem] truncate text-[clamp(1.55rem,7vw,2.05rem)] font-black leading-none text-white tabular-nums">{quantity}</span>
            <span className="mt-1 block text-xs font-extrabold leading-none text-emerald-200">{product.managerProduct.package_size_grams ? "packages" : stockUnit(product)}</span>
          </>
        )}
      </span>
    </div>
  );
}

function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-white/14 bg-white/[0.04] p-8 text-center">
      <p className="text-2xl font-extrabold">{title}</p>
      <p className="mt-2 text-white/62">{body}</p>
    </div>
  );
}

function InventoryListProductCell({ product, premium = false }: { product: BrowserProduct; premium?: boolean }) {
  const preRollImage = getPreRollCultivationCardImage(product);
  const image = preRollImage ?? getProductImage(product);

  return (
    <div className={`flex items-center gap-3 ${premium ? "min-w-0" : "min-w-[180px]"}`}>
      <div className={`grid size-12 shrink-0 place-items-center overflow-hidden rounded-lg border bg-black/30 ${premium ? "border-emerald-300/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]" : "border-white/15"}`}>
        {/* Product images can be Supabase URLs or local placeholders. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={image}
          alt=""
          className={`size-full ${preRollImage ? "object-cover" : "object-contain p-1"}`}
          onError={(event) => {
            const fallback = getProductImage({ category: product.categoryName, subcategory: product.subcategory });
            if (event.currentTarget.src !== new URL(fallback, window.location.href).href) event.currentTarget.src = fallback;
          }}
        />
      </div>
      <span className={`min-w-0 leading-snug ${premium ? "break-words font-semibold text-white" : "font-bold"}`}>{product.name}</span>
    </div>
  );
}

const categoryBadgeTones: Record<string, string> = {
  Flower: "border-emerald-300/35 bg-emerald-700/45 text-emerald-100",
  "Pre-Rolls": "border-violet-300/35 bg-violet-800/45 text-violet-100",
  Edibles: "border-orange-300/35 bg-orange-800/45 text-orange-100",
  Accessories: "border-sky-300/35 bg-sky-800/45 text-sky-100",
  Concentrates: "border-amber-300/35 bg-amber-800/45 text-amber-100",
  "Vape Cartridges": "border-teal-300/35 bg-teal-800/45 text-teal-100",
  "Disposable Vapes": "border-teal-300/35 bg-teal-800/45 text-teal-100"
};

function ManageInventoryListTable({ products, locations, onManage, highlightedProductId }: {
  products: BrowserProduct[];
  locations: Record<string, StockLocation>;
  onManage: (id: string) => void;
  highlightedProductId?: string | null;
}) {
  const cell = "border-b border-r border-emerald-200/10 px-3 py-2 align-middle last:border-r-0";
  return <div className="max-h-[70vh] w-full overflow-auto rounded-2xl border border-emerald-300/35 bg-[#071b12]/80 shadow-[0_12px_32px_rgba(0,0,0,0.3)] backdrop-blur-lg">
    <table aria-label="Manage inventory list" className="w-full min-w-[900px] table-fixed border-separate border-spacing-0 text-left text-sm text-white/90">
      <colgroup>{["w-[32%]", "w-[11%]", "w-[11%]", "w-[7%]", "w-[9%]", "w-[8%]", "w-[10%]", "w-[12%]"].map((width, index) => <col key={index} className={width} />)}</colgroup>
      <thead className="sticky top-0 z-10 bg-[linear-gradient(180deg,#0d492e,#06291b)] text-emerald-50 shadow-[0_3px_12px_rgba(0,0,0,0.22)]">
        <tr>{["Product", "Category", "Packaging", "Bank", "Floor", "Total", "Price", "Actions"].map(label =>
          <th key={label} scope="col" className={`border-b-2 border-r border-emerald-300/25 border-b-emerald-400/60 px-3 py-3.5 text-xs font-extrabold uppercase tracking-[0.06em] last:border-r-0 ${["Bank", "Floor"].includes(label) ? "text-center" : ["Total", "Price"].includes(label) ? "text-right" : "text-left"}`}>{label}</th>)}</tr>
      </thead>
      <tbody>{products.map(product => {
        const stock = locations[product.id] ?? { bank: 0, floor: 0, reserved: 0, total: 0 };
        const totalStatus = stock.total <= 0 ? "Out of stock" : needsLowStockAttention(product) ? "Low stock" : "Healthy stock";
        const totalTone = totalStatus === "Out of stock" ? "text-red-200" : totalStatus === "Low stock" ? "text-amber-200" : "text-lime-200";
        const packaging = product.managerProduct.package_size_grams != null
          ? packagingStickerLabel(product.categoryName, product.managerProduct.package_size_grams)
          : product.categoryName === "Flower" ? "Loose grams" : null;
        const categoryLabel = ["Vape Cartridges", "Disposable Vapes"].includes(product.categoryName) ? "Vape" : product.categoryName;
        return <tr key={product.id} id={`inventory-product-${product.id}`} className={`odd:bg-[#0a1d13]/90 even:bg-[#10271a]/90 transition-colors duration-150 hover:bg-[#17402a]/95 ${highlightedProductId === product.id ? "outline outline-2 outline-lime-300" : ""}`}>
          <td className={cell}><InventoryListProductCell product={product} premium /></td>
          <td className={cell}><span className={`inline-flex max-w-full rounded-full border px-2.5 py-1 text-xs font-semibold ${categoryBadgeTones[product.categoryName] ?? "border-slate-300/25 bg-slate-700/40 text-slate-100"}`}>{categoryLabel}</span></td>
          <td className={cell}>{packaging ? <span className="inline-flex max-w-full rounded-full border border-lime-300/40 bg-[linear-gradient(135deg,rgba(109,155,41,0.38),rgba(32,79,29,0.62))] px-2.5 py-1 text-xs font-bold text-lime-100">{packaging}</span> : <span className="text-white/45">—</span>}</td>
          <td className={`${cell} text-center tabular-nums`}><span className={`inline-flex size-10 items-center justify-center rounded-lg border text-sm font-extrabold ${stock.bank ? "border-red-400/45 bg-red-600/65 text-white" : "border-white/10 bg-white/5 text-white/50"}`}>{stock.bank}</span></td>
          <td className={`${cell} text-center tabular-nums`}><span className={`inline-flex size-10 items-center justify-center rounded-lg border text-sm font-extrabold ${stock.floor ? "border-emerald-400/45 bg-emerald-600/65 text-white" : "border-white/10 bg-white/5 text-white/50"}`}>{stock.floor}</span></td>
          <td className={`${cell} text-right tabular-nums`}><strong className={`block text-base font-extrabold ${totalTone}`}>{stock.total}</strong><span className={`block text-[10px] font-semibold leading-tight ${totalTone}`}>{totalStatus}</span></td>
          <td className={`${cell} whitespace-nowrap text-right font-semibold tabular-nums text-lime-200`}><Money value={product.sellingPrice} /></td>
          <td className={`${cell} min-w-[150px] px-2 text-center`}><button type="button" onClick={() => onManage(product.id)} className="inline-flex min-h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-300/55 bg-emerald-600 px-2 py-1.5 text-xs font-bold text-white transition hover:bg-emerald-500 focus-visible:ring-2 focus-visible:ring-emerald-200"><Settings2 size={15} aria-hidden="true" />Manage Product</button></td>
        </tr>;
      })}</tbody>
    </table>
  </div>;
}

function StockSection({ view, products, locations, latestCounts, onOpen, onCountSaved, highlightedProductId, demoCount }: {
  view: "stock-taking" | "bank-floor";
  products: BrowserProduct[];
  locations: Record<string, StockLocation>;
  latestCounts: Record<string, LatestStockCount>;
  onOpen: (selection: StockDialogSelection) => void;
  onCountSaved: (message: string) => void;
  highlightedProductId?: string | null;
  demoCount?: (input: { productId: string; location: "bank" | "floor"; count: number; reason: string }) => void;
}) {
  const isCount = view === "stock-taking";
  const [tally, setTally] = useState<{ productId: string; location: "bank" | "floor"; value: string } | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [tallyError, setTallyError] = useState("");
  const tallyProduct = tally ? products.find(product => product.id === tally.productId) : null;
  const tallyNumber = tally ? Number(tally.value) : 0;
  const tallyIsLoose = tallyProduct?.categoryName === "Flower" && tallyProduct.managerProduct.package_size_grams == null;
  const tallyValid = tally !== null && tally.value.trim() !== "" && Number.isFinite(tallyNumber) && tallyNumber >= 0 && tallyNumber <= 1_000_000 && (tallyIsLoose || Number.isInteger(tallyNumber));
  function startCount(productId: string, location: "bank" | "floor") {
    setTally({ productId, location, value: "0" }); setReviewing(false); setTallyError("");
  }
  function changeTally(value: string) {
    if (value !== "" && !/^\d*(?:\.\d{0,2})?$/.test(value)) return;
    if (!tallyIsLoose && value.includes(".")) return;
    setTally(current => current ? { ...current, value } : null);
    setTallyError("");
  }
  function adjustTally(change: number) {
    setTally(current => current ? {
      ...current,
      value: String(Math.max(0, Math.min(1_000_000, Number((Number(current.value || 0) + change).toFixed(2)))))
    } : null);
    setTallyError("");
  }
  const totals = products.reduce((sum, product) => {
    const stock = locations[product.id];
    return {
      bank: sum.bank + (stock?.bank ?? 0),
      floor: sum.floor + (stock?.floor ?? 0),
      reserved: sum.reserved + (stock?.reserved ?? 0),
      total: sum.total + (stock?.total ?? 0)
    };
  }, { bank: 0, floor: 0, reserved: 0, total: 0 });
  const open = (productId: string, mode: StockDialogSelection["mode"], location: StockDialogSelection["location"] = "bank") =>
    onOpen({ productId, mode, location });

  return (
    <section aria-label={isCount ? "Physical stock taking" : "Bank and Floor inventory"} className="mt-4">
      <h2 className="text-xl font-extrabold">{isCount ? "Stock Taking" : "Bank & Floor"}</h2>
      <p className="mt-1 text-sm text-white/65">{isCount
        ? "Count physical stock in Bank or Floor. Review shortages and overages before saving an adjustment. Floor counts include stock reserved for online orders."
        : "Review stored and display stock, transfer available quantities, and inspect movement history for each product."}</p>
      {!isCount && <div className="mt-4 grid gap-3 sm:grid-cols-4 md:gap-2 min-[1200px]:gap-3">
        {([ ["Bank", totals.bank], ["Floor available", totals.floor], ["Reserved", totals.reserved], ["Combined total", totals.total] ] as const).map(([label, value]) => (
          <div key={label} className="min-w-0 rounded-xl border border-emerald-300/25 bg-[#0b1a11]/90 p-3 md:p-2.5 min-[1200px]:p-3">
            <p className="text-xs font-semibold text-white/60">{label}</p>
            <p className="mt-1 break-words text-xl font-extrabold text-lime-200 tabular-nums md:text-lg min-[1200px]:text-xl">{value}</p>
          </div>
        ))}
      </div>}
      <div className={isCount ? "mt-4 w-full overflow-x-auto rounded-2xl border border-emerald-300/35 bg-[#071b12]/95 shadow-[0_14px_36px_rgba(0,0,0,0.3)] backdrop-blur-lg" : "mt-4 overflow-x-auto rounded-xl border border-white/20 bg-[#071b12]/90 shadow-[0_14px_36px_rgba(0,0,0,0.3)] backdrop-blur-lg"}>
        <table aria-label={isCount ? "Stock taking inventory" : undefined} className={isCount ? "block w-full text-left text-sm text-white/90 xl:table xl:table-fixed xl:border-separate xl:border-spacing-0" : "w-full min-w-[1100px] text-left text-sm"}>
          {isCount && <colgroup className="hidden xl:table-column-group">{["w-[20%]", "w-[7%]", "w-[10%]", "w-[8%]", "w-[7%]", "w-[27%]", "w-[9%]", "w-[12%]"].map((width, index) => <col key={index} className={width} />)}</colgroup>}
          <thead className={isCount ? "hidden bg-[linear-gradient(180deg,#0d492e,#06291b)] text-emerald-50 xl:table-header-group" : "bg-emerald-950/80"}><tr>{(isCount ? ["Product", "Bank", "Floor Available", "Reserved", "Total", "Counted Quantity", "Difference", "Last Counted"] : ["Product", "Bank", "Floor available", "Reserved", "Total", "Actions"]).map(label => <th key={label} scope="col" className={isCount ? "border-b-2 border-r border-emerald-300/25 border-b-emerald-400/60 px-3 py-3.5 text-xs font-extrabold uppercase tracking-[0.04em] last:border-r-0" : "p-3"}>{label}</th>)}</tr></thead>
          <tbody className={isCount ? "grid gap-3 p-3 xl:table-row-group xl:p-0" : undefined}>{products.map(product => {
            const stock = locations[product.id] ?? { bank: 0, floor: 0, reserved: 0, total: 0 };
            const cell = isCount ? "min-w-0 p-1 align-middle xl:border-b xl:border-r xl:border-emerald-200/10 xl:px-3 xl:py-3 xl:last:border-r-0" : "p-3";
            const lastCount = latestCounts[product.id];
            const activeCount = isCount && tally?.productId === product.id;
            const expected = tally?.location === "bank" ? stock.bank : stock.floor + stock.reserved;
            const difference = activeCount && tally.value.trim() !== "" ? Number((Number(tally.value) - expected).toFixed(2)) : null;
            return <tr key={product.id} id={`inventory-product-${product.id}`} className={`${isCount ? "grid grid-cols-4 gap-2 rounded-xl border border-emerald-300/25 p-3 transition-colors odd:bg-[#0a1d13] even:bg-[#10291b] hover:bg-[#17432d] xl:table-row xl:rounded-none xl:border-0 xl:p-0" : "border-t border-white/15 odd:bg-[#0b2218]/95 even:bg-[#123222]/95 transition-colors hover:bg-[#1a4930]"} ${highlightedProductId === product.id ? "outline outline-2 outline-lime-300" : ""}`}>
              <td className={`${cell} ${isCount ? "col-span-4 xl:table-cell" : ""}`}><InventoryListProductCell product={product} premium={isCount} /></td>
              <td className={`${cell} tabular-nums`}>{isCount && <span className="mb-1 block text-[11px] font-bold uppercase text-emerald-100/65 xl:hidden">Bank</span>}{isCount ? <span className={`inline-flex min-w-8 justify-center rounded-md border px-2 py-1 font-semibold ${stock.bank ? "border-emerald-300/25 bg-emerald-300/10 text-emerald-50" : "border-white/10 bg-white/5 text-white/50"}`}>{stock.bank}</span> : stock.bank}</td>
              <td className={`${cell} tabular-nums ${isCount && !stock.floor ? "text-white/50" : ""}`}>{isCount && <span className="mb-1 block text-[11px] font-bold uppercase text-emerald-100/65 xl:hidden">Floor</span>}{stock.floor}</td>
              <td className={`${cell} tabular-nums`}>{isCount && <span className="mb-1 block text-[11px] font-bold uppercase text-emerald-100/65 xl:hidden">Reserved</span>}{isCount && stock.reserved ? <span className="inline-flex rounded-md border border-amber-300/30 bg-amber-500/15 px-2 py-1 font-semibold text-amber-200">{stock.reserved}</span> : <span className={isCount ? "text-white/50" : ""}>{stock.reserved}</span>}</td>
              <td className={`${cell} font-bold tabular-nums ${isCount ? stock.total ? "text-base text-lime-200" : "text-base text-white/50" : ""}`}>{isCount && <span className="mb-1 block text-[11px] font-bold uppercase text-emerald-100/65 xl:hidden">Total</span>}{stock.total}</td>
              <td className={`${cell} ${isCount ? "col-span-3 xl:table-cell" : ""} ${activeCount ? "text-right" : ""}`}>{isCount && <span className="mb-1 block text-[11px] font-bold uppercase text-emerald-100/65 xl:hidden">Counted Quantity</span>}<div className={`flex flex-wrap items-center gap-2 ${activeCount ? "justify-end" : ""}`}>{isCount ? <>
                {(["bank", "floor"] as const).filter(location => tally?.productId !== product.id || tally.location === location).map(location => tally?.productId === product.id && tally.location === location ? <div key={location} className="flex flex-col items-center gap-1 rounded-xl border border-emerald-300/45 bg-[#103a27] p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-md animate-in fade-in duration-200" aria-label={`${location === "bank" ? "Bank" : "Floor"} tally for ${product.name}`}>
                  <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-extrabold ${location === "bank" ? "bg-emerald-500/20 text-emerald-200" : "bg-teal-500/20 text-teal-200"}`}>{location === "bank" ? <Warehouse size={12} aria-hidden="true" /> : <PackageSearch size={12} aria-hidden="true" />}Counting {location === "bank" ? "Bank" : "Floor"}</span>
                  <div className="flex items-center gap-1"><button type="button" aria-label={`Decrease ${location} count for ${product.name}`} onClick={() => adjustTally(-1)} className="grid size-8 place-items-center rounded-lg border border-red-400/60 bg-red-600 text-lg font-bold text-white transition-colors hover:bg-red-500 active:bg-red-700 focus-visible:ring-2 focus-visible:ring-red-200">−</button>
                  <input aria-label={`${location === "bank" ? "Bank" : "Floor"} physical count for ${product.name}`} inputMode="decimal" type="text" value={tally.value} onChange={event => changeTally(event.target.value)} className="h-8 w-14 rounded-lg border border-emerald-300/30 bg-[#092819] text-center text-base font-extrabold tabular-nums text-white outline-none focus:border-lime-300" />
                  <button type="button" aria-label={`Increase ${location} count for ${product.name}`} onClick={() => adjustTally(1)} className="grid size-8 place-items-center rounded-lg bg-[#1b5035] text-lg font-bold hover:bg-emerald-600">+</button>
                  <button type="button" aria-label={`Review ${location} count for ${product.name}`} disabled={!tallyValid} onClick={() => { if (tallyIsLoose && !Number.isInteger(tallyNumber)) { setTallyError("Fractional gram counts need a stock ledger migration before they can be saved."); return; } setReviewing(true); }} className="grid size-8 place-items-center rounded-lg border border-lime-300/50 bg-emerald-600 text-lg font-black text-lime-100 hover:bg-emerald-500 disabled:opacity-40">✓</button>
                  <button type="button" onClick={() => { setTally(null); setTallyError(""); }} className="px-1 text-xs text-emerald-100/70 underline hover:text-white">Cancel</button></div>
                </div> : <button key={location} type="button" onClick={() => startCount(product.id, location)} className={`inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold text-white transition focus-visible:ring-2 focus-visible:ring-emerald-200 ${location === "bank" ? "border-emerald-400/50 bg-emerald-600 hover:bg-emerald-500" : "border-emerald-300/45 bg-[#103d29] hover:bg-[#17553a]"}`}>{location === "bank" ? <Warehouse size={14} aria-hidden="true" /> : <PackageSearch size={14} aria-hidden="true" />}Count {location === "bank" ? "Bank" : "Floor"}</button>)}
                {tally?.productId === product.id && tallyError && <span role="alert" className="w-full text-xs text-amber-200">{tallyError}</span>}
              </> : <>
                <button type="button" disabled={stock.bank < 1} onClick={() => open(product.id, "transfer", "bank")} className="rounded-lg border border-emerald-400/60 bg-[#059669] px-3 py-2 font-bold text-white transition hover:bg-[#10b981] disabled:cursor-not-allowed disabled:border-emerald-900/70 disabled:bg-[#174b38] disabled:text-white/50">Bank → Floor</button>
                <button type="button" disabled={stock.floor < 1} onClick={() => open(product.id, "transfer", "floor")} className="rounded-lg border border-teal-400/60 bg-[#0D9488] px-3 py-2 font-bold text-white transition hover:bg-[#14b8a6] disabled:cursor-not-allowed disabled:border-teal-900/70 disabled:bg-[#17504c] disabled:text-white/50">Floor → Bank</button>
              </>}
                {!isCount && <button type="button" onClick={() => open(product.id, "history")} className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-red-400/45 bg-[#991B1B] px-3 py-2 font-bold text-white transition hover:bg-[#b32626]"><History size={14} aria-hidden="true" />Movement History</button>}
              </div></td>
              {isCount && <td className={`${cell} text-center tabular-nums xl:table-cell`} aria-label={`Difference for ${product.name}`}><span className="mb-1 block text-[11px] font-bold uppercase text-emerald-100/65 xl:hidden">Difference</span><span className={`inline-flex min-w-10 justify-center rounded-md border px-2 py-1 font-bold ${difference === null ? "border-white/15 bg-white/5 text-slate-400" : difference < 0 ? "border-red-400/35 bg-red-500/15 text-red-200" : difference > 0 ? "border-amber-300/40 bg-amber-400/15 text-amber-200" : "border-emerald-300/35 bg-emerald-400/15 text-emerald-200"}`}>{difference === null ? "—" : difference > 0 ? `+${difference}` : difference}</span></td>}
              {isCount && <td className={`${cell} col-span-4 xl:table-cell`}><span className="mb-1 block text-[11px] font-bold uppercase text-emerald-100/65 xl:hidden">Last Counted</span>{lastCount ? <div className="min-w-0"><time className="block font-semibold text-white" dateTime={lastCount.completed_at}>{new Intl.DateTimeFormat("en-ZA", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Africa/Johannesburg" }).format(new Date(lastCount.completed_at))}</time><span className="mt-1 block break-words text-xs text-emerald-100/75">{lastCount.location === "bank" ? "Bank" : "Floor"} · Counted by {lastCount.actor_name_snapshot}</span></div> : <span className="inline-flex rounded-full border border-amber-300/35 bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-200">Never Counted</span>}</td>}
            </tr>;
          })}</tbody>
        </table>
        {products.length === 0 && <p className="p-6 text-sm text-white/65">No products match these filters.</p>}
      </div>
      {reviewing && tally && tallyProduct && <StockCountReviewDialog key={`${tally.productId}-${tally.location}`} product={tallyProduct.managerProduct} stock={locations[tally.productId] ?? { bank: 0, floor: 0, reserved: 0, total: 0 }} location={tally.location} count={tallyNumber} demoCount={demoCount} onBack={() => setReviewing(false)} onComplete={message => { setReviewing(false); setTally(null); onCountSaved(message); }} />}
    </section>
  );
}

const allowedProductImageTypes = new Set(["image/png", "image/jpeg", "image/webp"]);
const maxProductImageBytes = 6 * 1024 * 1024;

function ManagerInventoryCard({ product, onEdit, onPackage, packageEnabled, visibilityAction, archiveAction, onProductArchived, onVisibilityChanged, popup = false, highlighted = false }: {
  product: BrowserProduct;
  onEdit: (id: string) => void;
  onPackage: (id: string) => void;
  packageEnabled: boolean;
  visibilityAction: ManagerFormAction;
  archiveAction: ManagerFormAction;
  onProductArchived: (id: string, message: string) => void;
  onVisibilityChanged: (id: string, visible: boolean, message: string) => void;
  popup?: boolean;
  highlighted?: boolean;
}) {
  const preRollCultivationImage = getPreRollCultivationCardImage(product);
  const productImage = preRollCultivationImage ?? getProductImage(product);
  const isVisibleOnPos = product.managerProduct.is_visible_on_pos !== false;
  const flower = isFlowerProduct(product);
  return <article id={popup ? undefined : `inventory-product-${product.id}`} className={`group flex w-full flex-col rounded-xl border-2 border-white/58 bg-[linear-gradient(145deg,#101714_0%,#07100c_48%,#030806_100%)] p-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] ${popup ? "h-auto min-h-0" : "h-full min-h-[372px]"} ${highlighted ? "ring-2 ring-lime-300 ring-offset-2 ring-offset-[#07100c]" : ""}`}>
    <button type="button" onClick={() => onEdit(product.id)} className="relative mb-2 grid aspect-[16/9] place-items-center overflow-hidden rounded-lg bg-black/20 text-left" aria-label={`Edit ${product.name}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={productImage} alt={`${product.name} product image`} className={`absolute inset-0 size-full drop-shadow-[0_14px_24px_rgba(0,0,0,0.55)] transition group-hover:scale-105 ${preRollCultivationImage ? "object-cover" : "object-contain p-2"}`} onError={(event) => { const fallback = getProductImage({ category: product.categoryName, subcategory: product.subcategory }); if (event.currentTarget.src !== new URL(fallback, window.location.href).href) event.currentTarget.src = fallback; }} />
      <PackagingSticker category={product.categoryName} weight={product.managerProduct.package_size_grams} />
      <span className="absolute right-2 top-2 grid size-8 place-items-center rounded-full border border-white/80 bg-black/35 text-white"><SquarePen size={15} /></span>
      <span className="absolute bottom-2 left-2 rounded-md bg-emerald-500/75 px-2 py-1 text-xs font-bold">{product.categoryName}</span>
      {!isVisibleOnPos && <span className="absolute bottom-2 right-2 rounded-md border border-amber-200/35 bg-amber-500/20 px-2 py-1 text-[0.62rem] font-extrabold leading-5 text-amber-100">Hidden from POS</span>}
    </button>
    <div className="min-w-0">
      <p className="line-clamp-2 text-base font-extrabold leading-snug">{product.name}</p>
      {brandTitle(product) && <p className="mt-1 truncate text-xs font-semibold text-white/60">{brandTitle(product)}</p>}
      <ProductBadges product={product} className="mt-2 grid min-h-7 grid-cols-2 gap-2" />
    </div>
    <div className="mt-2 flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-black/20 p-2">
      <div className="min-w-0">
        <p className="text-[0.65rem] font-bold uppercase tracking-[0.08em] text-white/46">Price</p>
        <p className="mt-1 flex flex-wrap items-end gap-1 text-xl font-extrabold leading-none text-emerald-400"><Money value={product.sellingPrice} />{flower && !product.managerProduct.package_size_grams && <span className="text-sm font-black leading-none text-emerald-200">/gram</span>}</p>
      </div>
      <StockSquare product={product} />
    </div>
    <InventoryProductActions product={product.managerProduct} onEdit={onEdit} onPackage={onPackage} packageEnabled={packageEnabled}
      visibilityAction={visibilityAction} archiveAction={archiveAction} onProductArchived={onProductArchived} onVisibilityChanged={onVisibilityChanged} />
  </article>;
}

function ManageInventoryProductPopup({ product, stock, packageEnabled, onClose, onEdit, onPackage, visibilityAction, archiveAction, onProductArchived, onVisibilityChanged }: {
  product: BrowserProduct;
  stock: StockLocation;
  packageEnabled: boolean;
  onClose: () => void;
  onEdit: (id: string) => void;
  onPackage: (id: string) => void;
  visibilityAction: ManagerFormAction;
  archiveAction: ManagerFormAction;
  onProductArchived: (id: string, message: string) => void;
  onVisibilityChanged: (id: string, visible: boolean, message: string) => void;
}) {
  const packCount = product.managerProduct.facet_values?.packageCount;
  const packaging = product.categoryName === "Flower"
    ? product.managerProduct.package_size_grams != null ? `${product.managerProduct.package_size_grams}g package` : "Loose grams"
    : packCount ? `${packCount} per pack` : product.categoryName === "Pre-Rolls" ? "Individual pre-rolls" : "Individual units";
  return <div role="dialog" aria-modal="true" aria-label={`Manage Product: ${product.name}`} className="fixed inset-0 z-40 grid place-items-center overflow-y-auto bg-black/80 p-4 backdrop-blur-sm">
    <div className="max-h-[92vh] w-full max-w-[390px] overflow-y-auto rounded-2xl border border-emerald-300/40 bg-[#071a10] p-3 text-white shadow-[0_24px_70px_rgba(0,0,0,0.65)]">
      <header className="mb-3 flex items-center justify-between gap-3 px-1"><h2 className="text-lg font-extrabold">Manage Product</h2><button type="button" onClick={onClose} aria-label="Close Manage Product" className="grid size-9 place-items-center rounded-lg border border-emerald-300/30 bg-[#123322] text-white/80 transition hover:bg-emerald-700/45 hover:text-white"><X size={18} aria-hidden="true" /></button></header>
      <ManagerInventoryCard product={product} popup packageEnabled={packageEnabled} onEdit={onEdit} onPackage={onPackage}
        visibilityAction={visibilityAction} archiveAction={archiveAction}
        onProductArchived={onProductArchived} onVisibilityChanged={onVisibilityChanged} />
      <div className="mt-3 rounded-xl border border-emerald-300/25 bg-[#10291b] p-3 text-xs text-emerald-100/80">
        <p className="mb-2 break-words">Packaging: <strong className="text-white">{packaging}</strong></p>
        <div className="grid grid-cols-3 gap-2 text-center">{([ ["Bank", stock.bank], ["Floor", stock.floor], ["Total", stock.total] ] as const).map(([label, value]) => <div key={label}><span className="block text-emerald-100/65">{label}</span><strong className="block text-sm text-lime-200 tabular-nums">{value}</strong></div>)}</div>
      </div>
    </div>
  </div>;
}

function EditProductModal({
  product,
  action,
  onClose,
  onSaved
}: {
  product: BrowserProduct | null;
  action: ManagerFormAction;
  onClose: () => void;
  onSaved: (product: ManagerInventoryProduct) => void;
}) {
  const [state, formAction, pending] = useActionState(action, initialState);
  const [name, setName] = useState(product?.managerProduct.product_name ?? "");
  const [price, setPrice] = useState(product ? Number(product.managerProduct.price).toFixed(2) : "");
  const [subcategory, setSubcategory] = useState(product?.managerProduct.subcategory ?? "");
  const [cultivationType, setCultivationType] = useState(product?.managerProduct.cultivation_type ?? "");
  const [ediblePackageCount, setEdiblePackageCount] = useState(product ? packageCount(product.managerProduct) : "");
  const [thcPerUnitMg, setThcPerUnitMg] = useState(product?.managerProduct.thc_per_unit_mg?.toString() ?? "");
  const [thcPerPacketMg, setThcPerPacketMg] = useState(product?.managerProduct.thc_per_packet_mg?.toString() ?? "");
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState("");
  const [imageError, setImageError] = useState("");
  const [removeExistingImage, setRemoveExistingImage] = useState(false);
  const handledStateRef = useRef<typeof state | null>(null);
  const currentImageUrl = removeExistingImage ? null : imagePreviewUrl || product?.managerProduct.image_url || null;

  function clearSelectedPicture({ removeSaved = false }: { removeSaved?: boolean } = {}) {
    setImageError("");
    setImagePreviewUrl((current) => {
      if (current) URL.revokeObjectURL(current);
      return "";
    });
    setRemoveExistingImage(removeSaved);
    if (imageInputRef.current) imageInputRef.current.value = "";
  }

  function selectProductImage(file: File | null) {
    setImageError("");
    if (!file) {
      clearSelectedPicture();
      return;
    }
    if (!allowedProductImageTypes.has(file.type)) {
      clearSelectedPicture();
      setImageError("Choose a PNG, JPG, JPEG, or WebP image.");
      return;
    }
    if (file.size > maxProductImageBytes) {
      clearSelectedPicture();
      setImageError("Image must be 6MB or smaller.");
      return;
    }
    setImagePreviewUrl((current) => {
      if (current) URL.revokeObjectURL(current);
      return URL.createObjectURL(file);
    });
    setRemoveExistingImage(false);
  }

  useEffect(() => {
    return () => {
      if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    };
  }, [imagePreviewUrl]);

  useEffect(() => {
    if (!state.ok || !product) return;
    if (handledStateRef.current === state) return;
    handledStateRef.current = state;
    const timeoutId = window.setTimeout(() => {
      onSaved({
        ...product.managerProduct,
        product_name: name.trim(),
        brand: name.trim(),
        subcategory,
        cultivation_type: categoryAllowsCultivationType(product.managerProduct.category) ? cultivationType : null,
        thc_per_unit_mg: product.managerProduct.category === "Edibles" ? Number(thcPerUnitMg) : null,
        thc_per_packet_mg: product.managerProduct.category === "Edibles" ? Number(thcPerPacketMg) : null,
        facet_values: product.managerProduct.category === "Edibles" ? { ...(product.managerProduct.facet_values ?? {}), packageCount: ediblePackageCount } : product.managerProduct.facet_values,
        price: Number(price),
        image_bucket: state.imageBucket !== undefined ? state.imageBucket : product.managerProduct.image_bucket,
        image_path: state.imagePath !== undefined ? state.imagePath : product.managerProduct.image_path,
        image_url: state.imageUrl !== undefined ? state.imageUrl : product.managerProduct.image_url,
        updated_at: new Date().toISOString()
      });
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, [cultivationType, ediblePackageCount, name, onSaved, price, product, state, state.imageBucket, state.imagePath, state.imageUrl, state.ok, subcategory, thcPerPacketMg, thcPerUnitMg]);

  if (!product) return null;

  const category = product.managerProduct.category;
  const subcategories = isProductCategory(category) ? PRODUCT_SUBCATEGORIES[category] : [product.subcategory];
  const showCultivation = categoryAllowsCultivationType(category);
  const showEdible = category === "Edibles";
  const showStrain = category === "Flower" || category === "Pre-Rolls" || category === "Vape Cartridges" || category === "Disposable Vapes";

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 px-4 py-6 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="manager-edit-product-title">
      <form action={formAction} encType="multipart/form-data" className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-[8px] border border-lime-400/25 bg-[#08100d] p-5 text-white shadow-[0_28px_90px_rgba(0,0,0,0.6)]">
        <input type="hidden" name="productId" value={product.id} />
        <input type="hidden" name="category" value={category} />
        <input type="hidden" name="productStatus" value={product.managerProduct.product_status} />
        <input type="hidden" name="removeProductImage" value={removeExistingImage ? "1" : ""} />
        <header className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-lime-300">Inventory Product</p>
            <h2 id="manager-edit-product-title" className="mt-2 text-3xl font-extrabold">Edit Product</h2>
            <p className="mt-2 flex items-center gap-2 text-sm text-white/65"><Info size={16} /> Stock additions stay on the Add Stock screen.</p>
          </div>
          <button type="button" onClick={onClose} className="grid size-10 place-items-center rounded-full border border-white/15 bg-black/25 text-white/80 transition hover:border-lime-300 hover:text-lime-300" aria-label="Close edit product modal">
            <X size={20} />
          </button>
        </header>

        <div className="mt-5 space-y-5">
          <PendingNotice active={pending} text="Saving product..." />
          {!pending ? <Message state={state} /> : null}
          <div className="rounded-xl border border-lime-400/20 bg-lime-400/10 p-4">
            <p className="text-sm font-bold text-lime-200">Current Stock</p>
            <p className="mt-2 text-3xl font-extrabold">{formatStockQuantity(product.managerProduct.inventory_stock?.current_quantity, category)}</p>
          </div>

          <section className="rounded-xl border border-white/12 bg-black/22 p-4">
            <input ref={imageInputRef} name="productImage" type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(event) => selectProductImage(event.target.files?.[0] ?? null)} />
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="grid size-24 shrink-0 place-items-center overflow-hidden rounded-lg border border-white/15 bg-white/5">
                {currentImageUrl ? (
                  <>
                    {/* Product images can be Supabase URLs or local blob previews. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={currentImageUrl} alt={`${product.name} product preview`} className="size-full object-cover" />
                  </>
                ) : (
                  <ImagePlus className="text-lime-300" size={30} />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-extrabold">Product Picture <span className="font-semibold text-white/55">(optional)</span></p>
                <p className="mt-1 text-sm text-white/62">Upload a PNG, JPG, JPEG, or WebP image. Leave empty to keep the current image or default placeholder.</p>
                {imageError ? <p className="mt-2 rounded-lg border border-red-300/25 bg-red-500/10 px-3 py-2 text-xs font-bold text-red-100">{imageError}</p> : null}
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" onClick={() => imageInputRef.current?.click()} className="inline-flex h-10 items-center gap-2 rounded-lg border border-white/15 bg-black/25 px-3 text-xs font-bold text-white transition hover:border-lime-300/70 hover:text-lime-200">
                    <Upload size={15} />
                    {currentImageUrl ? "Change Picture" : "Add Picture"}
                  </button>
                  {currentImageUrl ? (
                    <button type="button" onClick={() => clearSelectedPicture({ removeSaved: !imagePreviewUrl && Boolean(product.managerProduct.image_url) })} className="inline-flex h-10 items-center gap-2 rounded-lg border border-red-300/30 bg-red-500/10 px-3 text-xs font-bold text-red-100 transition hover:border-red-200/70">
                      <Trash2 size={15} />
                      Remove Picture
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          </section>

          <Field label="Product name">
            <input name="productName" value={name} onChange={(event) => setName(event.target.value)} className="min-h-12 w-full rounded-xl border border-white/15 bg-black/35 px-4 text-white outline-none transition placeholder:text-white/35 focus:border-lime-300/70" required />
          </Field>

          <div className="grid gap-5 md:grid-cols-2">
            <Field label="Price">
              <ManualNumberInput name="price" mode="decimal" value={price} onChange={(event) => setPrice(event.target.value)} className="min-h-12 w-full rounded-xl border border-white/15 bg-black/35 px-4 text-white outline-none transition placeholder:text-white/35 focus:border-lime-300/70" required />
            </Field>
            {showStrain || category === "Accessories" || showEdible ? (
              <Field label={showEdible ? "Edible type" : category === "Accessories" ? "Accessory type" : "Strain type"}>
                <select name="subcategory" value={subcategory} onChange={(event) => setSubcategory(event.target.value)} className="min-h-12 w-full rounded-xl border border-white/15 bg-black/35 px-4 text-white outline-none transition focus:border-lime-300/70" required>
                  {subcategories.map((item) => <option key={item} value={item}>{displaySubcategory(item)}</option>)}
                </select>
              </Field>
            ) : <input type="hidden" name="subcategory" value={subcategory} />}
          </div>

          {showCultivation ? (
            <Field label="Cultivation type">
              <select name="cultivationType" value={cultivationType} onChange={(event) => setCultivationType(event.target.value)} className="min-h-12 w-full rounded-xl border border-white/15 bg-black/35 px-4 text-white outline-none transition focus:border-lime-300/70" required>
                {CULTIVATION_TYPES.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </Field>
          ) : <input type="hidden" name="cultivationType" value="" />}

          {showEdible ? (
            <div className="grid gap-5 md:grid-cols-3">
              <Field label="Package count"><ManualNumberInput name="packageCount" mode="integer" value={ediblePackageCount} onChange={(event) => setEdiblePackageCount(event.target.value)} className="min-h-12 w-full rounded-xl border border-white/15 bg-black/35 px-4 text-white outline-none transition placeholder:text-white/35 focus:border-lime-300/70" required /></Field>
              <Field label="THC per unit"><ManualNumberInput name="thcPerUnitMg" mode="decimal" value={thcPerUnitMg} onChange={(event) => setThcPerUnitMg(event.target.value)} className="min-h-12 w-full rounded-xl border border-white/15 bg-black/35 px-4 text-white outline-none transition placeholder:text-white/35 focus:border-lime-300/70" required /></Field>
              <Field label="THC per packet"><ManualNumberInput name="thcPerPacketMg" mode="decimal" value={thcPerPacketMg} onChange={(event) => setThcPerPacketMg(event.target.value)} className="min-h-12 w-full rounded-xl border border-white/15 bg-black/35 px-4 text-white outline-none transition placeholder:text-white/35 focus:border-lime-300/70" required /></Field>
            </div>
          ) : (
            <>
              <input type="hidden" name="packageCount" value="" />
              <input type="hidden" name="thcPerUnitMg" value="" />
              <input type="hidden" name="thcPerPacketMg" value="" />
            </>
          )}
        </div>

        <footer className="mt-6 flex flex-col gap-3 border-t border-white/10 pt-4 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} className="h-12 rounded-xl border border-white/15 px-6 font-bold text-white/80 transition hover:border-white/35">Cancel</button>
          <button disabled={pending} aria-busy={pending} className="inline-flex h-12 items-center justify-center gap-3 rounded-xl bg-lime-500 px-6 font-extrabold text-black transition hover:bg-lime-400 disabled:opacity-55">
            {pending ? <PendingSpinner /> : <Save size={20} />}
            {pending ? "Saving product..." : "Save Changes"}
          </button>
        </footer>
      </form>
    </div>
  );
}

export function ManagerInventoryBrowser({
  products,
  packagingConfigurations = [],
  locations = {},
  latestCounts = {},
  stockFeaturesEnabled = true,
  updateAction = updateProductCardAction,
  visibilityAction = updateProductPosVisibilityAction,
  archiveAction = archiveProductAction,
  backHref,
  storeName,
  historyHref = "/dashboard/manager/inventory/history",
  demo
}: {
  products: ManagerInventoryProduct[];
  packagingConfigurations?: import("@/lib/manager/packaging-configurations").PackagingConfiguration[];
  locations?: Record<string, StockLocation>;
  latestCounts?: Record<string, LatestStockCount>;
  stockFeaturesEnabled?: boolean;
  updateAction?: ManagerFormAction;
  visibilityAction?: ManagerFormAction;
  archiveAction?: ManagerFormAction;
  backHref: string;
  storeName: string;
  historyHref?: string | null;
  demo?: {
    onBack: () => void;
    onProductChanged: (product: ManagerInventoryProduct) => void;
    onProductArchived: (id: string) => void;
    barcode: { generate: () => string; save: (id: string, barcode: string, source: "manufacturer" | "internal") => { ok: boolean; message: string; barcode: string; barcodeSource: "manufacturer" | "internal" }; setActive: (id: string, active: boolean) => { ok: boolean; message: string } };
    packaging: { savePackage: (name: string, weightGrams: number) => import("@/lib/manager/packaging-configurations").PackagingConfiguration; convert: (input: { sourceProductId: string; targetPackageSize: number | null; packageCount: number; location: "bank" | "floor"; newVariantPrice: number | null }) => { ok: boolean; message: string; targetProductId: string; reference: string } };
    count: (input: { productId: string; location: "bank" | "floor"; count: number; reason: string }) => void;
    transfer: (input: { productId: string; location: "bank" | "floor"; quantity: number; reason: string }) => void;
    events: StockLocationEvent[];
    history: { initialFilters: StockTakeHistoryFilters; initialResult: StockTakeHistoryResult; options: StockTakeHistoryOptions; search: (filters: StockTakeHistoryFilters) => StockTakeHistoryResult; export: (format: "csv" | "xlsx" | "pdf", filters: StockTakeHistoryFilters) => void };
  };
}) {
  const [productionProducts, setProductionProducts] = useState(products);
  const localProducts = demo ? products : productionProducts;
  const [category, setCategory] = useState("");
  const [subcategory, setSubcategory] = useState("");
  const [cultivationType, setCultivationType] = useState("");
  const [inventoryView, setInventoryView] = useState<InventoryView>("manage");
  const [showDemoHistory, setShowDemoHistory] = useState(false);
  const storedDisplayMode = useSyncExternalStore(subscribeDisplayMode, getDisplayMode, () => "block");
  const [transientDisplayMode, setTransientDisplayMode] = useState<DisplayMode | null>(demo ? "block" : null);
  const displayMode = transientDisplayMode ?? storedDisplayMode;
  const [stockDialog, setStockDialog] = useState<StockDialogSelection | null>(null);
  const [packageProductId, setPackageProductId] = useState<string | null>(null);
  const [listManageProductId, setListManageProductId] = useState<string | null>(null);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [message, setMessage] = useState<POSMessage | null>(null);
  const [highlightedProductId, setHighlightedProductId] = useState<string | null>(null);
  const strainPanelRef = useRef<HTMLDivElement>(null);


  function selectDisplayMode(nextMode: DisplayMode) {
    if (demo) { setTransientDisplayMode(nextMode); return; }
    try {
      window.localStorage.setItem(inventoryDisplayModeKey, nextMode);
    } catch {
      setTransientDisplayMode(nextMode);
    }
    window.dispatchEvent(new Event(inventoryDisplayModeEvent));
  }

  const browserProducts = useMemo(() => localProducts.map(product => ({ ...toBrowserProduct(product), quantityAvailable: locations[product.id]?.floor ?? product.inventory_stock?.current_quantity ?? 0 })), [localProducts, locations]);
  const lowStockProducts = useMemo(() => browserProducts.filter(needsLowStockAttention).sort((a, b) => a.name.localeCompare(b.name)), [browserProducts]);
  const filterCountProducts = inventoryView === "low-stock" ? lowStockProducts : browserProducts;
  const categories = useMemo(() => deriveCategories(browserProducts), [browserProducts]);
  const visibleFilterCategories = useMemo(() => deriveCategories(filterCountProducts), [filterCountProducts]);
  const resolvedSelection = useMemo(() => resolveProductSelection({
    products: browserProducts,
    categories,
    current: { category, subcategory, cultivationType }
  }), [browserProducts, categories, category, cultivationType, subcategory]);
  const effectiveCategory = resolvedSelection?.category ?? category;
  const effectiveSubcategory = resolvedSelection?.subcategory ?? subcategory;
  const effectiveCultivationType = resolvedSelection?.cultivationType ?? cultivationType;
  const selectedCategory = useMemo(() => effectiveCategory ? categories.find((item) => item.slug === effectiveCategory || normalize(item.name) === normalize(effectiveCategory)) ?? null : null, [categories, effectiveCategory]);
  const showCultivationFilter = categoryUsesSecondaryFilter(selectedCategory);
  const subcategoryFilters = useMemo(() => subcategoryOptions(filterCountProducts, selectedCategory), [filterCountProducts, selectedCategory]);
  const cultivationFilters = useMemo(() => getCultivationOptions(filterCountProducts, selectedCategory, effectiveSubcategory), [filterCountProducts, effectiveSubcategory, selectedCategory]);
  const visibleSubcategoryFilters = useMemo(() => inventoryView === "low-stock" ? subcategoryFilters.filter((item) => item.count > 0) : subcategoryFilters, [inventoryView, subcategoryFilters]);
  const visibleCultivationFilters = useMemo(() => inventoryView === "low-stock" ? cultivationFilters.filter((item) => item.count > 0) : cultivationFilters, [cultivationFilters, inventoryView]);
  const categoryFilteredProducts = useMemo(() => filteredProducts({ products: browserProducts, selectedCategory, subcategory: effectiveSubcategory, showCultivationFilter, cultivationType: effectiveCultivationType }), [browserProducts, effectiveCultivationType, effectiveSubcategory, selectedCategory, showCultivationFilter]);
  const hasRequiredFilters = Boolean(selectedCategory && effectiveSubcategory && (!showCultivationFilter || effectiveCultivationType));
  const visibleProducts = useMemo(() => {
    if (inventoryView === "manage") return categoryFilteredProducts;
    if (inventoryView === "low-stock") return lowStockProducts;
    if (hasRequiredFilters) return categoryFilteredProducts;
    return selectedCategory
      ? browserProducts.filter(product => product.categorySlug === selectedCategory.slug).sort((a, b) => a.name.localeCompare(b.name))
      : [...browserProducts].sort((a, b) => a.name.localeCompare(b.name));
  }, [browserProducts, categoryFilteredProducts, hasRequiredFilters, inventoryView, lowStockProducts, selectedCategory]);
  const lowStockProductCount = lowStockProducts.length;
  const selectedProduct = useMemo(() => browserProducts.find((product) => product.id === selectedProductId) ?? null, [browserProducts, selectedProductId]);
  const packageProduct = useMemo(() => browserProducts.find((product) => product.id === packageProductId) ?? null, [browserProducts, packageProductId]);
  const listManageProduct = useMemo(() => browserProducts.find((product) => product.id === listManageProductId) ?? null, [browserProducts, listManageProductId]);
  const stockDialogProduct = stockDialog ? localProducts.find(product => product.id === stockDialog.productId) : null;

  function scanProduct(barcode: string) {
    const product = findBarcodeProduct(browserProducts, barcode);
    if (!product) { setMessage({ tone: "error", text: UNKNOWN_BARCODE_MESSAGE }); return; }
    if (inventoryView === "low-stock" && !needsLowStockAttention(product)) setInventoryView("manage");
    setCategory(product.categorySlug);
    setSubcategory(product.subcategory);
    setCultivationType(product.cultivationType ?? "");
    setHighlightedProductId(product.id);
    setMessage({ tone: "success", text: inventoryView === "stock-taking"
      ? `${product.name} selected. Choose Count Bank or Count Floor, then review before saving.`
      : `${product.name} located in your store inventory.` });
  }

  useEffect(() => {
    if (!highlightedProductId) return;
    document.getElementById(`inventory-product-${highlightedProductId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [highlightedProductId, inventoryView, visibleProducts]);

  const selectCategory = useCallback((nextCategory: string) => {
    setCategory(nextCategory);
    setSubcategory("");
    setCultivationType("");
    setSelectedProductId(null);
  }, []);

  const selectSubcategory = useCallback((nextSubcategory: string) => {
    setCategory(effectiveCategory);
    setSubcategory(nextSubcategory);
    setCultivationType("");
    setSelectedProductId(null);
  }, [effectiveCategory]);

  const selectCultivationType = useCallback((nextCultivationType: string) => {
    setCategory(effectiveCategory);
    setSubcategory(effectiveSubcategory);
    setCultivationType(nextCultivationType);
    setSelectedProductId(null);
  }, [effectiveCategory, effectiveSubcategory]);

  function handleSaved(updatedProduct: ManagerInventoryProduct) {
    setProductionProducts((current) => current.map((product) => product.id === updatedProduct.id ? updatedProduct : product));
    demo?.onProductChanged(updatedProduct);
  }

  const handleVisibilityChanged = useCallback((productId: string, isVisibleOnPos: boolean, successMessage: string) => {
    setProductionProducts((current) => current.map((product) => product.id === productId ? { ...product, is_visible_on_pos: isVisibleOnPos, updated_at: new Date().toISOString() } : product));
    if (demo) { const product = localProducts.find(item => item.id === productId); if (product) demo.onProductChanged({ ...product, is_visible_on_pos: isVisibleOnPos }); }
    setMessage({ tone: "success", text: successMessage });
  }, [demo, localProducts]);

  const handleProductArchived = useCallback((productId: string, successMessage: string) => {
    setProductionProducts((current) => current.filter((product) => product.id !== productId));
    demo?.onProductArchived(productId);
    setMessage({ tone: "success", text: successMessage });
  }, [demo]);

  if (showDemoHistory && demo) return <StockTakeHistoryPage initialFilters={demo.history.initialFilters} initialResult={demo.history.initialResult} options={demo.history.options} demo={{ onBack: () => setShowDemoHistory(false), search: demo.history.search, export: demo.history.export }} />;

  return (
    <main className="mx-auto flex min-h-screen max-w-[1920px] flex-col px-4 py-3 text-white sm:px-6">
      {!stockFeaturesEnabled && <p role="status" className="mb-3 rounded-lg border border-amber-300/40 bg-amber-900/25 p-3 text-sm text-amber-100">Bank and Floor stock is temporarily unavailable. Refresh the page or contact support if it persists.</p>}
      <header className="grid gap-0 border-b border-white/10 pb-1 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
        <div className="flex justify-start">
          <a href={backHref} onClick={demo ? event => { event.preventDefault(); demo.onBack(); } : undefined} className="inline-flex h-10 w-fit items-center justify-center gap-2 rounded-lg border border-emerald-400/30 bg-[#050b08] px-4 text-sm font-bold text-white shadow-[0_0_20px_rgba(34,197,94,0.14),0_10px_28px_rgba(0,0,0,0.22),inset_0_1px_0_rgba(255,255,255,0.05)] transition hover:border-emerald-300/75 hover:bg-[#07130d] hover:text-lime-200 hover:shadow-[0_0_26px_rgba(34,197,94,0.25),0_10px_28px_rgba(0,0,0,0.24),inset_0_1px_0_rgba(255,255,255,0.07)] focus-visible:ring-2 focus-visible:ring-emerald-200/80 focus-visible:ring-offset-2 focus-visible:ring-offset-[#020503]">
            <ArrowLeft size={17} />
            Back to Dashboard
          </a>
        </div>
        <div className="flex justify-center">
          {/* Brand-provided logo asset for the manager inventory header. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/branding/greenchoice-logo.png" alt={`${storeName} GreenChoice logo`} className="h-20 w-[min(30cm,calc(100vw-2rem))] object-contain sm:h-24 sm:w-[min(30cm,58vw)] lg:h-28" />
        </div>
        <div className="flex justify-start sm:justify-end">
          <p className="text-sm font-semibold text-white/64 sm:text-right">Inventory browsing only</p>
        </div>
      </header>

      <section className="py-3">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
          <div className="flex w-fit max-w-full gap-2 overflow-x-auto rounded-xl bg-[linear-gradient(145deg,#102117,#070c09)] p-2 shadow-[0_0_18px_rgba(34,197,94,0.12),inset_0_1px_0_rgba(255,255,255,0.09)]" role="group" aria-label="Inventory sections">
            {([
              { value: "manage" as const, label: "Manage Inventory", count: browserProducts.length },
              { value: "barcodes" as const, label: "Barcode Management" },
              { value: "low-stock" as const, label: "Low Stock Alerts", count: lowStockProductCount },
              { value: "stock-taking" as const, label: "Stock Taking" },
              { value: "bank-floor" as const, label: "Bank & Floor" }
            ]).map((item) => (
              <button
                key={item.value}
                type="button"
                aria-pressed={inventoryView === item.value}
                disabled={!stockFeaturesEnabled && (item.value === "stock-taking" || item.value === "bank-floor")}
                onClick={() => setInventoryView(item.value)}
                className={`min-h-11 shrink-0 rounded-lg px-4 py-2 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-45 focus-visible:ring-2 focus-visible:ring-emerald-200/80 focus-visible:ring-offset-2 focus-visible:ring-offset-[#020503] ${
                  inventoryView === item.value
                    ? "bg-[linear-gradient(180deg,#0b5b35,#07351f)] text-white shadow-[0_0_17px_rgba(34,197,94,0.3),inset_0_1px_0_rgba(255,255,255,0.14)]"
                    : "bg-[linear-gradient(180deg,#111714,#070c09)] text-white/78 hover:text-white"
                }`}
              >
                {item.label}
                {"count" in item && <span className="ml-2 text-xs text-white/52">{item.count}</span>}
              </button>
            ))}
          </div>
          {inventoryView === "stock-taking" && (historyHref || demo) && <a href={demo ? "#" : historyHref ?? "#"} onClick={demo ? event => { event.preventDefault(); setShowDemoHistory(true); } : undefined} className="ml-auto inline-flex min-h-11 items-center gap-2 rounded-lg border border-emerald-300/50 bg-[#0b2416] px-4 py-2 text-sm font-bold text-emerald-100 transition hover:border-emerald-200 hover:bg-[#123b23] focus-visible:ring-2 focus-visible:ring-emerald-200/80"><Clock3 size={17} aria-hidden="true" />Stock Taking History</a>}
          {(inventoryView === "manage" || inventoryView === "low-stock") && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex shrink-0 gap-2 rounded-xl bg-[linear-gradient(145deg,#102117,#070c09)] p-2 shadow-[0_0_18px_rgba(34,197,94,0.12),inset_0_1px_0_rgba(255,255,255,0.09)]" role="group" aria-label="Inventory display mode">
              {([ ["block", "Block View", LayoutGrid], ["list", "List View", List] ] as const).map(([mode, label, Icon]) => (
                <button key={mode} type="button" aria-pressed={displayMode === mode} onClick={() => selectDisplayMode(mode)}
                  className={`inline-flex min-h-11 items-center gap-2 rounded-lg border px-3 py-2 text-sm font-bold transition focus-visible:ring-2 focus-visible:ring-emerald-200/80 ${displayMode === mode
                    ? "border-emerald-300 bg-[linear-gradient(180deg,#0b5b35,#07351f)] text-white shadow-[0_0_17px_rgba(34,197,94,0.3)]"
                    : "border-white/30 bg-[#070c09] text-white/78 hover:border-emerald-300/70 hover:text-white"}`}
                >
                  <Icon size={17} aria-hidden="true" />{label}
                </button>
              ))}
              </div>
            </div>
          )}
        </div>

        {inventoryView !== "barcodes" && <><BarcodeScanInput label="Find product by barcode" onScan={scanProduct} className="mb-3 max-w-xl" />
        <FilterPanel
          message={message}
          visibleCategories={visibleFilterCategories}
          category={effectiveCategory}
          showCultivationFilter={showCultivationFilter}
          cultivationType={effectiveCultivationType}
          subcategory={effectiveSubcategory}
          subcategoryOptions={selectedCategory ? visibleSubcategoryFilters : []}
          cultivationOptions={visibleCultivationFilters}
          strainPanelRef={strainPanelRef}
          visualStyle="receptionist"
          onSelectCategory={selectCategory}
          onSelectCultivationType={selectCultivationType}
          onSelectSubcategory={selectSubcategory}
        /></>}

        {inventoryView === "barcodes" ? (
          <BarcodeManagement products={localProducts} demo={demo?.barcode} onProductChanged={(id, update) => { setProductionProducts(current => current.map(product => product.id === id ? { ...product, ...update } : product)); if (demo) { const product = localProducts.find(item => item.id === id); if (product) demo.onProductChanged({ ...product, ...update }); } }} />
        ) : browserProducts.length === 0 ? (
          <EmptyState title="No products available yet." body="Products created from Add Stock will appear here." />
        ) : inventoryView === "stock-taking" || inventoryView === "bank-floor" ? (
          <StockSection key={inventoryView} view={inventoryView} products={visibleProducts} locations={locations} latestCounts={latestCounts} demoCount={demo?.count} highlightedProductId={highlightedProductId} onOpen={setStockDialog} onCountSaved={text => setMessage({ tone: "success", text })} />
        ) : inventoryView === "manage" && !hasRequiredFilters ? (
          <EmptyState title="Select a category and filters to view products." body="Choose a category, then select the required filter buttons." />
        ) : visibleProducts.length === 0 ? (
          <EmptyState
            title={inventoryView === "low-stock" ? "No low-stock products found." : "No matching products found."}
            body={inventoryView === "low-stock" ? "This filter only shows products at zero stock or at/below their existing low-stock threshold." : "Try a different category or filter combination."}
          />
        ) : displayMode === "list" ? (
          <ManageInventoryListTable products={visibleProducts} locations={locations} highlightedProductId={highlightedProductId} onManage={setListManageProductId} />
        ) : (
          <div className="grid grid-cols-1 items-stretch gap-3 sm:grid-cols-[repeat(2,minmax(240px,300px))] lg:grid-cols-[repeat(3,minmax(240px,300px))]">
            {visibleProducts.map((product) => (
              <ManagerInventoryCard
                key={product.id}
                product={product}
                highlighted={highlightedProductId === product.id}
                onEdit={setSelectedProductId}
                onPackage={setPackageProductId}
                packageEnabled={stockFeaturesEnabled}
                visibilityAction={visibilityAction}
                archiveAction={archiveAction}
                onProductArchived={handleProductArchived}
                onVisibilityChanged={handleVisibilityChanged}
              />
            ))}
          </div>
        )}
      </section>

      <footer className="mt-auto flex flex-col gap-3 border-t border-white/10 py-4 text-sm text-white/68 sm:flex-row sm:items-center sm:justify-between">
        <p><PackageSearch className="mr-2 inline text-emerald-400" size={17} /> Browse, inspect, and edit product details. Stock additions stay on Add Stock.</p>
      </footer>

      <EditProductModal key={selectedProduct?.id ?? "empty"} product={selectedProduct} action={updateAction} onClose={() => setSelectedProductId(null)} onSaved={handleSaved} />
      {stockFeaturesEnabled && stockDialog && stockDialogProduct && stockDialog.mode === "transfer" ? <StockTransferDialog key={`${stockDialog.productId}-${stockDialog.location}`} product={stockDialogProduct} stock={locations[stockDialog.productId] ?? { bank: 0, floor: 0, reserved: 0, total: 0 }} initialLocation={stockDialog.location} demoTransfer={demo?.transfer} onClose={() => setStockDialog(null)} onSuccess={text => setMessage({ tone: "success", text })} /> : null}
      {stockFeaturesEnabled && stockDialog && stockDialogProduct && stockDialog.mode === "history" ? <StockMovementHistoryDialog key={stockDialog.productId} product={stockDialogProduct} demoEvents={demo?.events.filter(event => event.product_id === stockDialog.productId)} onClose={() => setStockDialog(null)} /> : null}
      {listManageProduct && <ManageInventoryProductPopup key={listManageProduct.id} product={listManageProduct} stock={locations[listManageProduct.id] ?? { bank: 0, floor: 0, reserved: 0, total: 0 }} packageEnabled={stockFeaturesEnabled}
        onClose={() => setListManageProductId(null)}
        onEdit={id => { setListManageProductId(null); setSelectedProductId(id); }}
        onPackage={id => { setListManageProductId(null); setPackageProductId(id); }}
        visibilityAction={visibilityAction} archiveAction={archiveAction}
        onProductArchived={(id, text) => { setListManageProductId(null); handleProductArchived(id, text); }}
        onVisibilityChanged={handleVisibilityChanged} />}
      {packageProduct && <PackageProductDialog key={packageProduct.id} product={packageProduct.managerProduct} products={localProducts} configurations={packagingConfigurations} locations={locations} demo={demo?.packaging} onClose={() => setPackageProductId(null)} onSuccess={text => setMessage({ tone: "success", text })} />}
    </main>
  );
}
