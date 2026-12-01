// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ManagerInventoryProduct } from "@/lib/manager/data";

const mocks = vi.hoisted(() => ({ transfer: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock("@/app/dashboard/manager/inventory/stock-actions", () => ({ transferManagerStockAction: mocks.transfer }));
import { StockTransferDialog } from "@/components/manager/StockTransferDialog";

const product = { id: "00000000-0000-4000-8000-000000000001", product_name: "Golden Flower", category: "Flower", subcategory: "Sativa", package_size_grams: 3 } as ManagerInventoryProduct;
const stock = { bank: 5, floor: 29, reserved: 1, total: 35 };
afterEach(() => { cleanup(); vi.clearAllMocks(); window.sessionStorage.clear(); });
function values(label: string) { return within(within(screen.getByRole("table", { name: "Transfer preview" })).getByRole("row", { name: new RegExp(`^${label}`) })).getAllByRole("cell").map(cell => cell.textContent); }

it("previews Bank to Floor without changing reservations or total", async () => {
  mocks.transfer.mockResolvedValue({ ok: true, message: "Stock transferred." });
  render(<StockTransferDialog product={product} stock={stock} initialLocation="bank" onClose={vi.fn()} onSuccess={vi.fn()} />);
  expect(screen.queryByRole("button", { name: "Stock Taking" })).toBeNull();
  fireEvent.change(screen.getByLabelText("Quantity to Transfer"), { target: { value: "3" } });
  fireEvent.change(screen.getByLabelText("Reason for Transfer"), { target: { value: "Replenish floor" } });
  fireEvent.click(screen.getByRole("button", { name: "Review Transfer" }));
  expect(values("Bank")).toEqual(["5", "2"]);
  expect(values("Floor Available")).toEqual(["29", "32"]);
  expect(values("Reserved")).toEqual(["1", "1"]);
  expect(values("Total")).toEqual(["35", "35"]);
  fireEvent.click(screen.getByRole("button", { name: "Confirm Transfer" }));
  await waitFor(() => expect(mocks.transfer).toHaveBeenCalledWith({ productId: product.id, location: "bank", quantity: 3, reason: "Replenish floor", requestId: expect.stringMatching(/^[0-9a-f-]{36}$/) }));
});

it("reuses the transfer key after a lost response and refresh, and blocks rapid repeat clicks", async () => {
  let rejectFirst!: (error: Error) => void;
  mocks.transfer.mockReturnValueOnce(new Promise((_, reject) => { rejectFirst = reject; }))
    .mockResolvedValueOnce({ ok: true, message: "Stock transferred." });
  const renderTransfer = () => render(<StockTransferDialog product={product} stock={stock} initialLocation="bank" onClose={vi.fn()} onSuccess={vi.fn()} />);
  const enterTransfer = () => {
    fireEvent.change(screen.getByLabelText("Quantity to Transfer"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Reason for Transfer"), { target: { value: "Replenish floor" } });
    fireEvent.click(screen.getByRole("button", { name: "Review Transfer" }));
  };
  const first = renderTransfer();
  enterTransfer();
  const confirm = screen.getByRole("button", { name: "Confirm Transfer" });
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  await waitFor(() => expect(mocks.transfer).toHaveBeenCalledTimes(1));
  const requestId = mocks.transfer.mock.calls[0][0].requestId;
  expect(window.sessionStorage.length).toBe(1);
  rejectFirst(new Error("Response lost"));
  await screen.findByRole("alert");
  first.unmount();
  renderTransfer();
  enterTransfer();
  fireEvent.click(screen.getByRole("button", { name: "Confirm Transfer" }));
  await waitFor(() => expect(mocks.transfer).toHaveBeenCalledTimes(2));
  expect(mocks.transfer.mock.calls[1][0].requestId).toBe(requestId);
  await waitFor(() => expect(window.sessionStorage.length).toBe(0));
});

it("previews Floor to Bank from available stock only", () => {
  render(<StockTransferDialog product={product} stock={stock} initialLocation="floor" onClose={vi.fn()} onSuccess={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Quantity to Transfer"), { target: { value: "30" } });
  fireEvent.change(screen.getByLabelText("Reason for Transfer"), { target: { value: "Return to bank" } });
  expect((screen.getByRole("button", { name: "Review Transfer" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(screen.getByLabelText("Quantity to Transfer"), { target: { value: "5" } });
  fireEvent.click(screen.getByRole("button", { name: "Review Transfer" }));
  expect(values("Bank")).toEqual(["5", "10"]);
  expect(values("Floor Available")).toEqual(["29", "24"]);
});
