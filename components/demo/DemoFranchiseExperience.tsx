"use client";

import { useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { ChartColumn, Crown, Store, Truck, Users } from "lucide-react";
import { DashboardBackdrop } from "@/components/DashboardBackdrop";
import { DashboardActionCard, type CardTone } from "@/components/manager/ManagerDashboardActions";
import { LoggedInManagers } from "@/components/franchise/LoggedInManagers";
import { FranchiseDashboardBack } from "@/components/franchise/FranchiseDashboardBack";
import { FranchiseSalesOverview } from "@/components/franchise/FranchiseSalesOverview";
import { StoreSalesOverview } from "@/components/franchise/StoreSalesOverview";
import { StoreDirectory } from "@/components/franchise/StoreDirectory";
import { StoreManagement } from "@/components/franchise/StoreManagement";
import { StoreForm } from "@/components/franchise/Forms";
import { MasterSupplyPage, type SupplyMode } from "@/components/master-supply/MasterSupplyPage";
import { SupplyDemoProvider } from "@/components/master-supply/shared";
import { applySupplyDemoAction } from "@/lib/master-supply/demo-action";
import type { SupplyAction } from "@/app/dashboard/franchise/supply/actions";
import type { SupplySnapshot } from "@/lib/master-supply/data";
import type { FranchiseActionState, FranchiseStaff, FranchiseStore, LoginRecord } from "@/lib/franchise/types";
import { storeSchema } from "@/lib/franchise/validation";
import { overviewPeriod } from "@/lib/franchise/overview-periods";
import { demoFranchiseDaily, demoFranchiseKpis, demoFranchiseLoginPage, demoFranchiseStoreDetails, type DemoFranchiseSale } from "@/lib/demo/franchise-data";
import { datePartsInTimeZone } from "@/lib/manager/report-calendar";
import { money } from "@/components/franchise/UI";
import styles from "@/components/franchise/Franchise.module.css";

type Page = "home" | "sales" | "store-sales" | "stores" | "store" | "add-store" | "supply";
type Props = {
  stores: FranchiseStore[]; setStores: Dispatch<SetStateAction<FranchiseStore[]>>;
  staff: FranchiseStaff[]; setStaff: Dispatch<SetStateAction<FranchiseStaff[]>>;
  logins: LoginRecord[]; sales: DemoFranchiseSale[];
  supply: SupplySnapshot; setSupply: Dispatch<SetStateAction<SupplySnapshot>>;
  onSwitchRole: (role: "Manager" | "Receptionist" | "Franchise Admin") => void;
  onReset: () => void;
};

export function DemoFranchiseExperience({ stores, setStores, staff, setStaff, logins, sales, supply, setSupply, onSwitchRole, onReset }: Props) {
  const [page, setPage] = useState<Page>("home");
  const [storeId, setStoreId] = useState<string | null>(null);
  const [supplyMode, setSupplyMode] = useState<SupplyMode>("overview");
  const [requestId, setRequestId] = useState<string | undefined>();
  const [menuOpen, setMenuOpen] = useState(false);
  const now = new Date(); const nowIso = now.toISOString();
  const period = overviewPeriod("month", {}, now);
  const daily = useMemo(() => demoFranchiseDaily(sales), [sales]);
  const historyStart = daily.from;
  const selectedStore = stores.find(store => store.id === storeId);
  const storePeople = staff.filter(person => person.store_id === storeId);

  function navigateSupply(path: string) {
    const url = new URL(path, "https://demo.example.test");
    if (url.pathname === "/dashboard/franchise") { setPage("home"); return; }
    if (url.pathname === "/dashboard/franchise/supply") { setSupplyMode("overview"); setPage("supply"); return; }
    const store = /^\/dashboard\/franchise\/supply\/stores\/([^/]+)$/.exec(url.pathname);
    if (store) { setStoreId(decodeURIComponent(store[1])); setSupplyMode("store"); setPage("supply"); return; }
    const mode = url.pathname.split("/").at(-1);
    if (["inventory", "distribute", "history", "requests"].includes(mode || "")) {
      setSupplyMode(mode as SupplyMode); setRequestId(url.searchParams.get("requestId") || undefined);
      setStoreId(url.searchParams.get("storeId")); setPage("supply");
    }
  }
  function runSupply(action: SupplyAction, payload: unknown) {
    try {
      const next = structuredClone(supply);
      const input = action === "create_product" && payload instanceof FormData ? {
        id: String(payload.get("id") || crypto.randomUUID()), sku: `DEMO-${String(payload.get("id") || "").slice(0, 8)}`,
        name: String(payload.get("name") || ""), category: String(payload.get("category") || ""),
        subcategory: String(payload.get("subcategory") || ""), strainType: String(payload.get("strainType") || ""),
        cultivationType: String(payload.get("cultivationType") || ""), supplierCostPrice: Number(payload.get("supplierCostPrice")),
        price: Number(payload.get("price")), quantity: Number(payload.get("quantity")),
        imageUrl: payload.get("productImage") instanceof File && (payload.get("productImage") as File).size > 0 ? URL.createObjectURL(payload.get("productImage") as File) : "",
        description: "",
      } : payload;
      const id = applySupplyDemoAction(next, action, input, "demo-franchise-admin");
      setSupply(next);
      return { ok: true as const, id, message: "Saved in this demo.", sku: action === "create_product" ? (input as { sku: string }).sku : undefined, imageUrl: action === "create_product" ? (input as { imageUrl: string }).imageUrl : undefined };
    } catch (error) { return { ok: false as const, message: error instanceof Error ? error.message : "Could not update demo supply." }; }
  }
  function saveStore(form: FormData, existing?: FranchiseStore): FranchiseActionState {
    const input = { name: String(form.get("name") || ""), phone: String(form.get("phone") || ""), email: String(form.get("email") || ""), address: String(form.get("address") || ""), city: String(form.get("city") || ""), province: String(form.get("province") || ""), postalCode: String(form.get("postalCode") || "") };
    const parsed = storeSchema.safeParse(input);
    if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message || "Check the store fields." };
    if (stores.some(item => item.id !== existing?.id && item.name.toLowerCase() === parsed.data.name.toLowerCase())) return { ok: false, message: "A store with this name already exists." };
    const id = existing?.id ?? `demo-franchise-store-${crypto.randomUUID()}`;
    const active = existing ? String(form.get("active")) === "true" : true;
    const hours = existing && form.get("openingHours") ? JSON.parse(String(form.get("openingHours"))) as FranchiseStore["opening_hours"] : existing?.opening_hours ?? null;
    const next: FranchiseStore = { id, franchise_id: "demo-franchise", name: parsed.data.name, slug: parsed.data.name.toLowerCase().replace(/[^a-z0-9]+/g, "-"), is_active: active,
      store_access_status: active ? "active" : "inactive", physical_store_address: parsed.data.address, city: parsed.data.city, province: parsed.data.province,
      postal_code: parsed.data.postalCode, store_phone_number: parsed.data.phone, store_contact_email: parsed.data.email || null,
      store_image_url: existing?.store_image_url ?? "/images/franchise/store-default.png", opening_hours: hours, created_at: existing?.created_at ?? new Date().toISOString() };
    setStores(items => existing ? items.map(item => item.id === id ? next : item) : [...items, next]);
    setSupply(current => ({ ...current, stores: existing ? current.stores.map(item => item.id === id ? next : item) : [...current.stores, next] }));
    setSupply(current => ({ ...current, stores: existing ? current.stores.map(item => item.id === id ? next : item) : [...current.stores, next] }));
    return { ok: true, id, message: existing ? "Demo store settings saved." : "Fictional store registered in this demo." };
  }
  function createStaff(targetStoreId: string, role: "manager" | "receptionist", form: FormData): FranchiseActionState {
    const first = String(form.get("firstName") || "").trim(); const surname = String(form.get("surname") || "").trim();
    if (first.length < 2 || surname.length < 2) return { ok: false, message: "Enter a first name and surname." };
    if (staff.filter(person => person.store_id === targetStoreId && person.role === role && person.account_status !== "deactivated").length >= (role === "manager" ? 3 : 5)) return { ok: false, message: "This store has reached its staff limit." };
    const id = `demo-franchise-staff-${crypto.randomUUID()}`;
    setStaff(items => [...items, { id, auth_user_id: id, store_id: targetStoreId, full_name: `${first} ${surname}`, first_name: first, surname,
      email: `${id}@example.test`, phone_number: null, mobile_number: null, role, account_status: "active", assigned_at: new Date().toISOString(), created_at: new Date().toISOString() }]);
    return { ok: true, id, message: `Fictional ${role} added to this store.` };
  }
  function updateStaff(id: string, action: string, form: FormData): FranchiseActionState {
    const person = staff.find(item => item.id === id);
    if (!person) return { ok: false, message: "Staff record not found." };
    if (!["edit_staff", "restrict_staff", "reactivate_staff", "deactivate_staff", "remove_manager"].includes(action)) return { ok: false, message: "That action is unavailable in this demo." };
    const first = String(form.get("firstName") || person.first_name || "").trim(); const surname = String(form.get("surname") || person.surname || "").trim();
    if (action === "edit_staff" && (first.length < 2 || surname.length < 2)) return { ok: false, message: "Enter a valid first name and surname." };
    const status = action === "restrict_staff" ? "restricted" : action === "reactivate_staff" ? "active" : action === "deactivate_staff" || action === "remove_manager" ? "deactivated" : person.account_status;
    setStaff(items => items.map(item => item.id === id ? { ...item, account_status: status, first_name: first, surname, full_name: `${first} ${surname}` } : item));
    return { ok: true, message: "Demo staff record updated." };
  }
  function imageStore(file: File): FranchiseActionState {
    if (!storeId || !["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 6 * 1024 * 1024) return { ok: false, message: "Choose a JPEG, PNG or WebP image up to 6 MB." };
    const url = URL.createObjectURL(file);
    setStores(items => items.map(item => item.id === storeId ? { ...item, store_image_url: url } : item));
    setSupply(current => ({ ...current, stores: current.stores.map(item => item.id === storeId ? { ...item, store_image_url: url } : item) }));
    return { ok: true, message: "Demo store image updated for this session." };
  }
  const controls = <details open={menuOpen} onToggle={event => setMenuOpen(event.currentTarget.open)} className="fixed bottom-4 right-4 z-[90] rounded-xl border border-lime-300/40 bg-black/85 text-white shadow-xl"><summary className="cursor-pointer list-none px-4 py-2 text-xs font-bold text-lime-300">Live Demo</summary><div className="absolute bottom-full right-0 mb-2 flex w-52 flex-col gap-2 rounded-xl border border-white/20 bg-[#07140d] p-3"><label htmlFor="demo-franchise-role" className="text-xs font-semibold">Switch Role</label><select id="demo-franchise-role" value="Franchise Admin" onChange={event => onSwitchRole(event.target.value as Props["onSwitchRole"] extends (value: infer V) => void ? V : never)} className="rounded border border-white/25 bg-[#0b1b13] p-2 text-sm"><option>Manager</option><option>Receptionist</option><option>Franchise Admin</option></select><button onClick={onReset} className="rounded border border-white/25 p-2 text-left text-sm">Reset Demo</button><a href="https://greenchoice-website.vercel.app/contact" className="rounded border border-white/25 p-2 text-sm">Send Enquiry</a></div></details>;
  const goBack = () => { if (page === "store" || page === "add-store") setPage("stores"); else if (page === "store-sales") setPage("sales"); else setPage("home"); };
  const activeManagers = staff.filter(person => person.role === "manager" && person.account_status === "active");
  const today = datePartsInTimeZone(now);
  const salesToday = sales.filter(item => { const d = datePartsInTimeZone(new Date(item.receipt.created_at)); return d.year === today.year && d.month === today.month && d.day === today.day; }).reduce((sum, item) => sum + item.receipt.total - item.receipt.refunded_amount, 0);
  const cards = [
    { title: "Add Store", icon: Store, tone: "green" as CardTone, color: styles.navEmerald, page: "add-store" as Page },
    { title: "Manage Store", icon: Users, tone: "blue" as CardTone, color: styles.navRoyalBlue, page: "stores" as Page },
    { title: "Master Supply Management", icon: Truck, tone: "purple" as CardTone, color: styles.navViolet, page: "supply" as Page },
    { title: "Sales and Performance", icon: ChartColumn, tone: "amber" as CardTone, color: styles.navOrange, page: "sales" as Page }
  ];
  return <main className={styles.shell}>
    <DashboardBackdrop variant="manager" image="/images/franchise/dashboard-wallpaper.webp" />
    <header className={styles.header}><button type="button" onClick={() => setPage("home")} className={styles.brand}><span>Green</span>Choice</button><div className={styles.nav}><span className={styles.headerIdentity}><span>Showcase Administrator</span><span className={styles.headerRole}>Franchise Administrator</span></span><button className={styles.button} onClick={() => setMenuOpen(true)}>Sign out</button></div></header>
    <aside className={styles.demoNotice} aria-label="Demonstration data notice">Demonstration account: stores, customers, products, sales, and supply are fictional. Sales figures do not represent real revenue or payments.</aside>
    {page !== "home" && page !== "supply" ? <FranchiseDashboardBack demo={{ page, onBack: goBack }} /> : null}
    {page === "home" ? <div className={styles.home}>
      <section className={`${styles.panel} ${styles.welcome}`}><div><div className={styles.identity}><span className={styles.roundIcon}><Crown size={38} /></span><div><p className={styles.greeting}>Good {today.hour < 12 ? "morning" : today.hour < 18 ? "afternoon" : "evening"},</p><h1>Showcase Administrator</h1><p>You&apos;re logged in as <strong className={styles.accent}>Franchise Administrator</strong></p></div></div><div className={styles.franchiseName}><h2>GreenChoice Demo Franchise</h2></div></div><div><div className={styles.compact}><p>Total Franchise Sales Today</p><strong>{money(salesToday)}</strong></div><LoggedInManagers managers={activeManagers.slice(0, 5).map(manager => ({ id: manager.id, name: manager.full_name || manager.email }))} activeManagers={activeManagers.length} /></div></section>
      <nav aria-label="Franchise main navigation" className="mx-auto mt-8 grid w-full max-w-[200px] grid-cols-1 justify-items-center gap-5 min-[361px]:max-w-[24rem] min-[361px]:grid-cols-2 sm:max-w-[440px] sm:gap-6 lg:max-w-[880px] lg:grid-cols-4">{cards.map(card => <DashboardActionCard key={card.page} title={card.title} href="/demo" icon={card.icon} tone={card.tone} className={`${styles.franchiseNavCard} ${card.color}`} hoverLift={false} onClick={event => { event.preventDefault(); if (card.page === "supply") setSupplyMode("overview"); setPage(card.page); }} />)}</nav>
    </div> : null}
    {page === "sales" ? <FranchiseSalesOverview snapshot={daily} historyStart={historyStart} now={nowIso} tablePeriod={period} kpis={demoFranchiseKpis(sales)} stores={stores.map(store => ({ store, customers: demoFranchiseKpis(sales, store.id)[3].value, managers: staff.filter(person => person.store_id === store.id && person.role === "manager").map(person => ({ id: person.id, full_name: person.full_name, email: person.email })) }))} demo={{ loadRange: async range => demoFranchiseDaily(sales, range), onStore: id => { setStoreId(id); setPage("store-sales"); } }} /> : null}
    {page === "store-sales" && selectedStore ? <StoreSalesOverview key={selectedStore.id} store={selectedStore} managers={storePeople.filter(person => person.role === "manager").map(person => person.full_name || person.email).join(", ")} snapshot={demoFranchiseDaily(sales, undefined, selectedStore.id)} historyStart={historyStart} now={nowIso} details={demoFranchiseStoreDetails(sales, selectedStore.id, period)} kpis={demoFranchiseKpis(sales, selectedStore.id)} lowStock={supply.stocks.filter(stock => stock.store_id === selectedStore.id && stock.quantity < 20).map(stock => ({ id: stock.master_product_id, name: supply.products.find(product => product.id === stock.master_product_id)?.name ?? "Product", quantity: stock.quantity, threshold: 20 }))} demo={{ loadRevenue: async range => demoFranchiseDaily(sales, range, selectedStore.id), loadDetails: async range => demoFranchiseStoreDetails(sales, selectedStore.id, range) }} /> : null}
    {page === "stores" ? <StoreDirectory stores={stores} staff={staff} demo={{ onManage: id => { setStoreId(id); setPage("store"); }, onAdd: () => setPage("add-store") }} /> : null}
    {page === "store" && selectedStore ? <StoreManagement key={selectedStore.id} store={selectedStore} staff={storePeople} logins={logins.filter(row => row.store_id === selectedStore.id)} managerHistory={demoFranchiseLoginPage(logins, selectedStore.id)} demo={{ loadHistory: filters => demoFranchiseLoginPage(logins, selectedStore.id, filters), saveStore, createStaff, updateStaff, imageStore }} /> : null}
    {page === "add-store" ? <><div className={styles.titleRow}><h1 className={styles.heading}>Add Store</h1></div><StoreForm creationScope="demo-franchise-store" demo={{ save: saveStore, onManage: id => { setStoreId(id); setPage("store"); } }} /></> : null}
    {page === "supply" ? <SupplyDemoProvider value={{ navigate: navigateSupply, run: runSupply }}><MasterSupplyPage key={`${supplyMode}:${storeId ?? ""}:${requestId ?? ""}`} mode={supplyMode} snapshot={supplyMode === "store" ? { ...supply, storeId: storeId ?? undefined } : supply} requestId={requestId} storeId={storeId ?? undefined} /></SupplyDemoProvider> : null}
    {controls}
  </main>;
}
