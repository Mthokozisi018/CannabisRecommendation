"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BarChart3, Boxes, Crown, RotateCcw, ShoppingCart } from "lucide-react";
import { DashboardBackdrop } from "@/components/DashboardBackdrop";
import { ManagerWelcomePanel } from "@/components/manager/ManagerWelcomePanel";
import { ManagerDashboardActions } from "@/components/manager/ManagerDashboardActions";
import { ManagerSalesOverviewUI } from "@/components/manager/ManagerSalesOverviewUI";
import { SupplierDirectory } from "@/components/manager/SupplierDirectory";
import { SupplierDashboard } from "@/components/manager/SupplierDashboard";
import { SupplierScene } from "@/components/manager/SupplierScene";
import { ManagerInventoryBrowser } from "@/components/manager/ManagerInventoryBrowser";
import { AddStockForm, type DemoStockReceipt } from "@/components/manager/forms/AddStockForm";
import { DemoCreateStaffScreen, ManageStaffAccountsScreen, type StaffDemoActions } from "@/components/manager/ManageStaffFlow";
import { defaultStockTakeHistoryFilters } from "@/components/manager/StockTakeHistoryPage";
import { DemoFranchiseExperience } from "@/components/demo/DemoFranchiseExperience";
import { ReceptionistPOS } from "@/components/receptionist/pos/ReceptionistPOS";
import type { CartItem, SelectedPOSCustomer } from "@/components/receptionist/pos/pos-types";
import type { POSReceipt } from "@/lib/pos-receipt";
import type { POSPayment } from "@/lib/pos-payment";
import { categoryButtonOrder } from "@/lib/manager/options";
import type { ReceptionistProduct } from "@/lib/receptionist/products";
import { baselineProducts, baselineReceipts, baselineSales, baselineSuppliers, type DemoSale } from "@/lib/demo/frontend-data";
import { buildDemoCustomerOverview, buildDemoSalesReport, demoRevenueToday, demoSalesFilters } from "@/lib/demo/sales-report";
import { initialDemoStaff } from "@/lib/demo/staff-data";
import type { ManagerReceptionistAccount } from "@/lib/manager/data";
import { buildManagerSalesReportDefinition } from "@/lib/manager/sales-report-definition";
import { renderGreenChoiceReportCore } from "@/lib/pdf/report-template-core";
import { allSoldRows, demoCustomerShare, demoPaymentDetails, demoSupplierDirectory, demoSupplierOptions, demoSupplierOverview, demoSupplierTab, demoSupplyOverview, initialDemoSupplierLedger } from "@/lib/demo/supplier-data";
import { exportDemoSupplierStatement } from "@/lib/demo/supplier-statement";
import type { SupplierSummary } from "@/lib/manager/suppliers";
import type { StockLocationEvent } from "@/lib/manager/stock-locations";
import { applyDemoManagerProduct, demoManagerProducts, demoStockTakeHistory, demoStockTakeOptions, initialDemoLocations } from "@/lib/demo/inventory-data";
import { exportDemoStockHistory } from "@/lib/demo/stock-history-export";
import type { PackagingConfiguration } from "@/lib/manager/packaging-configurations";
import type { SupplierReceivedRow } from "@/lib/manager/supplier-dashboard";
import type { OverviewFilters } from "@/lib/manager/supply-overview";
import type { DirectoryFilters, TabFilters } from "@/lib/manager/supplier-dashboard";
import { datePartsInTimeZone, pad } from "@/lib/manager/report-calendar";
import { initialDemoFranchiseLogins, initialDemoFranchiseSales, initialDemoFranchiseStaff, initialDemoFranchiseStores, initialDemoSupplySnapshot, type DemoFranchiseSale } from "@/lib/demo/franchise-data";
import type { FranchiseStaff, FranchiseStore, LoginRecord } from "@/lib/franchise/types";
import type { SupplySnapshot } from "@/lib/master-supply/data";

type Role = "Manager" | "Receptionist" | "Franchise Admin";
type Section = "overview" | "inventory" | "suppliers" | "sales" | "pos" | "stores" | "add-stock" | "staff" | "staff-new" | "orders";
const money = (amount: number) => new Intl.NumberFormat("en-ZA", { style: "currency", currency: "ZAR" }).format(amount);

export function FrontendDemo({ initialSupplierId, initialSupplierDirectory = false }: { initialSupplierId?: string; initialSupplierDirectory?: boolean } = {}) {
  const [role, setRole] = useState<Role>("Manager");
  const [section, setSection] = useState<Section>(initialSupplierId || initialSupplierDirectory ? "suppliers" : "overview");
  const [products, setProducts] = useState(() => baselineProducts.map((item) => ({ ...item })));
  const [locations, setLocations] = useState(() => initialDemoLocations(baselineProducts));
  const [inventoryEvents, setInventoryEvents] = useState<StockLocationEvent[]>([]);
  const [packageSizes, setPackageSizes] = useState<PackagingConfiguration[]>([{ id: "demo-package-1", name: "3.5g bag", weightGrams: 3.5 }, { id: "demo-package-2", name: "5g bag", weightGrams: 5 }, { id: "demo-package-3", name: "10g bag", weightGrams: 10 }]);
  const [suppliers, setSuppliers] = useState(() => baselineSuppliers.map((item) => ({ ...item })));
  const [supplierLedger, setSupplierLedger] = useState(() => initialDemoSupplierLedger(baselineProducts, baselineReceipts));
  const [franchiseStores, setFranchiseStores] = useState<FranchiseStore[]>(() => initialDemoFranchiseStores());
  const [franchiseStaff, setFranchiseStaff] = useState<FranchiseStaff[]>(() => initialDemoFranchiseStaff(initialDemoFranchiseStores()));
  const [franchiseLogins, setFranchiseLogins] = useState<LoginRecord[]>(() => initialDemoFranchiseLogins(initialDemoFranchiseStores(), initialDemoFranchiseStaff(initialDemoFranchiseStores())));
  const [franchiseSales, setFranchiseSales] = useState<DemoFranchiseSale[]>(() => initialDemoFranchiseSales(initialDemoFranchiseStores()));
  const [supplySnapshot, setSupplySnapshot] = useState<SupplySnapshot>(() => initialDemoSupplySnapshot(initialDemoFranchiseStores()));
  const [selectedSupplierId, setSelectedSupplierId] = useState<string | null>(initialSupplierId ?? null);
  const [sales, setSales] = useState<DemoSale[]>(() => baselineSales.map((item) => ({ ...item })));
  const [receipts, setReceipts] = useState<POSReceipt[]>(() => baselineReceipts.map((item) => ({ ...item })));
  const [customers, setCustomers] = useState<SelectedPOSCustomer[]>([{ id: "demo-customer-1", firstName: "Demo", surname: "Customer", fullName: "Demo Customer", phoneNumber: "082 000 0000" }]);
  const [staff, setStaff] = useState<ManagerReceptionistAccount[]>(() => initialDemoStaff.map(item => ({ ...item })));
  const [activeStaffId, setActiveStaffId] = useState(initialDemoStaff[0].id);
  const checkoutIds = useRef(new Set<string>());
  const receivedStockIds = useRef(new Set<string>());
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [notice, setNotice] = useState("You are exploring the GreenChoice live demo. All transactions and changes are simulated.");
  const [selected, setSelected] = useState<ReceptionistProduct | null>(null);
  const [stockProductId, setStockProductId] = useState(baselineProducts[0]?.id ?? "");
  const [stockAmount, setStockAmount] = useState(1);

  const categories = useMemo(() => ["All", ...new Set(products.map((item) => item.categoryName))], [products]);
  const visible = products.filter((item) => (category === "All" || item.categoryName === category) && `${item.name} ${item.subcategory}`.toLowerCase().includes(query.toLowerCase()));
  const totalSales = sales.reduce((total, item) => total + item.total, 0);
  const salesToday = demoRevenueToday(receipts);
  const managerHome = role === "Manager" && section === "overview";
  const activeReceptionists = staff.filter(item => item.account_status === "active");
  const currentReceptionist = activeReceptionists.find(item => item.id === activeStaffId) ?? activeReceptionists[0] ?? staff[0];
  const staffDay = datePartsInTimeZone(new Date());
  const staffDayKey = `${staffDay.year}-${pad(staffDay.month)}-${pad(staffDay.day)}`;
  const loggedInToday = initialDemoStaff.filter(original => staff.some(item => item.id === original.id && item.account_status === "active")).map((item, index) => ({
    id: item.id, name: item.full_name!, initials: `${item.first_name?.[0] ?? ""}${item.surname?.[0] ?? ""}`, role: "receptionist" as const,
    signedInAt: `${staffDayKey}T0${6 + index}:${index === 0 ? "15" : index === 1 ? "42" : "08"}:00.000Z`
  }));

  useEffect(() => {
    const onPopState = () => {
      const match = /^\/demo\/suppliers\/([^/]+)$/.exec(window.location.pathname);
      setSelectedSupplierId(match ? decodeURIComponent(match[1]) : null);
      setSection(match || window.location.pathname === "/demo/suppliers" ? "suppliers" : "overview");
      setRole("Manager");
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  function openSupplier(id: string) {
    window.history.pushState({}, "", `/demo/suppliers/${encodeURIComponent(id)}`);
    setSelectedSupplierId(id);
  }
  function closeSupplier() {
    window.history.pushState({}, "", "/demo/suppliers");
    setSelectedSupplierId(null);
  }

  function reset() {
    window.history.replaceState({}, "", "/demo");
    setProducts(baselineProducts.map((item) => ({ ...item })));
    setLocations(initialDemoLocations(baselineProducts));
    setInventoryEvents([]);
    setPackageSizes([{ id: "demo-package-1", name: "3.5g bag", weightGrams: 3.5 }, { id: "demo-package-2", name: "5g bag", weightGrams: 5 }, { id: "demo-package-3", name: "10g bag", weightGrams: 10 }]);
    setSuppliers(baselineSuppliers.map((item) => ({ ...item })));
    setSupplierLedger(initialDemoSupplierLedger(baselineProducts, baselineReceipts));
    const stores = initialDemoFranchiseStores(); const people = initialDemoFranchiseStaff(stores);
    setFranchiseStores(stores); setFranchiseStaff(people); setFranchiseLogins(initialDemoFranchiseLogins(stores, people)); setFranchiseSales(initialDemoFranchiseSales(stores)); setSupplySnapshot(initialDemoSupplySnapshot(stores));
    setSelectedSupplierId(null);
    setSales(baselineSales.map((item) => ({ ...item })));
    setReceipts(baselineReceipts.map((item) => ({ ...item })));
    setCustomers([{ id: "demo-customer-1", firstName: "Demo", surname: "Customer", fullName: "Demo Customer", phoneNumber: "082 000 0000" }]);
    setStaff(initialDemoStaff.map(item => ({ ...item })));
    setActiveStaffId(initialDemoStaff[0].id);
    checkoutIds.current.clear();
    receivedStockIds.current.clear();
    setQuery("");
    setCategory("All");
    setSection("overview");
    setNotice("Your demo has been reset.");
  }

  function chooseRole(value: Role) {
    window.history.replaceState({}, "", "/demo");
    setRole(value);
    setSection(value === "Receptionist" ? "pos" : "overview");
    setSelectedSupplierId(null);
    setNotice(`Exploring the ${value} experience.`);
  }

  function updateDemoStaff(id: string, action: "grant" | "restrict" | "deactivate") {
    const account = staff.find(item => item.id === id);
    if (!account) return { ok: false, message: "Demo receptionist account not found." };
    const nextStatus = action === "grant" ? "active" : action === "restrict" ? "restricted" : "deactivated";
    setStaff(items => items.map(item => item.id === id ? { ...item, account_status: nextStatus, is_active: nextStatus === "active" } : item));
    setFranchiseStaff(items => items.map(item => item.store_id === franchiseStores[0]?.id && item.full_name === account.full_name && item.role === "receptionist" ? { ...item, account_status: nextStatus } : item));
    if (activeStaffId === id && nextStatus !== "active") setActiveStaffId(staff.find(item => item.id !== id && item.account_status === "active")?.id ?? id);
    return { ok: true, message: `${account.full_name} is now ${nextStatus} in this demo.` };
  }

  function createDemoStaff(firstName: string, surname: string) {
    const first = firstName.trim(); const last = surname.trim();
    if (staff.length >= 5) return { ok: false, message: "The five receptionist account limit has been reached." };
    if (first.length < 2 || last.length < 2 || first.length > 60 || last.length > 60) return { ok: false, message: "Enter a first name and surname of at least two characters each." };
    if (staff.some(item => item.full_name?.toLowerCase() === `${first} ${last}`.toLowerCase())) return { ok: false, message: "A demo receptionist with this name already exists." };
    const id = `demo-staff-${crypto.randomUUID()}`;
    setStaff(items => [...items, { id, first_name: first, surname: last, full_name: `${first} ${last}`, email: `${id}@example.test`, physical_address: null, account_status: "active", is_active: true, account_setup_complete: true, temporary_password_active: false, created_at: new Date().toISOString() }]);
    if (franchiseStores[0]) setFranchiseStaff(items => [...items, { id, auth_user_id: id, store_id: franchiseStores[0].id, full_name: `${first} ${last}`, first_name: first, surname: last, email: `${id}@example.test`, phone_number: null, mobile_number: null, role: "receptionist", account_status: "active", assigned_at: new Date().toISOString(), created_at: new Date().toISOString() }]);
    return { ok: true, message: `${first} ${last} was added as a fictional receptionist.` };
  }

  function openManagerAction(key: "products" | "inventory" | "suppliers" | "orders" | "staff" | "sales" | "serve") {
    const destination: Record<typeof key, Section> = { products: "add-stock", inventory: "inventory", suppliers: "suppliers", orders: "orders", staff: "staff", sales: "sales", serve: "pos" };
    if (key === "suppliers") window.history.pushState({}, "", "/demo/suppliers");
    setQuery("");
    setCategory("All");
    setSection(destination[key]);
  }

  function changeStock(id: string, delta: number) {
    setProducts((items) => items.map((item) => item.id === id ? { ...item, quantityAvailable: Math.max(0, item.quantityAvailable + delta) } : item));
    setLocations(current => { const previous = current[id] ?? { bank: 0, floor: 0, reserved: 0, total: 0 }; const bank = Math.max(0, previous.bank + delta); return { ...current, [id]: { ...previous, bank, total: bank + previous.floor + previous.reserved } }; });
  }

  function receiveDemoStock(receipt: DemoStockReceipt) {
    if (receivedStockIds.current.has(receipt.requestId)) return { ok: false, message: "This demonstration receipt was already recorded." };
    const supplier = supplierLedger.suppliers.find(item => item.profile.id === receipt.supplierId);
    if (!supplier) return { ok: false, message: "Select an active demonstration supplier." };
    if (!Number.isSafeInteger(receipt.quantity) || receipt.quantity <= 0 || !Number.isFinite(receipt.unitCost) || receipt.unitCost < 0) return { ok: false, message: "Enter a valid quantity and supplier unit cost." };
    const source = receipt.productId ? products.find(item => item.id === receipt.productId) : null;
    if (receipt.productId && !source) return { ok: false, message: "Selected product was not found." };
    if (!source && products.some(item => item.name.toLowerCase() === receipt.productName.toLowerCase() && item.categoryName === receipt.category && (item.packageSizeGrams ?? null) === receipt.packageSizeGrams)) return { ok: false, message: "This product already exists. Select it from the list." };
    const imageUrl = receipt.image && receipt.image.size > 0 ? URL.createObjectURL(receipt.image) : receipt.removeImage ? null : source?.imageUrl ?? null;
    const id = source?.id ?? `demo-product-${crypto.randomUUID()}`;
    const nextProduct: ReceptionistProduct = source ? { ...source, imageUrl, barcode: receipt.barcode || source.barcode, quantityAvailable: source.quantityAvailable + receipt.quantity }
      : { id, name: receipt.productName, categoryName: receipt.category, categorySlug: receipt.category.toLowerCase().replace(/[^a-z0-9]+/g, "-"), subcategory: receipt.subcategory, cultivationType: receipt.cultivationType,
        description: `${receipt.productName} demonstration product.`, imageUrl, imagePath: null, sizeLabel: receipt.packageSizeGrams ? `${receipt.packageSizeGrams}g pack` : receipt.category === "Flower" ? "1g" : null,
        packageSizeGrams: receipt.packageSizeGrams, strainType: receipt.subcategory, sellingPrice: receipt.sellingPrice, productStatus: "active", isVisibleOnPos: true,
        isActive: true, isNew: true, quantityAvailable: receipt.quantity, lowStockThreshold: 5, barcode: receipt.barcode || null, barcodeActive: true };
    const createdAt = new Date().toISOString();
    const reference = `DEMO-SUP-${String(Date.now()).slice(-8)}`;
    const row: SupplierReceivedRow = { id: `demo-delivery-${receipt.requestId}`, product_name: nextProduct.name, image_url: imageUrl, category: receipt.category,
      package_size_grams: receipt.packageSizeGrams, unit: receipt.category === "Flower" && !receipt.packageSizeGrams ? "grams" : "units", quantity: receipt.quantity,
      supply_type: receipt.acquisitionType, unit_cost: receipt.unitCost, line_total: Math.round(receipt.quantity * receipt.unitCost * 100) / 100,
      received_at: createdAt, received_by: "Demo Manager", delivery_reference: reference };
    receivedStockIds.current.add(receipt.requestId);
    setProducts(current => source ? current.map(item => item.id === id ? nextProduct : item) : [...current, nextProduct]);
    setLocations(current => { const prior = current[id] ?? { bank: 0, floor: 0, reserved: 0, total: 0 }; return { ...current, [id]: { ...prior, floor: prior.floor + receipt.quantity, total: prior.total + receipt.quantity } }; });
    setSupplierLedger(current => ({ ...current, deliveries: [{ supplierId: receipt.supplierId, row }, ...current.deliveries], supplierAssignments: { ...current.supplierAssignments, [id]: receipt.supplierId },
      supplierUnitCosts: { ...current.supplierUnitCosts, [id]: receipt.unitCost }, supplyArrangements: { ...current.supplyArrangements, [id]: receipt.acquisitionType },
      suppliers: current.suppliers.map(entry => entry.profile.id === receipt.supplierId ? { ...entry, profile: { ...entry.profile, deliveryCount: entry.profile.deliveryCount + 1,
        lastDeliveryAt: createdAt, totalSpent: entry.profile.totalSpent + row.line_total, totalStockSupplied: entry.profile.totalStockSupplied + receipt.quantity,
        products: entry.profile.products.some(product => product.id === id) ? entry.profile.products : [...entry.profile.products, { id, name: nextProduct.name, category: receipt.category, subcategory: receipt.subcategory, strainType: receipt.subcategory, cultivationType: receipt.cultivationType, currentStock: nextProduct.quantityAvailable, imageUrl }] } } : entry) }));
    addInventoryEvent(id, "Stock received", "floor", receipt.quantity, locations[id]?.floor ?? 0, reference);
    return { ok: true, message: `Stock saved as ${reference}.`, product: source ? undefined : demoManagerProducts([nextProduct])[0] };
  }

  function addInventoryEvent(productId: string, kind: string, location: "bank" | "floor", change: number, before: number, reason: string) {
    setInventoryEvents(current => [{ id: crypto.randomUUID(), product_id: productId, kind, location, quantity_changed: change, previous_quantity: before, new_quantity: before + change, reason, created_at: new Date().toISOString() }, ...current]);
  }

  function countDemoStock(input: { productId: string; location: "bank" | "floor"; count: number; reason: string }) {
    const prior = locations[input.productId]; if (!prior) return;
    const before = prior[input.location]; const change = input.count - before;
    setLocations(current => ({ ...current, [input.productId]: { ...current[input.productId], [input.location]: input.count, total: current[input.productId].total + change } }));
    setProducts(current => current.map(product => product.id === input.productId ? { ...product, quantityAvailable: Math.max(0, product.quantityAvailable + change) } : product));
    addInventoryEvent(input.productId, "Stock count", input.location, change, before, input.reason);
  }

  function transferDemoStock(input: { productId: string; location: "bank" | "floor"; quantity: number; reason: string }) {
    const prior = locations[input.productId]; if (!prior || input.quantity > prior[input.location]) return;
    const target = input.location === "bank" ? "floor" : "bank";
    setLocations(current => ({ ...current, [input.productId]: { ...current[input.productId], [input.location]: prior[input.location] - input.quantity, [target]: prior[target] + input.quantity } }));
    addInventoryEvent(input.productId, "Transfer", input.location, -input.quantity, prior[input.location], input.reason);
    addInventoryEvent(input.productId, "Transfer", target, input.quantity, prior[target], input.reason);
  }

  function convertDemoPackage(input: { sourceProductId: string; targetPackageSize: number | null; packageCount: number; location: "bank" | "floor"; newVariantPrice: number | null }) {
    const source = products.find(product => product.id === input.sourceProductId);
    if (!source) return { ok: false, message: "Product was not found.", targetProductId: "", reference: "" };
    const sourceSize = source.packageSizeGrams ?? null;
    const sourceQuantity = sourceSize === null ? input.packageCount * (input.targetPackageSize ?? 0) : input.packageCount;
    const targetQuantity = sourceSize === null ? input.packageCount : input.packageCount * sourceSize;
    const targetSize = sourceSize === null ? input.targetPackageSize : null;
    const sourceStock = locations[source.id];
    if (!sourceStock || sourceQuantity <= 0 || sourceQuantity > sourceStock[input.location]) return { ok: false, message: "Insufficient stock at the selected location.", targetProductId: "", reference: "" };
    const family = source.name.replace(/\s*[-–]\s*\d+(?:\.\d+)?g\s*(?:bag|pack)?$/i, "").replace(/\s+Pack$/i, "");
    const existing = products.find(product => product.id !== source.id && product.categoryName === source.categoryName && product.subcategory === source.subcategory && product.cultivationType === source.cultivationType && product.name.replace(/\s*[-–]\s*\d+(?:\.\d+)?g\s*(?:bag|pack)?$/i, "").replace(/\s+Pack$/i, "") === family && (product.packageSizeGrams ?? null) === targetSize);
    const targetId = existing?.id ?? `demo-product-${crypto.randomUUID()}`;
    const newProduct = existing ?? { ...source, id: targetId, name: targetSize ? `${family} - ${targetSize}g` : family, packageSizeGrams: targetSize, sizeLabel: targetSize ? `${targetSize}g pack` : "1g", sellingPrice: input.newVariantPrice ?? source.sellingPrice, barcode: null, barcodeActive: true };
    setProducts(current => { const updated = current.map(product => product.id === source.id ? { ...product, quantityAvailable: product.quantityAvailable - sourceQuantity } : product.id === targetId ? { ...product, quantityAvailable: product.quantityAvailable + targetQuantity } : product); return existing ? updated : [...updated, { ...newProduct, quantityAvailable: targetQuantity }]; });
    setLocations(current => { const target = current[targetId] ?? { bank: 0, floor: 0, reserved: 0, total: 0 }; return { ...current, [source.id]: { ...current[source.id], [input.location]: current[source.id][input.location] - sourceQuantity, total: current[source.id].total - sourceQuantity }, [targetId]: { ...target, [input.location]: target[input.location] + targetQuantity, total: target.total + targetQuantity } }; });
    addInventoryEvent(source.id, "Packaging conversion", input.location, -sourceQuantity, sourceStock[input.location], "Converted into packaged stock");
    return { ok: true, message: "Demonstration packaging completed.", targetProductId: targetId, reference: `DEMO-PACK-${Date.now()}` };
  }

  function registerDemoCustomer(input: { firstName: string; surname: string; phoneNumber: string }): SelectedPOSCustomer {
    const record = { id: crypto.randomUUID(), ...input, fullName: `${input.firstName} ${input.surname}`.trim() };
    setCustomers((items) => [record, ...items]);
    return record;
  }

  function completeDemoSale(input: { checkoutId: string; customer: SelectedPOSCustomer; payment: POSPayment; items: CartItem[] }): POSReceipt {
    const prior = receipts.find((item) => item.checkout_id === input.checkoutId);
    if (prior) return prior;
    const total = input.items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
    const id = `DEMO-${Date.now()}`;
    const receipt: POSReceipt = { id, checkout_id: input.checkoutId, created_at: new Date().toISOString(), subtotal: total, total, payment_method: input.payment.method, cash_amount: input.payment.cashAmount, card_amount: input.payment.cardAmount, refunded_amount: 0, version: 1, payment_provider: null, customer: { full_name: input.customer.fullName, phone_display: input.customer.phoneNumber }, items: input.items.map((item) => ({ id: crypto.randomUUID(), product_name_snapshot: item.name, category_snapshot: item.categoryName, strain_snapshot: item.subcategory, cultivation_snapshot: null, image_snapshot: item.imageSrc, quantity: item.quantity, unit_price: item.unitPrice, line_total: item.unitPrice * item.quantity })), events: [] };
    if (!checkoutIds.current.has(input.checkoutId)) {
      checkoutIds.current.add(input.checkoutId);
      setProducts((items) => items.map((item) => ({ ...item, quantityAvailable: Math.max(0, item.quantityAvailable - (input.items.find((cartItem) => cartItem.productId === item.id)?.quantity ?? 0)) })));
      setLocations(current => { const next = { ...current }; for (const item of input.items) { const stock = next[item.productId]; if (!stock) continue; let amount = item.quantity; const floor = Math.max(0, stock.floor - amount); amount = Math.max(0, amount - stock.floor); const bank = Math.max(0, stock.bank - amount); next[item.productId] = { ...stock, floor, bank, total: floor + bank + stock.reserved }; } return next; });
      setSales((items) => [{ id, date: receipt.created_at.slice(0, 10), total, items: input.items.reduce((sum, item) => sum + item.quantity, 0), method: input.payment.method }, ...items]);
      setReceipts((items) => [receipt, ...items]);
      if (franchiseStores[0]) setFranchiseSales(items => [{ storeId: franchiseStores[0].id, receipt, staffName: currentReceptionist?.full_name ?? "Thando Nkosi" }, ...items]);
      if (franchiseStores[0]) setSupplySnapshot(current => {
        const next = structuredClone(current);
        for (const item of input.items) {
          const master = next.products.find(product => product.name === item.name && product.category === item.categoryName);
          const stock = master && next.stocks.find(row => row.store_id === franchiseStores[0].id && row.master_product_id === master.id);
          if (!master || !stock) continue;
          const sold = Math.min(item.quantity, stock.quantity);
          stock.quantity -= sold; stock.sold_total += sold;
          next.allocations.push({ sale_item_id: `${id}:${item.productId}`, sale_id: id, store_id: franchiseStores[0].id, master_product_id: master.id, quantity: sold, created_at: receipt.created_at,
            pos_sale_items: { quantity: sold, line_total: sold * item.unitPrice }, pos_sales: { status: "completed", refunded_amount: 0, total: sold * item.unitPrice } });
        }
        return next;
      });
      setSupplierLedger(current => ({ ...current, receiptStaffNames: { ...current.receiptStaffNames, [id]: currentReceptionist?.full_name ?? "Thando Nkosi" } }));
    }
    return receipt;
  }

  function amendDemoReceipt(input: { saleId: string; kind: "payment_correction" | "refund"; payment: POSPayment; reason: string }): POSReceipt | null {
    const original = receipts.find((item) => item.id === input.saleId);
    if (!original) return null;
    const updated: POSReceipt = { ...original, version: original.version + 1, payment_method: input.kind === "refund" ? original.payment_method : input.payment.method, cash_amount: input.kind === "refund" ? original.cash_amount : input.payment.cashAmount, card_amount: input.kind === "refund" ? original.card_amount : input.payment.cardAmount, refunded_amount: input.kind === "refund" ? original.total : original.refunded_amount, events: [...original.events, { id: crypto.randomUUID(), kind: input.kind, reason: input.reason, actor_name: currentReceptionist?.full_name ?? "Thando Nkosi", created_at: new Date().toISOString(), before_payment: { method: original.payment_method ?? "cash", cashAmount: original.cash_amount ?? 0, cardAmount: original.card_amount ?? 0 }, after_payment: input.payment, amount: input.kind === "refund" ? original.total : 0 }] };
    setReceipts((items) => items.map((item) => item.id === input.saleId ? updated : item));
    setFranchiseSales(items => items.map(item => item.receipt.id === input.saleId ? { ...item, receipt: updated } : item));
    if (input.kind === "refund") setSupplySnapshot(current => { const next = structuredClone(current); for (const allocation of next.allocations.filter(row => row.sale_id === input.saleId)) { const stock = next.stocks.find(row => row.store_id === allocation.store_id && row.master_product_id === allocation.master_product_id); if (stock) { stock.quantity += allocation.quantity; stock.sold_total = Math.max(0, stock.sold_total - allocation.quantity); } next.restocks.push({ id: crypto.randomUUID(), sale_item_id: allocation.sale_item_id, quantity: allocation.quantity, created_at: new Date().toISOString() }); } return next; });
    if (input.kind === "refund") setSales((items) => items.filter((item) => item.id !== input.saleId));
    return updated;
  }

  function saveDemoSupplier(form: FormData) {
    const name = String(form.get("name") || "").trim();
    const contactPerson = String(form.get("contactPerson") || "").trim();
    const phone = String(form.get("phone") || "").trim();
    const email = String(form.get("email") || "").trim();
    if (!name || !contactPerson || !phone || !email) return { ok: false, message: "Complete the supplier contact fields." };
    const id = String(form.get("supplierId") || "") || `demo-supplier-${crypto.randomUUID()}`;
    const prior = supplierLedger.suppliers.find((item) => item.profile.id === id);
    const categories = JSON.parse(String(form.get("categories") || "[]")) as SupplierSummary["categories"];
    const profile: SupplierSummary = { ...(prior?.profile ?? { id, address: null, description: null, logoUrl: null, logoPath: null, createdAt: new Date().toISOString(), deliveryCount: 0, totalSpent: 0, totalStockSupplied: 0, lastDeliveryAt: null, products: [] }),
      id, name, contactPerson, phone, email, status: String(form.get("status")) === "inactive" ? "inactive" : "active",
      streetAddress: String(form.get("streetAddress") || ""), suburb: String(form.get("suburb") || ""), city: String(form.get("city") || ""), postalCode: String(form.get("postalCode") || ""),
      paymentTerms: prior?.profile.paymentTerms ?? null, minimumOrderAmount: prior?.profile.minimumOrderAmount ?? null, deliveryTimeDays: prior?.profile.deliveryTimeDays ?? null, notes: prior?.profile.notes ?? null,
      categories: categories.map((item) => ({ id: item.id || crypto.randomUUID(), category: item.category, subcategory: item.subcategory })), updatedAt: new Date().toISOString() };
    const supplyType = String(form.get("demoSupplyType")) === "Direct Purchase" ? "Direct Purchase" as const : "Consignment" as const;
    setSupplierLedger((current) => ({ ...current, suppliers: prior ? current.suppliers.map((item) => item.profile.id === id ? { profile, supplyType } : item) : [...current.suppliers, { profile, supplyType }] }));
    return { ok: true, message: prior ? "Demonstration supplier updated." : "Demonstration supplier registered." };
  }

  function deleteDemoSupplier(id: string) {
    setSupplierLedger((current) => ({ ...current, suppliers: current.suppliers.map((item) => item.profile.id === id ? { ...item, profile: { ...item.profile, status: "inactive" } } : item) }));
    return { ok: true, message: "Demonstration supplier removed from the directory." };
  }

  function recordDemoSupplierPayment(input: { supplierId: string; allocationIds: string[]; amount: number; paymentDate: string; method: string; reference: string; notes: string; requestId: string }) {
    if (supplierLedger.payments.some((payment) => payment.id === input.requestId)) return demoSupplierOverview(supplierLedger, input.supplierId, products, receipts);
    const currentRows = allSoldRows(supplierLedger, products, receipts).filter((row) => input.allocationIds.includes(row.id)).sort((a, b) => a.sold_at.localeCompare(b.sold_at));
    let remaining = input.amount;
    const allocations = { ...supplierLedger.allocations };
    const usedIds: string[] = [];
    for (const row of currentRows) {
      const due = Math.max(0, row.net_liability - row.allocated_payment);
      const applied = Math.min(remaining, due);
      if (applied <= 0) continue;
      allocations[row.id] = Math.round(((allocations[row.id] || 0) + applied) * 100) / 100;
      remaining = Math.round((remaining - applied) * 100) / 100;
      usedIds.push(row.id);
    }
    const paid = Math.round((input.amount - remaining) * 100) / 100;
    if (!paid) return demoSupplierOverview(supplierLedger, input.supplierId, products, receipts);
    const newPayment = { id: input.requestId, payment_date: input.paymentDate, created_at: new Date().toISOString(), amount: paid, payment_method: input.method, payment_reference: input.reference || null, notes: input.notes || null, remaining_balance: Math.max(0, Math.round((demoSupplierOverview(supplierLedger, input.supplierId, products, receipts).outstanding - paid) * 100) / 100), entry_kind: "payment" as const, reverses_payment_id: null, recorded_by: "Demo Manager", payment_status: "Paid", allocationIds: usedIds };
    const updated = { ...supplierLedger, allocations, payments: [newPayment, ...supplierLedger.payments] };
    setSupplierLedger(updated);
    return demoSupplierOverview(updated, input.supplierId, products, receipts);
  }

  const navigation: Array<[Section, string, typeof Boxes]> = role === "Receptionist"
    ? [["pos", "Serve Customers", ShoppingCart], ["sales", "Previous Transactions", BarChart3]]
    : role === "Franchise Admin"
      ? [["overview", "Franchise Dashboard", Crown], ["stores", "Demo Stores", Boxes], ["inventory", "Franchise Inventory", Boxes], ["sales", "Sales & Performance", BarChart3]]
      : [];

  if (section === "pos") {
    const posProducts = products.filter(product => product.isVisibleOnPos !== false && product.productStatus !== "inactive");
    const posCategories = [...new Set(posProducts.map(product => product.categoryName))].map((name) => ({ name, slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"), count: posProducts.filter((item) => item.categoryName === name).length })).sort((a, b) => categoryButtonOrder(a.name) - categoryButtonOrder(b.name));
    return <main className="relative isolate min-h-screen text-white">
      <DashboardBackdrop variant="receptionist" />
      <ReceptionistPOS products={posProducts} categories={posCategories} profileLabel={currentReceptionist?.full_name ?? "Demo Receptionist"} storeName="GreenChoice Demo Store" isDemo demoCustomers={customers} demoReceipts={receipts} onDemoRegisterCustomer={registerDemoCustomer} onDemoSale={completeDemoSale} onDemoAmendReceipt={amendDemoReceipt} onBackToDashboard={() => chooseRole("Manager")} headerActions={<>
        <details className="relative z-50 text-white"><summary className="inline-flex h-10 cursor-pointer list-none items-center rounded-lg border border-emerald-400/30 bg-[#050b08] px-3 text-xs font-bold hover:border-emerald-300/75">Switch Role</summary><div className="absolute right-0 top-full mt-2 flex w-52 flex-col gap-3 rounded-xl border border-white/20 bg-[#07140d] p-3 shadow-2xl"><label className="text-xs font-semibold" htmlFor="demo-pos-role">Switch Role</label><select id="demo-pos-role" value={role} onChange={(event) => chooseRole(event.target.value as Role)} className="rounded-lg border border-white/25 bg-[#0b1b13] px-3 py-2 text-white"><option>Manager</option><option>Receptionist</option><option>Franchise Admin</option></select><label className="text-xs font-semibold" htmlFor="demo-pos-staff">Demo Receptionist</label><select id="demo-pos-staff" value={currentReceptionist?.id ?? ""} onChange={event => setActiveStaffId(event.target.value)} className="rounded-lg border border-white/25 bg-[#0b1b13] px-3 py-2 text-white">{activeReceptionists.map(item => <option key={item.id} value={item.id}>{item.full_name}</option>)}</select><button onClick={reset} className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/25 px-3 py-2 text-sm font-semibold"><RotateCcw size={16} /> Reset Demo</button></div></details>
        <a href="https://greenchoice-website.vercel.app/contact" className="inline-flex h-10 items-center rounded-lg border border-emerald-400/30 bg-[#050b08] px-3 text-xs font-bold text-white hover:border-emerald-300/75">Send Enquiry</a>
      </>} />
    </main>;
  }

  if (role === "Manager" && (section === "staff" || section === "staff-new")) {
    const demo: StaffDemoActions = {
      onBack: () => setSection(section === "staff-new" ? "staff" : "overview"),
      onProfile: () => { const menu = document.getElementById("demo-staff-menu") as HTMLDetailsElement | null; if (menu) menu.open = true; },
      onCreate: () => setSection("staff-new"), updateStatus: updateDemoStaff
    };
    const controls = <details id="demo-staff-menu" className="fixed bottom-4 right-4 z-[60] rounded-xl border border-lime-300/40 bg-black/85 text-white shadow-xl"><summary className="cursor-pointer list-none px-4 py-2 text-xs font-bold text-lime-300">Live Demo</summary><div className="absolute bottom-full right-0 mb-2 flex w-52 flex-col gap-2 rounded-xl border border-white/20 bg-[#07140d] p-3"><label htmlFor="demo-staff-role" className="text-xs font-semibold">Switch Role</label><select id="demo-staff-role" value={role} onChange={event => chooseRole(event.target.value as Role)} className="rounded border border-white/25 bg-[#0b1b13] p-2 text-sm"><option>Manager</option><option>Receptionist</option><option>Franchise Admin</option></select><button onClick={reset} className="rounded border border-white/25 p-2 text-left text-sm">Reset Demo</button><a href="https://greenchoice-website.vercel.app/contact" className="rounded border border-white/25 p-2 text-sm">Send Enquiry</a></div></details>;
    const slotUsage = { used: staff.length, limit: 5 };
    return <>{section === "staff" ? <ManageStaffAccountsScreen accounts={staff} slotUsage={slotUsage} demo={demo} /> : <DemoCreateStaffScreen slotUsage={slotUsage} demo={demo} onSave={createDemoStaff} />}{controls}</>;
  }

  if (role === "Manager" && section === "add-stock") {
    const managerProducts = demoManagerProducts(products);
    const addStockSuppliers = supplierLedger.suppliers.filter(item => item.profile.status === "active").map(item => ({ id: item.profile.id, name: item.profile.name, categories: item.profile.categories.map(category => ({ category: category.category, subcategory: category.subcategory })) }));
    return <div className="relative isolate min-h-screen text-white">
      <AddStockForm products={managerProducts} suppliers={addStockSuppliers} backHref="/demo" storeName="GreenChoice Demo Store" managerName="Demo Manager" batchInventory demo={{
        onBack: () => setSection("overview"), onAccount: () => { const menu = document.getElementById("demo-add-stock-menu") as HTMLDetailsElement | null; if (menu) menu.open = true; },
        receive: receiveDemoStock,
        saveBarcode: (productId, barcode) => { if (products.some(product => product.id !== productId && product.barcode === barcode)) return { ok: false, message: "Barcode already assigned to another product.", barcode };
          setProducts(items => items.map(product => product.id === productId ? { ...product, barcode, barcodeActive: true } : product)); return { ok: true, message: "Demonstration barcode saved.", barcode }; },
        registerSupplier: form => { const id = `demo-supplier-${crypto.randomUUID()}`; const name = String(form.get("name") || "").trim(); const category = String(form.get("category") || ""); const subcategory = String(form.get("subcategory") || "");
          if (name.length < 2 || !category || !subcategory) return { ok: false, message: "Complete the supplier name and category." };
          const payload = new FormData(); payload.set("supplierId", id); payload.set("name", name); payload.set("contactPerson", String(form.get("contactPerson") || "Demo Contact")); payload.set("phone", String(form.get("phone") || "081 555 0999")); payload.set("email", String(form.get("email") || `${id}@example.test`)); payload.set("categories", JSON.stringify([{ id: crypto.randomUUID(), category, subcategory }])); payload.set("demoSupplyType", "Direct Purchase");
          const result = saveDemoSupplier(payload); return { ...result, supplier: result.ok ? { id, name, categories: [{ category, subcategory }] } : undefined }; }
      }} />
      <details id="demo-add-stock-menu" className="fixed bottom-4 right-4 z-50 rounded-xl border border-lime-300/40 bg-black/85 text-white shadow-xl"><summary className="cursor-pointer list-none px-4 py-2 text-xs font-bold text-lime-300">Live Demo</summary><div className="absolute bottom-full right-0 mb-2 flex w-52 flex-col gap-2 rounded-xl border border-white/20 bg-[#07140d] p-3"><label htmlFor="demo-add-stock-role" className="text-xs font-semibold">Switch Role</label><select id="demo-add-stock-role" value={role} onChange={event => chooseRole(event.target.value as Role)} className="rounded border border-white/25 bg-[#0b1b13] p-2 text-sm"><option>Manager</option><option>Receptionist</option><option>Franchise Admin</option></select><button onClick={reset} className="rounded border border-white/25 p-2 text-left text-sm">Reset Demo</button><a href="https://greenchoice-website.vercel.app/contact" className="rounded border border-white/25 p-2 text-sm">Send Enquiry</a></div></details>
    </div>;
  }

  if (role === "Manager" && section === "inventory") {
    const managerProducts = demoManagerProducts(products);
    const updateAction = async (_previous: { ok: boolean; message: string }, form: FormData) => {
      const id = String(form.get("productId") || "");
      const current = managerProducts.find(product => product.id === id);
      const price = Number(form.get("price"));
      if (!current || !Number.isFinite(price) || price <= 0) return { ok: false, message: "Enter a valid product and price." };
      const image = form.get("productImage");
      const imageUrl = String(form.get("removeProductImage")) === "1" ? null : image instanceof File && image.size > 0 && image.type.startsWith("image/") ? URL.createObjectURL(image) : current.image_url;
      const updated = { ...current, product_name: String(form.get("productName") || current.product_name).trim(), brand: String(form.get("productName") || current.product_name).trim(), price, subcategory: String(form.get("subcategory") || current.subcategory), cultivation_type: String(form.get("cultivationType") || current.cultivation_type || "") || null, image_url: imageUrl };
      setProducts(items => applyDemoManagerProduct(items, updated));
      return { ok: true, message: "Demonstration product updated.", productId: id, imageUrl };
    };
    const visibilityAction = async (_previous: { ok: boolean; message: string }, form: FormData) => {
      const id = String(form.get("productId") || ""); const visible = String(form.get("isVisibleOnPos")) === "true";
      setProducts(items => items.map(item => item.id === id ? { ...item, isVisibleOnPos: visible } : item));
      return { ok: true, message: visible ? "Product shown on the demo POS." : "Product hidden from the demo POS.", productId: id, isVisibleOnPos: visible };
    };
    const archiveAction = async (_previous: { ok: boolean; message: string }, form: FormData) => {
      const id = String(form.get("productId") || ""); setProducts(items => items.filter(item => item.id !== id));
      return { ok: true, message: "Demonstration product removed.", productId: id };
    };
    return <div className="relative isolate min-h-screen text-white"><DashboardBackdrop variant="manager" />
      <ManagerInventoryBrowser products={managerProducts} locations={locations} packagingConfigurations={packageSizes} latestCounts={{}} updateAction={updateAction} visibilityAction={visibilityAction} archiveAction={archiveAction} backHref="/demo" storeName="GreenChoice Demo Store" historyHref={null}
        demo={{ onBack: () => setSection("overview"), onProductChanged: updated => setProducts(items => applyDemoManagerProduct(items, updated)), onProductArchived: id => setProducts(items => items.filter(item => item.id !== id)),
          barcode: { generate: () => `260000${String(Date.now()).slice(-7)}`, save: (id, barcode, source) => { const current = products.find(item => item.id === id); if (!current || products.some(item => item.id !== id && item.barcode === barcode)) return { ok: false, message: "Barcode is already assigned or product is missing.", barcode, barcodeSource: source }; setProducts(items => items.map(item => item.id === id ? { ...item, barcode, barcodeActive: true } : item)); return { ok: true, message: "Demonstration barcode assigned.", barcode, barcodeSource: source }; }, setActive: (id, active) => { setProducts(items => items.map(item => item.id === id ? { ...item, barcodeActive: active } : item)); return { ok: true, message: active ? "Barcode activated." : "Barcode deactivated." }; } },
          packaging: { savePackage: (name, weightGrams) => { const value = { id: crypto.randomUUID(), name, weightGrams }; setPackageSizes(items => [...items, value]); return value; }, convert: convertDemoPackage },
          count: countDemoStock, transfer: transferDemoStock, events: inventoryEvents,
          history: { initialFilters: { ...defaultStockTakeHistoryFilters, category: "", subcategory: "", cultivationType: "" }, initialResult: demoStockTakeHistory(products, inventoryEvents, { ...defaultStockTakeHistoryFilters, category: "", subcategory: "", cultivationType: "" }), options: demoStockTakeOptions(products, inventoryEvents),
            search: filters => demoStockTakeHistory(products, inventoryEvents, filters), export: (format, filters) => { const result = demoStockTakeHistory(products, inventoryEvents, { ...filters, page: 1, pageSize: 100000 }); void exportDemoStockHistory(result, format); } } }} />
      <details className="fixed bottom-4 right-4 z-[45] rounded-xl border border-lime-300/40 bg-black/85 shadow-xl"><summary className="cursor-pointer list-none px-4 py-2 text-xs font-bold text-lime-300">Live Demo</summary><div className="absolute bottom-full right-0 mb-2 flex w-48 flex-col gap-2 rounded-xl border border-white/20 bg-[#07140d] p-3"><label className="text-xs font-semibold" htmlFor="demo-inventory-role">Switch Role</label><select id="demo-inventory-role" value={role} onChange={event => chooseRole(event.target.value as Role)} className="rounded-lg border border-white/25 bg-[#0b1b13] px-3 py-2 text-sm"><option>Manager</option><option>Receptionist</option><option>Franchise Admin</option></select><button onClick={reset} className="rounded-lg border border-white/25 px-3 py-2 text-sm font-semibold">Reset Demo</button><a href="https://greenchoice-website.vercel.app/contact" className="rounded-lg border border-white/25 px-3 py-2 text-center text-sm font-semibold">Send Enquiry</a></div></details>
    </div>;
  }

  if (role === "Manager" && section === "suppliers") {
    const directoryFilters: DirectoryFilters = { search: "", supplyType: "", sort: "asc", page: 1, pageSize: 25 };
    const overviewFilters: OverviewFilters = { period: "all", supplier: "all", recordedBy: "all", category: "all", page: 1 };
    const tabFilters: TabFilters = { search: "", category: "", packaging: "", supplyType: "", paymentStatus: "", page: 1, pageSize: 25 };
    const selectedSupplier = supplierLedger.suppliers.find((item) => item.profile.id === selectedSupplierId);
    const controls = <details className="fixed bottom-4 right-4 z-50 rounded-xl border border-lime-300/40 bg-black/85 text-white shadow-xl"><summary className="cursor-pointer list-none px-4 py-2 text-xs font-bold text-lime-300">Live Demo</summary><div className="absolute bottom-full right-0 mb-2 flex w-56 flex-col gap-2 rounded-xl border border-white/20 bg-[#07140d] p-3"><label htmlFor="demo-supplier-role">Switch Role</label><select id="demo-supplier-role" value={role} onChange={(event) => chooseRole(event.target.value as Role)} className="rounded border border-white/25 bg-[#0b1b13] p-2"><option>Manager</option><option>Receptionist</option><option>Franchise Admin</option></select><button onClick={reset} className="rounded border border-white/25 p-2 text-left">Reset Demo</button><a href="https://greenchoice-website.vercel.app/contact" className="rounded border border-white/25 p-2">Send Enquiry</a></div></details>;
    if (selectedSupplier) {
      const supplierId = selectedSupplier.profile.id;
      return <><SupplierScene><SupplierDashboard supplierId={supplierId} supplyType={selectedSupplier.supplyType} initialOverview={demoSupplierOverview(supplierLedger, supplierId, products, receipts)} options={demoSupplierOptions(supplierLedger, supplierId, products)} initialTab={demoSupplierTab(supplierLedger, supplierId, "sold", tabFilters, products, receipts)} demo={{
        onBack: closeSupplier, overview: () => demoSupplierOverview(supplierLedger, supplierId, products, receipts),
        getTab: (tab, filters) => demoSupplierTab(supplierLedger, supplierId, tab, filters, products, receipts),
        getOpenSales: () => allSoldRows(supplierLedger, products, receipts).filter((row) => row.supplier_id === supplierId && row.supply_type === "consignment" && row.net_liability > row.allocated_payment),
        getSalePayments: (rowId) => demoPaymentDetails(supplierLedger, rowId, allSoldRows(supplierLedger, products, receipts)),
        getProfile: () => selectedSupplier.profile, recordPayment: recordDemoSupplierPayment,
        customerShare: (filters) => demoCustomerShare(supplierLedger, supplierId, products, receipts, filters),
        exportStatement: (format, start, end) => exportDemoSupplierStatement(supplierLedger, supplierId, products, receipts, format, start, end),
        save: saveDemoSupplier, delete: deleteDemoSupplier
      }} /></SupplierScene>{controls}</>;
    }
    return <><SupplierScene><SupplierDirectory initialResult={demoSupplierDirectory(supplierLedger, directoryFilters)} initialReport={demoSupplyOverview(supplierLedger, products, receipts, overviewFilters)} canRequestSupply={false} demo={{
      search: (filters) => demoSupplierDirectory(supplierLedger, filters), overview: (filters) => demoSupplyOverview(supplierLedger, products, receipts, filters),
      onBack: () => { window.history.pushState({}, "", "/demo"); setSection("overview"); }, onView: openSupplier, save: saveDemoSupplier, controls
    }} /></SupplierScene></>;
  }

  if (role === "Manager" && section === "sales") {
    return <ManagerSalesOverviewUI initialReport={buildDemoSalesReport(receipts, demoSalesFilters(), false, new Date(), supplierLedger.receiptStaffNames)} demo={{
      buildReport: (filters, includeAll) => buildDemoSalesReport(receipts, filters, includeAll, new Date(), supplierLedger.receiptStaffNames),
      buildCustomers: (input) => buildDemoCustomerOverview(receipts, input, supplierLedger.receiptStaffNames),
      exportPdf: async (filters) => {
        const report = buildDemoSalesReport(receipts, filters, true, new Date(), supplierLedger.receiptStaffNames);
        const response = await fetch("/branding/greenchoice-logo.png");
        if (!response.ok) throw new Error("Demo logo unavailable");
        const bytes = await renderGreenChoiceReportCore(buildManagerSalesReportDefinition({ report, storeName: "GreenChoice Demo Store", generatedAt: new Date() }), new Uint8Array(await response.arrayBuffer()));
        return new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
      },
      receipts, amendReceipt: amendDemoReceipt, onBack: () => setSection("overview"),
      controls: <details className="fixed bottom-4 right-4 z-50 rounded-xl border border-lime-300/40 bg-black/85 text-white shadow-xl"><summary className="cursor-pointer list-none px-4 py-2 text-xs font-bold text-lime-300">Live Demo</summary><div className="absolute bottom-full right-0 mb-2 flex w-56 flex-col gap-2 rounded-xl border border-white/20 bg-[#07140d] p-3"><label htmlFor="demo-sales-role">Switch Role</label><select id="demo-sales-role" value={role} onChange={(event) => chooseRole(event.target.value as Role)} className="rounded border border-white/25 bg-[#0b1b13] p-2"><option>Manager</option><option>Receptionist</option><option>Franchise Admin</option></select><button onClick={reset} className="rounded border border-white/25 p-2 text-left">Reset Demo</button><a href="https://greenchoice-website.vercel.app/contact" className="rounded border border-white/25 p-2">Send Enquiry</a></div></details>
    }} />;
  }

  if (role === "Franchise Admin") return <DemoFranchiseExperience stores={franchiseStores} setStores={setFranchiseStores} staff={franchiseStaff} setStaff={setFranchiseStaff} logins={franchiseLogins} sales={franchiseSales} supply={supplySnapshot} setSupply={setSupplySnapshot} onSwitchRole={chooseRole} onReset={reset} />;

  return (
    <main className={managerHome ? "gc-manager-dashboard-page relative isolate flex min-h-screen items-start px-4 pb-8 pt-20 text-white sm:px-6 sm:pt-10 lg:px-[clamp(2rem,8vw,8.5rem)] lg:pt-[clamp(3rem,10vh,7rem)]" : "relative isolate min-h-screen px-4 pb-12 pt-6 text-white sm:px-6 lg:px-10"}>
      <DashboardBackdrop variant={role === "Receptionist" ? "receptionist" : "manager"} />
      <div className={managerHome ? "gc-manager-dashboard-shell mx-auto flex w-full max-w-[1180px] flex-col items-center" : "mx-auto w-full max-w-[1500px]"}>
        <header className={managerHome ? "absolute right-4 top-4 z-30 flex flex-wrap items-center justify-end gap-2 sm:right-6 sm:top-6" : "flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/15 bg-black/65 px-5 py-4 backdrop-blur-xl"}>
          {!managerHome && <div><p className="text-xs font-black uppercase tracking-[0.2em] text-lime-300">GreenChoice · Live Demo</p><h1 className="text-2xl font-black">{role}</h1></div>}
          {managerHome ? <details className="relative"><summary className="cursor-pointer list-none rounded-full border border-lime-300/40 bg-black/75 px-4 py-3 text-xs font-black uppercase tracking-wider text-lime-300">Live Demo</summary><div className="absolute right-0 top-full mt-2 flex w-64 flex-col gap-3 rounded-xl border border-white/20 bg-[#07140d]/95 p-4 shadow-2xl"><label className="text-sm font-semibold" htmlFor="demo-role">Switch Role</label><select id="demo-role" value={role} onChange={(event) => chooseRole(event.target.value as Role)} className="rounded-lg border border-white/25 bg-[#0b1b13] px-3 py-2 text-white"><option>Manager</option><option>Receptionist</option><option>Franchise Admin</option></select><button onClick={reset} className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/25 px-3 py-2 text-sm font-semibold"><RotateCcw size={16} /> Reset Demo</button><a href="https://greenchoice-website.vercel.app/" className="rounded-lg bg-lime-400 px-3 py-2 text-center text-sm font-black text-[#081307]">Get GreenChoice</a></div></details> : <div className="flex flex-wrap items-center gap-2">{role === "Manager" && <button onClick={() => setSection("overview")} className="rounded-lg border border-white/25 bg-black/70 px-3 py-2 text-sm font-semibold">Back to Dashboard</button>}<label className="text-sm font-semibold" htmlFor="demo-role">Switch Role</label><select id="demo-role" value={role} onChange={(event) => chooseRole(event.target.value as Role)} className="rounded-lg border border-white/25 bg-[#0b1b13] px-3 py-2 text-white"><option>Manager</option><option>Receptionist</option><option>Franchise Admin</option></select><button onClick={reset} className="inline-flex items-center gap-2 rounded-lg border border-white/25 bg-black/70 px-3 py-2 text-sm font-semibold hover:border-lime-300"><RotateCcw size={16} /> Reset Demo</button><a href="https://greenchoice-website.vercel.app/" className="rounded-lg bg-lime-400 px-3 py-2 text-sm font-black text-[#081307]">Get GreenChoice</a></div>}
        </header>
        <p role="status" className={managerHome ? "sr-only" : "mt-3 rounded-lg border border-lime-300/25 bg-black/50 px-4 py-2 text-sm text-white/80"}>{notice}</p>
        {role === "Receptionist" && <nav aria-label="Demo pages" className="my-6 flex flex-wrap gap-2">{navigation.map(([id, label, Icon]) => <button key={id} onClick={() => setSection(id)} aria-current={section === id ? "page" : undefined} className={`inline-flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-bold backdrop-blur ${section === id ? "border-lime-300 bg-lime-400/20 text-lime-100" : "border-white/20 bg-black/55 hover:border-lime-300/60"}`}><Icon size={18} />{label}</button>)}</nav>}

        {managerHome && <><ManagerWelcomePanel greeting="Good morning," managerName="Manager" roleLabel="Store Manager" totalSalesToday={salesToday} loggedInToday={loggedInToday} /><ManagerDashboardActions pendingOrdersEnabled pendingOrderCount={0} hrefOverrides={{ orders: "/demo", products: "/demo", inventory: "/demo", suppliers: "/demo", staff: "/demo", sales: "/demo", serve: "/demo" }} onAction={openManagerAction} /></>}

        {section === "orders" && <section className="rounded-2xl border border-white/20 bg-black/70 p-5"><h2 className="text-2xl font-black">Pending Orders</h2><p className="mt-3 text-white/70">There are no pending demonstration orders. Completed simulated sales appear in Sales Overview.</p><button onClick={() => setSection("sales")} className="mt-5 rounded-lg border border-lime-300/50 px-4 py-2">Open Sales Overview</button></section>}


        {section === "add-stock" && <section className="mx-auto w-full max-w-[880px] rounded-2xl border border-white/20 bg-black/70 p-5"><h2 className="text-2xl font-black">Add Stock</h2><p className="mt-2 text-white/65">Register a simulated delivery for the demo store.</p><form className="mt-6 grid gap-4" onSubmit={(event) => { event.preventDefault(); if (!stockProductId || !Number.isSafeInteger(stockAmount) || stockAmount <= 0) return; changeStock(stockProductId, stockAmount); setNotice(`Added ${stockAmount} demonstration units.`); setSection("inventory"); }}><label className="grid gap-1 text-sm font-bold">Product<select value={stockProductId} onChange={(event) => setStockProductId(event.target.value)} className="rounded-lg border border-white/25 bg-[#0b1b13] p-3">{products.map((product) => <option key={product.id} value={product.id}>{product.name} · {product.categoryName}</option>)}</select></label><label className="grid gap-1 text-sm font-bold">Quantity<input type="number" min="1" step="1" value={stockAmount} onChange={(event) => setStockAmount(Number(event.target.value))} className="rounded-lg border border-white/25 bg-black/40 p-3" /></label><button type="submit" className="rounded-lg bg-lime-400 px-4 py-3 font-black text-black">Add Stock</button></form></section>}

        {section === "inventory" && <section className="rounded-2xl border border-white/20 bg-black/70 p-5"><h2 className="mb-4 text-2xl font-black">Manage Inventory</h2><div className="mb-4 flex flex-wrap gap-3"><input aria-label="Search inventory" placeholder="Search products" value={query} onChange={(event) => setQuery(event.target.value)} className="min-w-56 flex-1 rounded-lg border border-white/20 bg-black/40 px-3 py-2" /><select aria-label="Filter category" value={category} onChange={(event) => setCategory(event.target.value)} className="rounded-lg border border-white/20 bg-[#0b1b13] px-3 py-2">{categories.map((item) => <option key={item}>{item}</option>)}</select></div><div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead className="border-b border-white/25 text-white/60"><tr><th className="py-3">Product</th><th>Category</th><th>Price</th><th>Bank & Floor</th><th>Actions</th></tr></thead><tbody>{visible.map((product) => <tr key={product.id} className="border-b border-white/10"><td className="py-3 font-bold">{product.name}</td><td>{product.categoryName} · {product.subcategory}</td><td>{money(product.sellingPrice)}</td><td>{product.quantityAvailable} units</td><td className="space-x-2"><button onClick={() => changeStock(product.id, 1)} className="rounded border border-lime-300/50 px-2 py-1">Add Stock</button><button onClick={() => changeStock(product.id, -1)} className="rounded border border-white/30 px-2 py-1">Transfer</button><button onClick={() => setSelected(product)} className="rounded border border-white/30 px-2 py-1">Edit</button></td></tr>)}</tbody></table></div></section>}

        {section === "suppliers" && <section className="rounded-2xl border border-white/20 bg-black/70 p-5"><h2 className="mb-4 text-2xl font-black">Supplier Management</h2><div className="grid gap-4 md:grid-cols-3">{suppliers.map((supplier) => <article key={supplier.id} className="rounded-xl border border-white/20 bg-white/5 p-5"><h3 className="text-xl font-bold">{supplier.name}</h3><p className="text-white/60">{supplier.category}</p><p className="my-4">Outstanding: {money(supplier.balance)}</p><button onClick={() => { setSuppliers((items) => items.map((item) => item.id === supplier.id ? { ...item, balance: Math.max(0, item.balance - 100) } : item)); setNotice(`Simulated R100 supplier payment recorded for ${supplier.name}.`); }} className="rounded-lg border border-lime-300/60 px-3 py-2 font-semibold">Record R100 Payment</button></article>)}</div></section>}

        {section === "stores" && <section className="grid gap-4 md:grid-cols-2">{["GreenChoice Demo Store", "GreenChoice Sample Branch"].map((name) => <article key={name} className="rounded-2xl border border-white/20 bg-black/70 p-6"><Crown className="mb-4 text-lime-300" /><h2 className="text-2xl font-black">{name}</h2><p className="my-3 text-white/65">Demonstration store · Active</p><button onClick={() => setSection("inventory")} className="rounded-lg border border-lime-300/60 px-3 py-2">View Inventory</button></article>)}</section>}

        {section === "sales" && <section className="rounded-2xl border border-white/20 bg-black/70 p-5"><h2 className="text-2xl font-black">{role === "Receptionist" ? "Previous Transactions" : "Sales Overview"}</h2><p className="my-3 text-lime-300">Total simulated sales: {money(totalSales)}</p><div className="overflow-x-auto"><table className="w-full min-w-[500px] text-left"><thead><tr className="border-b border-white/25 text-white/60"><th className="py-3">Sale</th><th>Date</th><th>Items</th><th>Payment</th><th>Total</th></tr></thead><tbody>{sales.map((sale) => <tr key={sale.id} className="border-b border-white/10"><td className="py-3">{sale.id}</td><td>{sale.date}</td><td>{sale.items}</td><td>{sale.method}</td><td>{money(sale.total)}</td></tr>)}</tbody></table></div></section>}

      </div>

      {selected && <div role="dialog" aria-modal="true" aria-label="Edit demonstration product" className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-4"><div className="w-full max-w-md rounded-2xl border border-lime-300/40 bg-[#09170f] p-6"><h2 className="text-2xl font-bold">{selected.name}</h2><p className="mb-4 text-white/65">{selected.categoryName} · {selected.subcategory}</p><label className="block">Selling price (R)<input type="number" min="0" value={selected.sellingPrice} onChange={(event) => setSelected({ ...selected, sellingPrice: Number(event.target.value) })} className="mt-1 w-full rounded border border-white/25 bg-black/40 p-2" /></label><div className="mt-5 flex gap-2"><button onClick={() => { setProducts((items) => items.map((item) => item.id === selected.id ? selected : item)); setSelected(null); }} className="rounded bg-lime-400 px-4 py-2 font-bold text-black">Save Changes</button><button onClick={() => setSelected(null)} className="rounded border border-white/30 px-4 py-2">Close</button></div></div></div>}

    </main>
  );
}
