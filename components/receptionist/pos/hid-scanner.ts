const MAX_KEY_GAP_MS = 100;
const MAX_AVERAGE_KEY_GAP_MS = 35;
const MIN_BARCODE_LENGTH = 6;
const MAX_BARCODE_LENGTH = 128;

/** Enter-terminated scans are accepted only when the characters arrive at HID speed. */
export class HIDBarcodeBuffer {
  private value = "";
  private firstKeyAt = 0;
  private lastKeyAt = 0;
  private prefixed = false;

  constructor(private readonly prefix: string | null = null) {}

  reset() {
    this.value = "";
    this.firstKeyAt = 0;
    this.lastKeyAt = 0;
    this.prefixed = false;
  }

  push(key: string, at: number): string | null {
    if (this.prefix && key === this.prefix) {
      this.reset();
      this.prefixed = true;
      this.lastKeyAt = at;
      return null;
    }
    if (key === "Enter") {
      const averageGap = this.value.length > 1 ? (this.lastKeyAt - this.firstKeyAt) / (this.value.length - 1) : Infinity;
      const result = this.value.length >= MIN_BARCODE_LENGTH && at - this.lastKeyAt <= MAX_KEY_GAP_MS && averageGap <= MAX_AVERAGE_KEY_GAP_MS
        ? this.value : null;
      this.reset();
      return result;
    }
    if (key.length !== 1 || !/^[\x20-\x7e]$/.test(key)) {
      this.reset();
      return null;
    }
    if (this.lastKeyAt && at - this.lastKeyAt > MAX_KEY_GAP_MS) {
      this.value = "";
      this.firstKeyAt = 0;
      this.prefixed = false;
    }
    if (!this.value) this.firstKeyAt = at;
    this.value += key;
    this.lastKeyAt = at;
    if (this.value.length > MAX_BARCODE_LENGTH) this.reset();
    return null;
  }

  /** A configured hardware prefix permits suffix-free scanners after a short quiet period. */
  flushPrefixed(): string | null {
    const result = this.prefixed && this.value.length >= MIN_BARCODE_LENGTH ? this.value : null;
    this.reset();
    return result;
  }

  get hasPendingInput() { return this.value.length > 0; }
  get isPrefixed() { return this.prefixed; }
}
