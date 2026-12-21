"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Check, ChevronDown, LayoutDashboard, RotateCcw } from "lucide-react";
import styles from "./DemoDashboardControls.module.css";

export type DemoDashboard = "Manager" | "Franchise Admin";

export function DemoDashboardControls({ dashboard, onSwitch, onReset }: {
  dashboard: DemoDashboard;
  onSwitch: (dashboard: DemoDashboard) => void;
  onReset: () => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeEscape);
    };
  }, [open]);

  return <div className={styles.controls} ref={root}>
    <div className={styles.switcher}>
      <button type="button" className={styles.dashboardButton} aria-label={`Switch Dashboard, currently ${dashboard} Dashboard`} aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen(value => !value)}>
        <LayoutDashboard size={20} strokeWidth={2.3} aria-hidden="true" />
        <span>{dashboard} Dashboard</span>
        <ChevronDown className={open ? styles.chevronOpen : styles.chevron} size={18} strokeWidth={2.5} aria-hidden="true" />
      </button>
      {open ? <div className={styles.menu} role="menu" aria-label="Switch Dashboard">
        {(["Manager", "Franchise Admin"] as const).map(option => <button key={option} type="button" role="menuitemradio" aria-checked={dashboard === option} className={`${styles.menuItem} ${dashboard === option ? styles.selected : ""}`} onClick={() => { setOpen(false); if (option !== dashboard) onSwitch(option); }}>
          <LayoutDashboard size={17} aria-hidden="true" />
          <span>{option} Dashboard</span>
          {dashboard === option ? <Check size={18} strokeWidth={2.7} aria-hidden="true" /> : null}
        </button>)}
        <div className={styles.divider} />
        <button type="button" role="menuitem" className={styles.menuItem} onClick={() => { setOpen(false); onReset(); }}><RotateCcw size={17} aria-hidden="true" /><span>Reset Demo</span></button>
      </div> : null}
    </div>
    <a className={styles.cta} href="https://greenchoice-website.vercel.app/contact" target="_blank" rel="noopener noreferrer">
      <span>Get GreenChoice</span><ArrowUpRight size={19} strokeWidth={2.7} aria-hidden="true" />
    </a>
  </div>;
}
