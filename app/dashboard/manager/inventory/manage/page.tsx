import { AddStockForm } from "@/components/manager/forms/AddStockForm";
import { listManagerProducts } from "@/lib/manager/data";
import { listManagerStockLocations } from "@/lib/manager/stock-locations";
import { listAddStockSuppliers } from "@/lib/manager/add-stock-suppliers";
import { requireCompletedManagerDashboardSession } from "@/lib/manager/onboarding";

export const dynamic = "force-dynamic";

export default async function ManageInventoryPage() {
  const [session, products, suppliers, locations] = await Promise.all([
    requireCompletedManagerDashboardSession(),
    listManagerProducts(),
    listAddStockSuppliers(),
    listManagerStockLocations()
  ]);

  return (
    <main>
      <AddStockForm products={products} suppliers={suppliers} backHref="/dashboard/manager" storeName={session.storeName} managerName={session.displayName} batchInventory={locations !== null} />
    </main>
  );
}
