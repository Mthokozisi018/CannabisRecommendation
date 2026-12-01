import styles from "./SupplierScene.module.css";

export function SupplierScene({ children }: { children: React.ReactNode }) {
  return <div className={styles.scene}>
    <div aria-hidden="true" className={styles.wallpaper} />
    <div aria-hidden="true" className={styles.glass} />
    <div className={styles.content}>{children}</div>
  </div>;
}
