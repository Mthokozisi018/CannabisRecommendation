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
import { DemoFranchiseHome } from "@/components/demo/DemoFranchiseHome";
import { ReceptionistPOS } from "@/components/receptionist/pos/ReceptionistPOS";
import type { CartItem, SelectedPOSCustomer } from "@/components/receptionist/pos/pos-types";
import type { POSReceipt } from "@/lib/pos-receipt";
import type { POSPayment } from "@/lib/pos-payment";
import franchiseStyles from "@/components/franchise/Franchise.module.css";
import { categoryButtonOrder } from "@/lib/manager/options";
import type { ReceptionistProduct } from "@/lib/receptionist/products";
import { baselineProducts, baselineReceipts, baselineSales, baselineSuppliers, type DemoSale } from "@/lib/demo/frontend-data";
import { buildDemoCustomerOverview, buildDemoSalesReport, demoRevenueToday, demoSalesFilters } from "@/lib/demo/sales-report";
import { buildManagerSalesReportDefinition } from "@/lib/manager/sales-report-definition";
import { renderGreenChoiceReportCore } from "@/lib/pdf/report-template-core";
import { allSoldRows, demoCustomerShare, demoPaymentDetails, demoSupplierDirectory, demoSupplierOptions, demoSupplierOverview, demoSupplierTab, demoSupplyOverview, initialDemoSupplierLedger } from "@/lib/demo/supplier-data";
import { exportDemoSupplierStatement } from "@/lib/demo/supplier-statement";
import type { SupplierSummary } from "@/lib/manager/suppliers";
import type { OverviewFilters } from "@/lib/manager/supply-overview";
import type { DirectoryFilters, TabFilters } from "@/lib/manager/supplier-dashboard";

type Role = "Manager" | "Receptionist" | "Franchise Admin";
type Section = "overview" | "inventory" | "suppliers" | "sales" | "pos" | "stores" | "add-stock" | "staff" | "orders";
const money = (amount: number) => new Intl.NumberFormat("en-ZA", { style: "currency", currency: "ZAR" }).format(amount);

export function FrontendDemo({ initialSupplierId, initialSupplierDirectory = false }: { initialSupplierId?: string; initialSupplierDirectory?: boolean } = {}) {
  const [role, setRole] = useState<Role>("Manager");
  const [section, setSection] = useState<Section>(initialSupplierId || initialSupplierDirectory ? "suppliers" : "overview");
  const [products, setProducts] = useState(() => baselineProducts.map((item) => ({ ...item })));
  const [suppliers, setSuppliers] = useState(() => baselineSuppliers.map((item) => ({ ...item })));
  const [supplierLedger, setSupplierLedger] = useState(() => initialDemoSupplierLedger(baselineProducts, baselineReceipts));
  const [selectedSupplierId, setSelectedSupplierId] = useState<string | null>(initialSupplierId ?? null);
  const [sales, setSales] = useState<DemoSale[]>(() => baselineSales.map((item) => ({ ...item })));
  const [receipts, setReceipts] = useState<POSReceipt[]>(() => baselineReceipts.map((item) => ({ ...item })));
  const [customers, setCustomers] = useState<SelectedPOSCustomer[]>([{ id: "demo-customer-1", firstName: "Demo", surname: "Customer", fullName: "Demo Customer", phoneNumber: "082 000 0000" }]);
  const checkoutIds = useRef(new Set<string>());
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
    setSuppliers(baselineSuppliers.map((item) => ({ ...item })));
    setSupplierLedger(initialDemoSupplierLedger(baselineProducts, baselineReceipts));
    setSelectedSupplierId(null);
    setSales(baselineSales.map((item) => ({ ...item })));
    setReceipts(baselineReceipts.map((item) => ({ ...item })));
    setCustomers([{ id: "demo-customer-1", firstName: "Demo", surname: "Customer", fullName: "Demo Customer", phoneNumber: "082 000 0000" }]);
    checkoutIds.current.clear();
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

  function openManagerAction(key: "products" | "inventory" | "suppliers" | "orders" | "staff" | "sales" | "serve") {
    const destination: Record<typeof key, Section> = { products: "add-stock", inventory: "inventory", suppliers: "suppliers", orders: "orders", staff: "staff", sales: "sales", serve: "pos" };
    if (key === "suppliers") window.history.pushState({}, "", "/demo/suppliers");
    setQuery("");
    setCategory("All");
    setSection(destination[key]);
  }

  function changeStock(id: string, delta: number) {
    setProducts((items) => items.map((item) => item.id === id ? { ...item, quantityAvailable: Math.max(0, item.quantityAvailable + delta) } : item));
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
      setSales((items) => [{ id, date: receipt.created_at.slice(0, 10), total, items: input.items.reduce((sum, item) => sum + item.quantity, 0), method: input.payment.method }, ...items]);
      setReceipts((items) => [receipt, ...items]);
    }
    return receipt;
  }

  function amendDemoReceipt(input: { saleId: string; kind: "payment_correction" | "refund"; payment: POSPayment; reason: string }): POSReceipt | null {
    const original = receipts.find((item) => item.id === input.saleId);
    if (!original) return null;
    const updated: POSReceipt = { ...original, version: original.version + 1, payment_method: input.kind === "refund" ? original.payment_method : input.payment.method, cash_amount: input.kind === "refund" ? original.cash_amount : input.payment.cashAmount, card_amount: input.kind === "refund" ? original.card_amount : input.payment.cardAmount, refunded_amount: input.kind === "refund" ? original.total : original.refunded_amount, events: [...original.events, { id: crypto.randomUUID(), kind: input.kind, reason: input.reason, actor_name: "Demo Receptionist", created_at: new Date().toISOString(), before_payment: { method: original.payment_method ?? "cash", cashAmount: original.cash_amount ?? 0, cardAmount: original.card_amount ?? 0 }, after_payment: input.payment, amount: input.kind === "refund" ? original.total : 0 }] };
    setReceipts((items) => items.map((item) => item.id === input.saleId ? updated : item));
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
    const posCategories = categories.filter((name) => name !== "All").map((name) => ({ name, slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"), count: products.filter((item) => item.categoryName === name).length })).sort((a, b) => categoryButtonOrder(a.name) - categoryButtonOrder(b.name));
    return <main className="relative isolate min-h-screen text-white">
      <DashboardBackdrop variant="receptionist" />
      <ReceptionistPOS products={products} categories={posCategories} profileLabel="Demo Receptionist" storeName="GreenChoice Demo Store" isDemo demoCustomers={customers} demoReceipts={receipts} onDemoRegisterCustomer={registerDemoCustomer} onDemoSale={completeDemoSale} onDemoAmendReceipt={amendDemoReceipt} onBackToDashboard={() => chooseRole("Manager")} headerActions={<>
        <details className="relative z-50 text-white"><summary className="inline-flex h-10 cursor-pointer list-none items-center rounded-lg border border-emerald-400/30 bg-[#050b08] px-3 text-xs font-bold hover:border-emerald-300/75">Switch Role</summary><div className="absolute right-0 top-full mt-2 flex w-52 flex-col gap-3 rounded-xl border border-white/20 bg-[#07140d] p-3 shadow-2xl"><label className="text-xs font-semibold" htmlFor="demo-pos-role">Switch Role</label><select id="demo-pos-role" value={role} onChange={(event) => chooseRole(event.target.value as Role)} className="rounded-lg border border-white/25 bg-[#0b1b13] px-3 py-2 text-white"><option>Manager</option><option>Receptionist</option><option>Franchise Admin</option></select><button onClick={reset} className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/25 px-3 py-2 text-sm font-semibold"><RotateCcw size={16} /> Reset Demo</button></div></details>
        <a href="https://greenchoice-website.vercel.app/contact" className="inline-flex h-10 items-center rounded-lg border border-emerald-400/30 bg-[#050b08] px-3 text-xs font-bold text-white hover:border-emerald-300/75">Send Enquiry</a>
      </>} />
    </main>;
  }

  if (role === "Manager" && section === "suppliers") {
    const directoryFilters: DirectoryFilters = { search: "", supplyType: "", sort: "asc", page: 1, pageSize: 25 };
    const overviewFilters: OverviewFilters = { period: "all", supplier: "all", recordedBy: "all", category: "all", page: 1 };
    const tabFilters: TabFilters = { search: "", category: "", packaging: "", supplyType: "", paymentStatus: "", page: 1, pageSize: 25 };
    const selectedSupplier = supplierLedger.suppliers.find((item) => item.profile.id === selectedSupplierId);
    const controls = <details className="fixed bottom-4 right-4 z-50 rounded-xl border border-lime-300/40 bg-black/85 text-white shadow-xl"><summary className="cursor-pointer list-none px-4 py-2 text-xs font-bold text-lime-300">Live Demo</summary><div className="absolute bottom-full right-0 mb-2 flex w-56 flex-col gap-2 rounded-xl border border-white/20 bg-[#07140d] p-3"><label htmlFor="demo-supplier-role">Switch Role</label><select id="demo-supplier-role" value={role} onChange={(event) => chooseRole(event.target.value as Role)} className="rounded border border-white/25 bg-[#0b1b13] p-2"><option>Manager</option><option>Receptionist</option><option>Franchise Admin</option></select><button onClick={reset} className="rounded border border-white/25 p-2 text-left">Reset Demo</button><a href="https://greenchoice-website.vercel.app/contact" className="rounded border border-white/25 p-2">Send Enquiry</a></div></details>;
    if (selectedSupplier) {
      const supplierId = selectedSupplier.profile.id;
      const ownProducts = new Set(selectedSupplier.profile.products.map((item) => item.id));
      return <><SupplierScene><SupplierDashboard supplierId={supplierId} supplyType={selectedSupplier.supplyType} initialOverview={demoSupplierOverview(supplierLedger, supplierId, products, receipts)} options={demoSupplierOptions(supplierLedger, supplierId, products)} initialTab={demoSupplierTab(supplierLedger, supplierId, "sold", tabFilters, products, receipts)} demo={{
        onBack: closeSupplier, overview: () => demoSupplierOverview(supplierLedger, supplierId, products, receipts),
        getTab: (tab, filters) => demoSupplierTab(supplierLedger, supplierId, tab, filters, products, receipts),
        getOpenSales: () => allSoldRows(supplierLedger, products, receipts).filter((row) => row.supply_type === "consignment" && row.net_liability > row.allocated_payment && products.some((product) => ownProducts.has(product.id) && product.name === row.product_name && product.categoryName === row.category)),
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
    return <ManagerSalesOverviewUI initialReport={buildDemoSalesReport(receipts, demoSalesFilters())} demo={{
      buildReport: (filters, includeAll) => buildDemoSalesReport(receipts, filters, includeAll),
      buildCustomers: (input) => buildDemoCustomerOverview(receipts, input),
      exportPdf: async (filters) => {
        const report = buildDemoSalesReport(receipts, filters, true);
        const response = await fetch("/branding/greenchoice-logo.png");
        if (!response.ok) throw new Error("Demo logo unavailable");
        const bytes = await renderGreenChoiceReportCore(buildManagerSalesReportDefinition({ report, storeName: "GreenChoice Demo Store", generatedAt: new Date() }), new Uint8Array(await response.arrayBuffer()));
        return new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
      },
      receipts, amendReceipt: amendDemoReceipt, onBack: () => setSection("overview"),
      controls: <details className="fixed bottom-4 right-4 z-50 rounded-xl border border-lime-300/40 bg-black/85 text-white shadow-xl"><summary className="cursor-pointer list-none px-4 py-2 text-xs font-bold text-lime-300">Live Demo</summary><div className="absolute bottom-full right-0 mb-2 flex w-56 flex-col gap-2 rounded-xl border border-white/20 bg-[#07140d] p-3"><label htmlFor="demo-sales-role">Switch Role</label><select id="demo-sales-role" value={role} onChange={(event) => chooseRole(event.target.value as Role)} className="rounded border border-white/25 bg-[#0b1b13] p-2"><option>Manager</option><option>Receptionist</option><option>Franchise Admin</option></select><button onClick={reset} className="rounded border border-white/25 p-2 text-left">Reset Demo</button><a href="https://greenchoice-website.vercel.app/contact" className="rounded border border-white/25 p-2">Send Enquiry</a></div></details>
    }} />;
  }

  if (role === "Franchise Admin" && section === "overview") {
    return <main className={franchiseStyles.shell}>
      <DashboardBackdrop variant="manager" image="/images/franchise/dashboard-wallpaper.webp" />
      <header className={franchiseStyles.header}>
        <span className={franchiseStyles.brand}><span>Green</span>Choice</span>
        <span className={franchiseStyles.headerIdentity}><span>Franchise Admin</span><span className={franchiseStyles.headerRole}>Franchise Administrator</span></span>
      </header>
      <DemoFranchiseHome salesToday={totalSales} onAction={(action) => setSection(action === "sales" ? "sales" : action === "supply" ? "suppliers" : "stores")} />
      <details className="fixed right-4 bottom-4 z-[90] rounded-full border border-lime-300/40 bg-black/80 text-white shadow-xl">
        <summary className="cursor-pointer list-none px-4 py-3 text-xs font-black uppercase tracking-wider text-lime-300">Live Demo</summary>
        <div className="absolute bottom-full right-0 mb-2 flex w-64 flex-col gap-3 rounded-xl border border-white/20 bg-[#07140d]/95 p-4 shadow-2xl"><label htmlFor="demo-franchise-role">Switch Role</label><select id="demo-franchise-role" value={role} onChange={(event) => chooseRole(event.target.value as Role)} className="rounded-lg border border-white/25 bg-[#0b1b13] px-3 py-2 text-white"><option>Manager</option><option>Receptionist</option><option>Franchise Admin</option></select><button onClick={reset} className="rounded-lg border border-white/25 px-3 py-2 text-sm font-semibold">Reset Demo</button></div>
      </details>
    </main>;
  }

  return (
    <main className={managerHome ? "gc-manager-dashboard-page relative isolate flex min-h-screen items-start px-4 pb-8 pt-20 text-white sm:px-6 sm:pt-10 lg:px-[clamp(2rem,8vw,8.5rem)] lg:pt-[clamp(3rem,10vh,7rem)]" : "relative isolate min-h-screen px-4 pb-12 pt-6 text-white sm:px-6 lg:px-10"}>
      <DashboardBackdrop variant={role === "Receptionist" ? "receptionist" : role === "Franchise Admin" ? "admin" : "manager"} />
      <div className={managerHome ? "gc-manager-dashboard-shell mx-auto flex w-full max-w-[1180px] flex-col items-center" : "mx-auto w-full max-w-[1500px]"}>
        <header className={managerHome ? "absolute right-4 top-4 z-30 flex flex-wrap items-center justify-end gap-2 sm:right-6 sm:top-6" : "flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/15 bg-black/65 px-5 py-4 backdrop-blur-xl"}>
          {!managerHome && <div><p className="text-xs font-black uppercase tracking-[0.2em] text-lime-300">GreenChoice · Live Demo</p><h1 className="text-2xl font-black">{role}</h1></div>}
          {managerHome ? <details className="relative"><summary className="cursor-pointer list-none rounded-full border border-lime-300/40 bg-black/75 px-4 py-3 text-xs font-black uppercase tracking-wider text-lime-300">Live Demo</summary><div className="absolute right-0 top-full mt-2 flex w-64 flex-col gap-3 rounded-xl border border-white/20 bg-[#07140d]/95 p-4 shadow-2xl"><label className="text-sm font-semibold" htmlFor="demo-role">Switch Role</label><select id="demo-role" value={role} onChange={(event) => chooseRole(event.target.value as Role)} className="rounded-lg border border-white/25 bg-[#0b1b13] px-3 py-2 text-white"><option>Manager</option><option>Receptionist</option><option>Franchise Admin</option></select><button onClick={reset} className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/25 px-3 py-2 text-sm font-semibold"><RotateCcw size={16} /> Reset Demo</button><a href="https://greenchoice-website.vercel.app/" className="rounded-lg bg-lime-400 px-3 py-2 text-center text-sm font-black text-[#081307]">Get GreenChoice</a></div></details> : <div className="flex flex-wrap items-center gap-2">{role === "Manager" && <button onClick={() => setSection("overview")} className="rounded-lg border border-white/25 bg-black/70 px-3 py-2 text-sm font-semibold">Back to Dashboard</button>}<label className="text-sm font-semibold" htmlFor="demo-role">Switch Role</label><select id="demo-role" value={role} onChange={(event) => chooseRole(event.target.value as Role)} className="rounded-lg border border-white/25 bg-[#0b1b13] px-3 py-2 text-white"><option>Manager</option><option>Receptionist</option><option>Franchise Admin</option></select><button onClick={reset} className="inline-flex items-center gap-2 rounded-lg border border-white/25 bg-black/70 px-3 py-2 text-sm font-semibold hover:border-lime-300"><RotateCcw size={16} /> Reset Demo</button><a href="https://greenchoice-website.vercel.app/" className="rounded-lg bg-lime-400 px-3 py-2 text-sm font-black text-[#081307]">Get GreenChoice</a></div>}
        </header>
        <p role="status" className={managerHome ? "sr-only" : "mt-3 rounded-lg border border-lime-300/25 bg-black/50 px-4 py-2 text-sm text-white/80"}>{notice}</p>
        {role !== "Manager" && <nav aria-label="Demo pages" className="my-6 flex flex-wrap gap-2">{navigation.map(([id, label, Icon]) => <button key={id} onClick={() => setSection(id)} aria-current={section === id ? "page" : undefined} className={`inline-flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-bold backdrop-blur ${section === id ? "border-lime-300 bg-lime-400/20 text-lime-100" : "border-white/20 bg-black/55 hover:border-lime-300/60"}`}><Icon size={18} />{label}</button>)}</nav>}

        {managerHome && <><ManagerWelcomePanel greeting="Good morning," managerName="Manager" roleLabel="Store Manager" totalSalesToday={salesToday} /><ManagerDashboardActions pendingOrdersEnabled pendingOrderCount={0} hrefOverrides={{ orders: "/demo", products: "/demo", inventory: "/demo", suppliers: "/demo", staff: "/demo", sales: "/demo", serve: "/demo" }} onAction={openManagerAction} /></>}

        {section === "orders" && <section className="rounded-2xl border border-white/20 bg-black/70 p-5"><h2 className="text-2xl font-black">Pending Orders</h2><p className="mt-3 text-white/70">There are no pending demonstration orders. Completed simulated sales appear in Sales Overview.</p><button onClick={() => setSection("sales")} className="mt-5 rounded-lg border border-lime-300/50 px-4 py-2">Open Sales Overview</button></section>}

        {section === "staff" && <section className="rounded-2xl border border-white/20 bg-black/70 p-5"><h2 className="text-2xl font-black">Manage Staff</h2><p className="mt-2 text-white/65">Fictional demonstration staff</p><div className="mt-5 grid gap-3 sm:grid-cols-2">{[{ name: "Demo Manager", role: "Manager" }, { name: "Demo Receptionist", role: "Receptionist" }].map((person) => <article key={person.name} className="rounded-xl border border-white/20 bg-white/5 p-5"><h3 className="text-lg font-bold">{person.name}</h3><p className="text-white/65">{person.role} · Active</p><button onClick={() => chooseRole(person.role as Role)} className="mt-4 rounded-lg border border-lime-300/50 px-3 py-2">Explore {person.role} View</button></article>)}</div></section>}

        {section === "add-stock" && <section className="mx-auto w-full max-w-[880px] rounded-2xl border border-white/20 bg-black/70 p-5"><h2 className="text-2xl font-black">Add Stock</h2><p className="mt-2 text-white/65">Register a simulated delivery for the demo store.</p><form className="mt-6 grid gap-4" onSubmit={(event) => { event.preventDefault(); if (!stockProductId || !Number.isSafeInteger(stockAmount) || stockAmount <= 0) return; changeStock(stockProductId, stockAmount); setNotice(`Added ${stockAmount} demonstration units.`); setSection("inventory"); }}><label className="grid gap-1 text-sm font-bold">Product<select value={stockProductId} onChange={(event) => setStockProductId(event.target.value)} className="rounded-lg border border-white/25 bg-[#0b1b13] p-3">{products.map((product) => <option key={product.id} value={product.id}>{product.name} · {product.categoryName}</option>)}</select></label><label className="grid gap-1 text-sm font-bold">Quantity<input type="number" min="1" step="1" value={stockAmount} onChange={(event) => setStockAmount(Number(event.target.value))} className="rounded-lg border border-white/25 bg-black/40 p-3" /></label><button type="submit" className="rounded-lg bg-lime-400 px-4 py-3 font-black text-black">Add Stock</button></form></section>}

        {section === "inventory" && <section className="rounded-2xl border border-white/20 bg-black/70 p-5"><h2 className="mb-4 text-2xl font-black">{role === "Franchise Admin" ? "Franchise Inventory" : "Manage Inventory"}</h2><div className="mb-4 flex flex-wrap gap-3"><input aria-label="Search inventory" placeholder="Search products" value={query} onChange={(event) => setQuery(event.target.value)} className="min-w-56 flex-1 rounded-lg border border-white/20 bg-black/40 px-3 py-2" /><select aria-label="Filter category" value={category} onChange={(event) => setCategory(event.target.value)} className="rounded-lg border border-white/20 bg-[#0b1b13] px-3 py-2">{categories.map((item) => <option key={item}>{item}</option>)}</select></div><div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead className="border-b border-white/25 text-white/60"><tr><th className="py-3">Product</th><th>Category</th><th>Price</th><th>Bank & Floor</th><th>Actions</th></tr></thead><tbody>{visible.map((product) => <tr key={product.id} className="border-b border-white/10"><td className="py-3 font-bold">{product.name}</td><td>{product.categoryName} · {product.subcategory}</td><td>{money(product.sellingPrice)}</td><td>{product.quantityAvailable} units</td><td className="space-x-2"><button onClick={() => changeStock(product.id, 1)} className="rounded border border-lime-300/50 px-2 py-1">Add Stock</button><button onClick={() => changeStock(product.id, -1)} className="rounded border border-white/30 px-2 py-1">Transfer</button><button onClick={() => setSelected(product)} className="rounded border border-white/30 px-2 py-1">Edit</button></td></tr>)}</tbody></table></div></section>}

        {section === "suppliers" && <section className="rounded-2xl border border-white/20 bg-black/70 p-5"><h2 className="mb-4 text-2xl font-black">Supplier Management</h2><div className="grid gap-4 md:grid-cols-3">{suppliers.map((supplier) => <article key={supplier.id} className="rounded-xl border border-white/20 bg-white/5 p-5"><h3 className="text-xl font-bold">{supplier.name}</h3><p className="text-white/60">{supplier.category}</p><p className="my-4">Outstanding: {money(supplier.balance)}</p><button onClick={() => { setSuppliers((items) => items.map((item) => item.id === supplier.id ? { ...item, balance: Math.max(0, item.balance - 100) } : item)); setNotice(`Simulated R100 supplier payment recorded for ${supplier.name}.`); }} className="rounded-lg border border-lime-300/60 px-3 py-2 font-semibold">Record R100 Payment</button></article>)}</div></section>}

        {section === "stores" && <section className="grid gap-4 md:grid-cols-2">{["GreenChoice Demo Store", "GreenChoice Sample Branch"].map((name) => <article key={name} className="rounded-2xl border border-white/20 bg-black/70 p-6"><Crown className="mb-4 text-lime-300" /><h2 className="text-2xl font-black">{name}</h2><p className="my-3 text-white/65">Demonstration store · Active</p><button onClick={() => setSection("inventory")} className="rounded-lg border border-lime-300/60 px-3 py-2">View Inventory</button></article>)}</section>}

        {section === "sales" && <section className="rounded-2xl border border-white/20 bg-black/70 p-5"><h2 className="text-2xl font-black">{role === "Receptionist" ? "Previous Transactions" : "Sales Overview"}</h2><p className="my-3 text-lime-300">Total simulated sales: {money(totalSales)}</p><div className="overflow-x-auto"><table className="w-full min-w-[500px] text-left"><thead><tr className="border-b border-white/25 text-white/60"><th className="py-3">Sale</th><th>Date</th><th>Items</th><th>Payment</th><th>Total</th></tr></thead><tbody>{sales.map((sale) => <tr key={sale.id} className="border-b border-white/10"><td className="py-3">{sale.id}</td><td>{sale.date}</td><td>{sale.items}</td><td>{sale.method}</td><td>{money(sale.total)}</td></tr>)}</tbody></table></div></section>}

      </div>

      {selected && <div role="dialog" aria-modal="true" aria-label="Edit demonstration product" className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-4"><div className="w-full max-w-md rounded-2xl border border-lime-300/40 bg-[#09170f] p-6"><h2 className="text-2xl font-bold">{selected.name}</h2><p className="mb-4 text-white/65">{selected.categoryName} · {selected.subcategory}</p><label className="block">Selling price (R)<input type="number" min="0" value={selected.sellingPrice} onChange={(event) => setSelected({ ...selected, sellingPrice: Number(event.target.value) })} className="mt-1 w-full rounded border border-white/25 bg-black/40 p-2" /></label><div className="mt-5 flex gap-2"><button onClick={() => { setProducts((items) => items.map((item) => item.id === selected.id ? selected : item)); setSelected(null); }} className="rounded bg-lime-400 px-4 py-2 font-bold text-black">Save Changes</button><button onClick={() => setSelected(null)} className="rounded border border-white/30 px-4 py-2">Close</button></div></div></div>}

    </main>
  );
}
