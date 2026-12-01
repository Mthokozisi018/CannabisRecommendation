// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { BatchAddStockForm } from "@/components/manager/forms/BatchAddStockForm";
import { receiveStockBatchAction } from "@/app/dashboard/manager/inventory/manage/batch-actions";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/app/dashboard/manager/inventory/manage/batch-actions", () => ({ receiveStockBatchAction: vi.fn() }));
vi.mock("@/app/dashboard/manager/inventory/manage/actions", () => ({ registerAddStockSupplier: vi.fn() }));
vi.mock("@/app/dashboard/manager/actions", () => ({ createProductAction: vi.fn(), addInventoryStockAction: vi.fn() }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it("requires a supplier before product rows can be entered", () => {
  render(<BatchAddStockForm products={[]} suppliers={[{ id: "supplier-id", name: "Green Valley", categories: [] }]} storeName="Test" backHref="/dashboard/manager" />);
  expect(screen.queryByRole("button", { name: /Add Product/ })).toBeNull();
  fireEvent.change(screen.getByRole("combobox", { name: /Supplier/ }), { target: { value: "supplier-id" } });
  expect(screen.getByRole("button", { name: /Add Product/ })).toBeTruthy();
});

it("submits multiple packaged products as one reviewed receipt", async () => {
  vi.mocked(receiveStockBatchAction).mockResolvedValue({ ok: true, reference: "SUP-1", message: "Stock saved as SUP-1." });
  render(<BatchAddStockForm products={[]} suppliers={[{ id: "supplier-id", name: "Green Valley", categories: [] }]} storeName="Test" backHref="/dashboard/manager" />);
  fireEvent.change(screen.getByRole("combobox", { name: /Supplier/ }), { target: { value: "supplier-id" } });
  fireEvent.click(screen.getByRole("button", { name: /Add Product/ }));
  const articles = screen.getAllByText(/Product [12]/).map(node => node.closest("article")!);
  for (const [index, article] of articles.entries()) {
    fireEvent.change(article.querySelectorAll("select")[0], { target: { value: "Flower" } });
    fireEvent.change(article.querySelectorAll("select")[1], { target: { value: "Indica" } });
    fireEvent.change(article.querySelectorAll("select")[2], { target: { value: "Indoor" } });
    fireEvent.change(article.querySelector('input[maxlength="160"]')!, { target: { value: index ? "OG Kush" : "Blue Dream" } });
    fireEvent.change(article.querySelectorAll("select")[4], { target: { value: "custom" } });
    const numbers = article.querySelectorAll('input[type="number"]');
    fireEvent.change(numbers[0], { target: { value: index ? "7.25" : "2.5" } });
    fireEvent.change(numbers[1], { target: { value: index ? "15" : "20" } });
    fireEvent.change(numbers[2], { target: { value: index ? "180" : "120" } });
    fireEvent.change(numbers[3], { target: { value: index ? "90" : "60" } });
  }
  fireEvent.click(screen.getByRole("button", { name: "Review Stock Entry" }));
  expect(screen.getByRole("dialog", { name: "Review stock entry" }).textContent).toContain("Green Valley");
  fireEvent.click(screen.getByRole("button", { name: "Confirm and Save" }));
  await waitFor(() => expect(receiveStockBatchAction).toHaveBeenCalledTimes(1));
  const form = vi.mocked(receiveStockBatchAction).mock.calls[0][0] as FormData;
  const receipt = JSON.parse(String(form.get("receipt")));
  expect(receipt.supplierId).toBe("supplier-id");
  expect(receipt.rows).toMatchObject([
    { productName: "Blue Dream", packageSizeGrams: 2.5, quantity: 20, sellingPrice: 120, unitCost: 60 },
    { productName: "OG Kush", packageSizeGrams: 7.25, quantity: 15, sellingPrice: 180, unitCost: 90 }
  ]);
});
