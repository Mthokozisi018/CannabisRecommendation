import { isValidPackageWeight } from "@/lib/manager/package-sizes";

const brokenPackageSeparator = /\s*\u00e2\u20ac[\u201c\u201d]\s*(\d+(?:\.\d{1,3})?g)$/iu;

export function normalizeProductName(value: string): string {
  return value.normalize("NFC").trim().replace(brokenPackageSeparator, " \u2013 $1");
}

export function formatPackagedProductName(name: string, grams: string | number): string {
  if (!isValidPackageWeight(grams)) throw new Error("Invalid package weight.");
  return `${normalizeProductName(name)} \u2013 ${Number(grams)}g`;
}
