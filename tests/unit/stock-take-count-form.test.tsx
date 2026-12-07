// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ManagerInventoryProduct } from "@/lib/manager/data";

const mocks = vi.hoisted(() => ({ count: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock("@/app/dashboard/manager/inventory/stock-actions", () => ({ countManagerStockAction: mocks.count }));
import { StockCountReviewDialog } from "@/components/manager/StockCountReviewDialog";

const product = { id: "00000000-0000-4000-8000-000000000001", product_name: "Golden Flower", category: "Flower", subcategory: "Sativa", package_size_grams: 3 } as ManagerInventoryProduct;
const stock = { bank: 5, floor: 2, reserved: 1, total: 8 };
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it("records an accurate count without a reason", async () => {
  const complete = vi.fn();
  mocks.count.mockResolvedValue({ ok: true, message: "Physical count saved." });
  render(<StockCountReviewDialog product={product} stock={stock} location="bank" count={5} onBack={vi.fn()} onComplete={complete} />);
  expect(screen.getByText("Accurate Count")).toBeTruthy();
  fireEvent.click(screen.getByRole("checkbox", { name: "No reason provided" }));
  fireEvent.click(screen.getByRole("button", { name: "Confirm Stock Count" }));
  await waitFor(() => expect(mocks.count).toHaveBeenCalledWith(expect.objectContaining({ count: 5, expected: 5, reason: "", noReasonProvided: true })));
  expect(complete).toHaveBeenCalledOnce();
  expect(mocks.refresh).toHaveBeenCalledOnce();
});

it("includes reserved floor stock and requires a discrepancy reason", async () => {
  mocks.count.mockResolvedValue({ ok: false, message: "Stock changed; review the count again" });
  render(<StockCountReviewDialog product={product} stock={stock} location="floor" count={2} onBack={vi.fn()} onComplete={vi.fn()} />);
  expect(screen.getByText("Stock Loss")).toBeTruthy();
  const confirm = screen.getByRole("button", { name: "Confirm Stock Count" }) as HTMLButtonElement;
  expect(confirm.disabled).toBe(true);
  fireEvent.change(screen.getByRole("textbox", { name: "Reason" }), { target: { value: "One unit missing" } });
  fireEvent.click(confirm);
  await waitFor(() => expect(mocks.count).toHaveBeenCalledWith(expect.objectContaining({ count: 2, expected: 3, reason: "One unit missing", noReasonProvided: false, requestId: expect.stringMatching(/^[0-9a-f-]{36}$/) })));
  expect(await screen.findByText("Stock changed; review the count again")).toBeTruthy();
});

it("blocks fractional counts until the ledger supports them", () => {
  render(<StockCountReviewDialog product={{ ...product, package_size_grams: null }} stock={stock} location="bank" count={2.5} onBack={vi.fn()} onComplete={vi.fn()} />);
  expect((screen.getByRole("button", { name: "Confirm Stock Count" }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByRole("alert").textContent).toContain("stock lot ledger");
});

it("submits only once when confirmation is clicked repeatedly", async () => {
  let finish!: (value: { ok: true; message: string }) => void;
  mocks.count.mockReturnValue(new Promise(resolve => { finish = resolve; }));
  render(<StockCountReviewDialog product={product} stock={stock} location="bank" count={5} onBack={vi.fn()} onComplete={vi.fn()} />);
  const confirm = screen.getByRole("button", { name: "Confirm Stock Count" });
  fireEvent.click(screen.getByRole("checkbox", { name: "No reason provided" }));
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  await waitFor(() => expect(mocks.count).toHaveBeenCalledOnce());
  finish({ ok: true, message: "Physical count saved." });
  await waitFor(() => expect(mocks.refresh).toHaveBeenCalledOnce());
});
