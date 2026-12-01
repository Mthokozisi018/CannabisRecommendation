import { StockTakeHistoryPage } from "@/components/manager/StockTakeHistoryPage";
import { requireCompletedManagerDashboardSession } from "@/lib/manager/onboarding";
import { getManagerStockTakeFilterOptions, searchManagerStockTakeHistory } from "@/lib/manager/stock-take-history";

export const dynamic = "force-dynamic";

export default async function ManagerStockTakeHistoryPage() {
  await requireCompletedManagerDashboardSession();
  let initialResult;
  let options;
  let initialError = "";
  try {
    [initialResult, options] = await Promise.all([
      searchManagerStockTakeHistory({ category: "Flower", subcategory: "Sativa", cultivationType: "Indoor" }), getManagerStockTakeFilterOptions()
    ]);
  } catch {
    initialError = "Stock-taking history could not be loaded. Check that the history migration is applied, then retry.";
  }
  return <StockTakeHistoryPage initialResult={initialResult} options={options} initialError={initialError} />;
}
