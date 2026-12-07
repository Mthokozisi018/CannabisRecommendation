import { describe, expect, it } from "vitest";
import { HIDBarcodeBuffer } from "@/components/receptionist/pos/hid-scanner";

function send(buffer: HIDBarcodeBuffer, barcode: string, start = 100) {
  for (const [index, key] of [...barcode].entries()) buffer.push(key, start + index * 8);
  return buffer.push("Enter", start + barcode.length * 8);
}

describe("POS HID barcode buffer", () => {
  it("accepts Enter-terminated scans, preserving leading zeros and repeated scans", () => {
    const buffer = new HIDBarcodeBuffer();
    expect(send(buffer, "06001234567890")).toBe("06001234567890");
    expect(send(buffer, "06001234567890", 300)).toBe("06001234567890");
  });

  it("rejects ordinary paced typing, short strings, and incomplete scans", () => {
    const buffer = new HIDBarcodeBuffer();
    for (const [index, key] of [..."06001234567890"].entries()) buffer.push(key, 100 + index * 120);
    expect(buffer.push("Enter", 1800)).toBeNull();
    for (const [index, key] of [..."06001234567890"].entries()) buffer.push(key, 2000 + index * 60);
    expect(buffer.push("Enter", 2860)).toBeNull();
    expect(send(buffer, "12345")).toBeNull();
    expect(buffer.flushPrefixed()).toBeNull();
  });

  it("supports a configured F9 prefix when the scanner has no Enter suffix", () => {
    const buffer = new HIDBarcodeBuffer("F9");
    buffer.push("F9", 100);
    for (const [index, key] of [..."6001234567891"].entries()) buffer.push(key, 108 + index * 8);
    expect(buffer.flushPrefixed()).toBe("6001234567891");
    expect(buffer.flushPrefixed()).toBeNull();
  });
});
