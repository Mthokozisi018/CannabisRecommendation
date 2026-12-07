import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { BarcodeScanInput } from "@/components/BarcodeScanInput";

afterEach(cleanup);

describe("keyboard-emulated physical barcode input", () => {
  it("submits one Enter-terminated scan, keeps leading zeros, and accepts repeated scans", async () => {
    const scanned: string[] = [];
    render(<BarcodeScanInput label="Product barcode" onScan={barcode => { scanned.push(barcode); }} />);
    const input = screen.getByLabelText("Product barcode");
    fireEvent.change(input, { target: { value: "06001234567890" } });
    fireEvent.keyDown(input, { key: "Enter", code: "Enter" });
    fireEvent.keyDown(input, { key: "Enter", code: "NumpadEnter" });
    await waitFor(() => expect(scanned).toEqual(["06001234567890"]));
    fireEvent.change(input, { target: { value: "06001234567890" } });
    fireEvent.keyDown(input, { key: "Enter", code: "NumpadEnter" });
    await waitFor(() => expect(scanned).toEqual(["06001234567890", "06001234567890"]));
  });

  it("serializes rapid scans and supports manual confirmation without an Enter suffix", async () => {
    const scanned: string[] = [];
    const onScan = vi.fn(async (barcode: string) => {
      await new Promise(resolve => setTimeout(resolve, 5));
      scanned.push(barcode);
    });
    render(<><input aria-label="Unrelated search" /><BarcodeScanInput label="Scanner test field" onScan={onScan} /></>);
    const unrelated = screen.getByLabelText("Unrelated search");
    fireEvent.change(unrelated, { target: { value: "6001234567890" } });
    fireEvent.keyDown(unrelated, { key: "Enter" });
    expect(onScan).not.toHaveBeenCalled();
    const input = screen.getByLabelText("Scanner test field");
    fireEvent.change(input, { target: { value: "6001234567890" } });
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.change(input, { target: { value: "CODE128-A" } });
    fireEvent.keyDown(input, { key: "Return" });
    await waitFor(() => expect(scanned).toEqual(["6001234567890", "CODE128-A"]));
    fireEvent.change(input, { target: { value: "12345678" } });
    fireEvent.click(screen.getByRole("button", { name: "Find" }));
    await waitFor(() => expect(scanned).toEqual(["6001234567890", "CODE128-A", "12345678"]));
  });
});
