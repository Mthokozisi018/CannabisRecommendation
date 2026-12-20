"use client";

import { ChartColumn, Crown, Store, Truck, Users } from "lucide-react";
import { DashboardActionCard, type CardTone } from "@/components/manager/ManagerDashboardActions";
import { LoggedInManagers } from "@/components/franchise/LoggedInManagers";
import { money } from "@/components/franchise/UI";
import styles from "@/components/franchise/Franchise.module.css";

export function DemoFranchiseHome({ salesToday, onAction }: { salesToday: number; onAction: (action: "add-store" | "stores" | "supply" | "sales") => void }) {
  const cards = [
    { action: "add-store" as const, title: "Add Store", icon: Store, tone: "green" as CardTone, color: styles.navEmerald },
    { action: "stores" as const, title: "Manage Store", icon: Users, tone: "blue" as CardTone, color: styles.navRoyalBlue },
    { action: "supply" as const, title: "Master Supply Management", icon: Truck, tone: "purple" as CardTone, color: styles.navViolet },
    { action: "sales" as const, title: "Sales and Performance", icon: ChartColumn, tone: "amber" as CardTone, color: styles.navOrange }
  ];
  const hour = new Date().getHours();
  return <div className={styles.home}>
    <section className={`${styles.panel} ${styles.welcome}`}>
      <div>
        <div className={styles.identity}>
          <span className={styles.roundIcon}><Crown size={38} /></span>
          <div>
            <p className={styles.greeting}>Good {hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"},</p>
            <h1>Franchise Admin</h1>
            <p>You&apos;re logged in as <strong className={styles.accent}>Franchise Administrator</strong></p>
          </div>
        </div>
        <div className={styles.franchiseName}><h2>GreenChoice Demo Franchise</h2></div>
      </div>
      <div>
        <div className={styles.compact}><p>Total Franchise Sales Today</p><strong>{money(salesToday)}</strong></div>
        <LoggedInManagers managers={[{ id: "demo-manager", name: "Demo Manager" }]} activeManagers={1} />
      </div>
    </section>
    <nav aria-label="Franchise main navigation" className="mx-auto mt-8 grid w-full max-w-[200px] grid-cols-1 justify-items-center gap-5 min-[361px]:max-w-[24rem] min-[361px]:grid-cols-2 sm:max-w-[440px] sm:gap-6 lg:max-w-[880px] lg:grid-cols-4">
      {cards.map(({ action, color, ...card }) => <DashboardActionCard key={action} {...card} href="/demo" className={`${styles.franchiseNavCard} ${color}`} hoverLift={false} onClick={(event) => { event.preventDefault(); onAction(action); }} />)}
    </nav>
  </div>;
}
