import { ManagerInventoryBrowser } from "@/components/manager/ManagerInventoryBrowser";
import { listManagerProducts } from "@/lib/manager/data";
import { listManagerStockLocations } from "@/lib/manager/stock-locations";
import { listLatestManagerStockCounts } from "@/lib/manager/latest-stock-counts";
import { listManagerPackagingConfigurations } from "@/lib/manager/packaging-configurations";
import { requireCompletedManagerDashboardSession } from "@/lib/manager/onboarding";

export const dynamic = "force-dynamic";

export default async function ManagerInventoryPage() {
  const [session, products, locations, packagingConfigurations] = await Promise.all([
    requireCompletedManagerDashboardSession(),
    listManagerProducts(),
    listManagerStockLocations(),
    listManagerPackagingConfigurations()
  ]);

  const stockFeaturesEnabled = locations !== null;
  const displayLocations = locations ?? Object.fromEntries(products.map(product => [product.id, {
    bank: 0, floor: product.inventory_stock?.current_quantity ?? 0, reserved: 0,
    total: product.inventory_stock?.current_quantity ?? 0
  }]));
  const latestCounts = stockFeaturesEnabled ? await listLatestManagerStockCounts(products.map(product => product.id)) : {};
  return <ManagerInventoryBrowser products={products} locations={displayLocations} latestCounts={latestCounts} packagingConfigurations={packagingConfigurations} stockFeaturesEnabled={stockFeaturesEnabled}
    backHref="/dashboard/manager" storeName={session.storeName} />;
}
