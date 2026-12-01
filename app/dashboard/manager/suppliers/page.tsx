import { SupplierDirectory } from "@/components/manager/SupplierDirectory";
import { requireCompletedManagerDashboardSession } from "@/lib/manager/onboarding";
import { getManagerSupplyContext } from "@/lib/manager/supply-requests";
import { getSupplierDirectory } from "@/lib/manager/supplier-dashboard";
import { getSupplyOverview } from "@/lib/manager/supply-overview";

export const dynamic = "force-dynamic";

export default async function SupplierInformationPage({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  await requireCompletedManagerDashboardSession();
  const { deleted } = await searchParams;
  const [initialResult, supplyContext, initialReport] = await Promise.all([
    getSupplierDirectory({}), getManagerSupplyContext(), getSupplyOverview({})
  ]);
  return <SupplierDirectory initialResult={initialResult} initialReport={initialReport} initialNotice={deleted === "1" ? "Supplier deleted. Historical records were preserved." : ""} canRequestSupply={Boolean(supplyContext)} />;
}
