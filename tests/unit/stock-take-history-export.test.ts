import { afterEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { StockTakeHistoryResult } from "@/lib/manager/stock-take-history";

const mocks = vi.hoisted(() => ({ search: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/manager/stock-take-history", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/manager/stock-take-history")>(),
  searchManagerStockTakeHistory: mocks.search
}));

import { GET } from "@/app/api/manager/stock-take-history/export/route";

const report: StockTakeHistoryResult = { page: 1, pageSize: 100, summary: {
  total_stock_takes: 1, products_counted: 1, stock_losses: 0, stock_gains: 0,
  accurate_counts: 1, inventory_loss_value: 0, unknown_cost_losses: 0, last_stock_take: "2026-11-25T10:00:00Z"
}, rows: [{
  id: "entry-1", session_id: "session-1", product_id: null,
  product_name_snapshot: '=HYPERLINK("bad")', product_image_snapshot: null,
  category_snapshot: "Flower", package_size_grams_snapshot: 2.5, unit_snapshot: "units",
  location: "bank", previous_quantity: 5, counted_quantity: 5, difference: 0,
  discrepancy_reason: null, notes: null, loss_value: null, completed_at: "2026-11-25T10:00:00Z",
  reference: "ST-20261125-12345678", actor_id: null, actor_name_snapshot: "Manager One",
  session_reason: "Routine stock taking", session_notes: null
}] };

afterEach(() => vi.clearAllMocks());

it("exports only the filtered data and blocks spreadsheet formulas", async () => {
  mocks.search.mockResolvedValue(report);
  const response = await GET(new NextRequest("http://localhost/api/manager/stock-take-history/export?format=csv&location=bank"));
  expect(response.status).toBe(200);
  expect(response.headers.get("content-disposition")).toContain(".csv");
  const csv = await response.text();
  expect(csv).toContain("'=HYPERLINK");
  expect(csv).toContain("2.5g");
  expect(mocks.search).toHaveBeenCalledWith(expect.objectContaining({ location: "bank", pageSize: 100 }));
});

it.each(["xlsx", "pdf"])("creates a %s export", async (format) => {
  mocks.search.mockResolvedValue(report);
  const response = await GET(new NextRequest(`http://localhost/api/manager/stock-take-history/export?format=${format}`));
  expect(response.status).toBe(200);
  const signature = new TextDecoder().decode((await response.arrayBuffer()).slice(0, 4));
  expect(signature).toBe(format === "pdf" ? "%PDF" : "PK\u0003\u0004");
});
