import { SupplierDashboard } from "@/components/manager/SupplierDashboard";
import { requireCompletedManagerDashboardSession } from "@/lib/manager/onboarding";
import {
  getSupplierFilterOptions, getSupplierOverview, getSupplierSupplyType, getSupplierTab
} from "@/lib/manager/supplier-dashboard";

export const dynamic = "force-dynamic";

export default async function SupplierManagementPage({ params }: { params: Promise<{ supplierId: string }> }) {
  await requireCompletedManagerDashboardSession();
  const { supplierId } = await params;
  const [overview, supplyType, options, initialTab] = await Promise.all([
    getSupplierOverview(supplierId), getSupplierSupplyType(supplierId),
    getSupplierFilterOptions(supplierId), getSupplierTab(supplierId, "sold", {})
  ]);
  return <SupplierDashboard key={JSON.stringify(overview.supplier)} supplierId={supplierId} supplyType={supplyType} initialOverview={overview} options={options} initialTab={initialTab} />;
}
