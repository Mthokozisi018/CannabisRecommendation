"use client";

import { useMemo, useState } from "react";
import { BarChart3, Boxes, Crown, RotateCcw, ShoppingCart } from "lucide-react";
import { DashboardBackdrop } from "@/components/DashboardBackdrop";
import { ManagerWelcomePanel } from "@/components/manager/ManagerWelcomePanel";
import { ManagerDashboardActions } from "@/components/manager/ManagerDashboardActions";
import { ProductCard } from "@/components/receptionist/pos/ProductCard";
import { CartPanel } from "@/components/receptionist/pos/CartPanel";
import type { CartItem } from "@/components/receptionist/pos/pos-types";
import type { ReceptionistProduct } from "@/lib/receptionist/products";
import { baselineProducts, baselineSales, baselineSuppliers, type DemoSale } from "@/lib/demo/frontend-data";

type Role = "Manager" | "Receptionist" | "Franchise Admin";
type Section = "overview" | "inventory" | "suppliers" | "sales" | "pos" | "stores" | "add-stock" | "staff" | "orders";
const money = (amount: number) => new Intl.NumberFormat("en-ZA", { style: "currency", currency: "ZAR" }).format(amount);

export function FrontendDemo() {
  const [role, setRole] = useState<Role>("Manager");
  const [section, setSection] = useState<Section>("overview");
  const [products, setProducts] = useState(() => baselineProducts.map((item) => ({ ...item })));
  const [suppliers, setSuppliers] = useState(() => baselineSuppliers.map((item) => ({ ...item })));
  const [sales, setSales] = useState<DemoSale[]>(() => baselineSales.map((item) => ({ ...item })));
  const [cart, setCart] = useState<CartItem[]>([]);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [notice, setNotice] = useState("You are exploring the GreenChoice live demo. All transactions and changes are simulated.");
  const [selected, setSelected] = useState<ReceptionistProduct | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [payment, setPayment] = useState("Cash");
  const [customer, setCustomer] = useState("Demo Customer");
  const [stockProductId, setStockProductId] = useState(baselineProducts[0]?.id ?? "");
  const [stockAmount, setStockAmount] = useState(1);

  const categories = useMemo(() => ["All", ...new Set(products.map((item) => item.categoryName))], [products]);
  const visible = products.filter((item) => (category === "All" || item.categoryName === category) && `${item.name} ${item.subcategory}`.toLowerCase().includes(query.toLowerCase()));
  const subtotal = cart.reduce((total, item) => total + item.unitPrice * item.quantity, 0);
  const totalUnits = products.reduce((total, item) => total + item.quantityAvailable, 0);
  const totalSales = sales.reduce((total, item) => total + item.total, 0);
  const managerHome = role === "Manager" && section === "overview";

  function reset() {
    setProducts(baselineProducts.map((item) => ({ ...item })));
    setSuppliers(baselineSuppliers.map((item) => ({ ...item })));
    setSales(baselineSales.map((item) => ({ ...item })));
    setCart([]);
    setQuery("");
    setCategory("All");
    setSection("overview");
    setNotice("Your demo has been reset.");
  }

  function chooseRole(value: Role) {
    setRole(value);
    setSection(value === "Receptionist" ? "pos" : "overview");
    setNotice(`Exploring the ${value} experience.`);
  }

  function openManagerAction(key: "products" | "inventory" | "suppliers" | "orders" | "staff" | "sales" | "serve") {
    const destination: Record<typeof key, Section> = { products: "add-stock", inventory: "inventory", suppliers: "suppliers", orders: "orders", staff: "staff", sales: "sales", serve: "pos" };
    setQuery("");
    setCategory("All");
    setSection(destination[key]);
  }

  function changeStock(id: string, delta: number) {
    setProducts((items) => items.map((item) => item.id === id ? { ...item, quantityAvailable: Math.max(0, item.quantityAvailable + delta) } : item));
  }

  function addToCart(product: ReceptionistProduct) {
    if (product.quantityAvailable <= 0) return;
    setCart((items) => {
      const existing = items.find((item) => item.productId === product.id);
      if (existing) return items.map((item) => item.productId === product.id ? { ...item, quantity: Math.min(product.quantityAvailable, item.quantity + 1) } : item);
      return [...items, { productId: product.id, name: product.name, categoryName: product.categoryName, subcategory: product.subcategory, imageSrc: product.imageUrl ?? "/images/store-image-coming-soon.png", unitPrice: product.sellingPrice, quantity: 1, stockAvailable: product.quantityAvailable, sizeLabel: product.sizeLabel }];
    });
  }

  function checkout() {
    if (!cart.length || !customer.trim()) return;
    if (cart.some((item) => (products.find((product) => product.id === item.productId)?.quantityAvailable ?? 0) < item.quantity)) {
      setNotice("Stock changed. Review the cart before completing the sale.");
      return;
    }
    setProducts((items) => items.map((product) => ({ ...product, quantityAvailable: product.quantityAvailable - (cart.find((item) => item.productId === product.id)?.quantity ?? 0) })));
    setSales((items) => [{ id: `SALE-${1004 + items.length - baselineSales.length}`, date: new Date().toISOString().slice(0, 10), total: subtotal, items: cart.reduce((count, item) => count + item.quantity, 0), method: payment === "Card" ? "Card (simulated)" : "Cash" }, ...items]);
    setCart([]);
    setCheckoutOpen(false);
    setNotice(`Simulated sale completed for ${customer.trim()}. Inventory and sales totals updated.`);
  }

  const navigation: Array<[Section, string, typeof Boxes]> = role === "Receptionist"
    ? [["pos", "Serve Customers", ShoppingCart], ["sales", "Previous Transactions", BarChart3]]
    : role === "Franchise Admin"
      ? [["overview", "Franchise Dashboard", Crown], ["stores", "Demo Stores", Boxes], ["inventory", "Franchise Inventory", Boxes], ["sales", "Sales & Performance", BarChart3]]
      : [];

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

        {managerHome && <><ManagerWelcomePanel greeting="Good morning," managerName="Manager" roleLabel="Store Manager" totalSalesToday={totalSales} /><ManagerDashboardActions pendingOrdersEnabled pendingOrderCount={0} hrefOverrides={{ orders: "/demo", products: "/demo", inventory: "/demo", suppliers: "/demo", staff: "/demo", sales: "/demo", serve: "/demo" }} onAction={openManagerAction} /></>}
        {section === "overview" && role === "Franchise Admin" && <div className="space-y-6"><ManagerWelcomePanel greeting="Welcome to the live demo," managerName="Franchise Admin" roleLabel={role} totalSalesToday={totalSales} /><div className="grid gap-4 sm:grid-cols-3">{[["Products", products.length], ["Units in stock", totalUnits], ["Simulated sales", sales.length]].map(([label, value]) => <article key={label} className="rounded-2xl border border-white/20 bg-black/65 p-6"><p className="text-white/65">{label}</p><p className="mt-2 text-3xl font-black text-lime-300">{value}</p></article>)}</div></div>}

        {section === "orders" && <section className="rounded-2xl border border-white/20 bg-black/70 p-5"><h2 className="text-2xl font-black">Pending Orders</h2><p className="mt-3 text-white/70">There are no pending demonstration orders. Completed simulated sales appear in Sales Overview.</p><button onClick={() => setSection("sales")} className="mt-5 rounded-lg border border-lime-300/50 px-4 py-2">Open Sales Overview</button></section>}

        {section === "staff" && <section className="rounded-2xl border border-white/20 bg-black/70 p-5"><h2 className="text-2xl font-black">Manage Staff</h2><p className="mt-2 text-white/65">Fictional demonstration staff</p><div className="mt-5 grid gap-3 sm:grid-cols-2">{[{ name: "Demo Manager", role: "Manager" }, { name: "Demo Receptionist", role: "Receptionist" }].map((person) => <article key={person.name} className="rounded-xl border border-white/20 bg-white/5 p-5"><h3 className="text-lg font-bold">{person.name}</h3><p className="text-white/65">{person.role} · Active</p><button onClick={() => chooseRole(person.role as Role)} className="mt-4 rounded-lg border border-lime-300/50 px-3 py-2">Explore {person.role} View</button></article>)}</div></section>}

        {section === "add-stock" && <section className="mx-auto w-full max-w-[880px] rounded-2xl border border-white/20 bg-black/70 p-5"><h2 className="text-2xl font-black">Add Stock</h2><p className="mt-2 text-white/65">Register a simulated delivery for the demo store.</p><form className="mt-6 grid gap-4" onSubmit={(event) => { event.preventDefault(); if (!stockProductId || !Number.isSafeInteger(stockAmount) || stockAmount <= 0) return; changeStock(stockProductId, stockAmount); setNotice(`Added ${stockAmount} demonstration units.`); setSection("inventory"); }}><label className="grid gap-1 text-sm font-bold">Product<select value={stockProductId} onChange={(event) => setStockProductId(event.target.value)} className="rounded-lg border border-white/25 bg-[#0b1b13] p-3">{products.map((product) => <option key={product.id} value={product.id}>{product.name} · {product.categoryName}</option>)}</select></label><label className="grid gap-1 text-sm font-bold">Quantity<input type="number" min="1" step="1" value={stockAmount} onChange={(event) => setStockAmount(Number(event.target.value))} className="rounded-lg border border-white/25 bg-black/40 p-3" /></label><button type="submit" className="rounded-lg bg-lime-400 px-4 py-3 font-black text-black">Add Stock</button></form></section>}

        {section === "inventory" && <section className="rounded-2xl border border-white/20 bg-black/70 p-5"><h2 className="mb-4 text-2xl font-black">{role === "Franchise Admin" ? "Franchise Inventory" : "Manage Inventory"}</h2><div className="mb-4 flex flex-wrap gap-3"><input aria-label="Search inventory" placeholder="Search products" value={query} onChange={(event) => setQuery(event.target.value)} className="min-w-56 flex-1 rounded-lg border border-white/20 bg-black/40 px-3 py-2" /><select aria-label="Filter category" value={category} onChange={(event) => setCategory(event.target.value)} className="rounded-lg border border-white/20 bg-[#0b1b13] px-3 py-2">{categories.map((item) => <option key={item}>{item}</option>)}</select></div><div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead className="border-b border-white/25 text-white/60"><tr><th className="py-3">Product</th><th>Category</th><th>Price</th><th>Bank & Floor</th><th>Actions</th></tr></thead><tbody>{visible.map((product) => <tr key={product.id} className="border-b border-white/10"><td className="py-3 font-bold">{product.name}</td><td>{product.categoryName} · {product.subcategory}</td><td>{money(product.sellingPrice)}</td><td>{product.quantityAvailable} units</td><td className="space-x-2"><button onClick={() => changeStock(product.id, 1)} className="rounded border border-lime-300/50 px-2 py-1">Add Stock</button><button onClick={() => changeStock(product.id, -1)} className="rounded border border-white/30 px-2 py-1">Transfer</button><button onClick={() => setSelected(product)} className="rounded border border-white/30 px-2 py-1">Edit</button></td></tr>)}</tbody></table></div></section>}

        {section === "suppliers" && <section className="rounded-2xl border border-white/20 bg-black/70 p-5"><h2 className="mb-4 text-2xl font-black">Supplier Management</h2><div className="grid gap-4 md:grid-cols-3">{suppliers.map((supplier) => <article key={supplier.id} className="rounded-xl border border-white/20 bg-white/5 p-5"><h3 className="text-xl font-bold">{supplier.name}</h3><p className="text-white/60">{supplier.category}</p><p className="my-4">Outstanding: {money(supplier.balance)}</p><button onClick={() => { setSuppliers((items) => items.map((item) => item.id === supplier.id ? { ...item, balance: Math.max(0, item.balance - 100) } : item)); setNotice(`Simulated R100 supplier payment recorded for ${supplier.name}.`); }} className="rounded-lg border border-lime-300/60 px-3 py-2 font-semibold">Record R100 Payment</button></article>)}</div></section>}

        {section === "stores" && <section className="grid gap-4 md:grid-cols-2">{["GreenChoice Demo Store", "GreenChoice Sample Branch"].map((name) => <article key={name} className="rounded-2xl border border-white/20 bg-black/70 p-6"><Crown className="mb-4 text-lime-300" /><h2 className="text-2xl font-black">{name}</h2><p className="my-3 text-white/65">Demonstration store · Active</p><button onClick={() => setSection("inventory")} className="rounded-lg border border-lime-300/60 px-3 py-2">View Inventory</button></article>)}</section>}

        {section === "sales" && <section className="rounded-2xl border border-white/20 bg-black/70 p-5"><h2 className="text-2xl font-black">{role === "Receptionist" ? "Previous Transactions" : "Sales Overview"}</h2><p className="my-3 text-lime-300">Total simulated sales: {money(totalSales)}</p><div className="overflow-x-auto"><table className="w-full min-w-[500px] text-left"><thead><tr className="border-b border-white/25 text-white/60"><th className="py-3">Sale</th><th>Date</th><th>Items</th><th>Payment</th><th>Total</th></tr></thead><tbody>{sales.map((sale) => <tr key={sale.id} className="border-b border-white/10"><td className="py-3">{sale.id}</td><td>{sale.date}</td><td>{sale.items}</td><td>{sale.method}</td><td>{money(sale.total)}</td></tr>)}</tbody></table></div></section>}

        {section === "pos" && <section className="rounded-2xl border border-white/20 bg-black/70 p-5"><h2 className="mb-4 text-2xl font-black">Serve Customers</h2><div className="mb-4 flex flex-wrap gap-3"><input aria-label="Search POS products" placeholder="Search products" value={query} onChange={(event) => setQuery(event.target.value)} className="min-w-56 flex-1 rounded-lg border border-white/20 bg-black/40 px-3 py-2" /><select aria-label="POS category" value={category} onChange={(event) => setCategory(event.target.value)} className="rounded-lg border border-white/20 bg-[#0b1b13] px-3 py-2">{categories.map((item) => <option key={item}>{item}</option>)}</select></div><div className="grid gap-5 xl:grid-cols-[1fr_360px]"><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{visible.map((product) => <ProductCard key={product.id} product={product} onAddToCart={addToCart} onOpenDescription={() => setSelected(product)} />)}</div><CartPanel cart={cart} subtotal={subtotal} cartCount={cart.reduce((count, item) => count + item.quantity, 0)} isPending={false} onClearCart={() => setCart([])} onRemoveItem={(id) => setCart((items) => items.filter((item) => item.productId !== id))} onChangeQuantity={(id, delta) => setCart((items) => items.map((item) => item.productId === id ? { ...item, quantity: Math.min(item.stockAvailable, Math.max(0, item.quantity + delta)) } : item).filter((item) => item.quantity > 0))} onCheckout={() => setCheckoutOpen(true)} /></div></section>}
      </div>

      {selected && <div role="dialog" aria-modal="true" aria-label="Edit demonstration product" className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-4"><div className="w-full max-w-md rounded-2xl border border-lime-300/40 bg-[#09170f] p-6"><h2 className="text-2xl font-bold">{selected.name}</h2><p className="mb-4 text-white/65">{selected.categoryName} · {selected.subcategory}</p><label className="block">Selling price (R)<input type="number" min="0" value={selected.sellingPrice} onChange={(event) => setSelected({ ...selected, sellingPrice: Number(event.target.value) })} className="mt-1 w-full rounded border border-white/25 bg-black/40 p-2" /></label><div className="mt-5 flex gap-2"><button onClick={() => { setProducts((items) => items.map((item) => item.id === selected.id ? selected : item)); setSelected(null); }} className="rounded bg-lime-400 px-4 py-2 font-bold text-black">Save Changes</button><button onClick={() => setSelected(null)} className="rounded border border-white/30 px-4 py-2">Close</button></div></div></div>}
      {checkoutOpen && <div role="dialog" aria-modal="true" aria-label="Simulated checkout" className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-4"><div className="w-full max-w-md rounded-2xl border border-lime-300/40 bg-[#09170f] p-6"><h2 className="text-2xl font-bold">Complete Sale</h2><p className="my-3">{cart.length} products · {money(subtotal)}</p><label className="block">Fictional customer name<input value={customer} onChange={(event) => setCustomer(event.target.value)} className="mt-1 w-full rounded border border-white/25 bg-black/40 p-2" /></label><label className="mt-4 block">Payment method<select value={payment} onChange={(event) => setPayment(event.target.value)} className="mt-1 w-full rounded border border-white/25 bg-[#0b1b13] p-2"><option>Cash</option><option>Card</option></select></label><p className="my-4 text-sm text-white/60">Payment is simulated. No card details are collected.</p><div className="flex gap-2"><button onClick={checkout} className="rounded bg-lime-400 px-4 py-2 font-bold text-black">Complete Simulated Sale</button><button onClick={() => setCheckoutOpen(false)} className="rounded border border-white/30 px-4 py-2">Cancel</button></div></div></div>}
    </main>
  );
}
