export const MAX_PACKAGE_WEIGHT_GRAMS = 1_000_000;

const packageDivider = String.raw`(?:\u2013|\u2014|-|\u00e2\u20ac\u201c)`;

export function packageFamilyName(product: { category: string; product_name: string }): string {
  const suffix = product.category === "Flower" ? "g" : "\\s+pack";
  const size = product.category === "Flower" ? "\\d+(?:\\.\\d+)?" : "\\d+";
  return product.product_name.replace(new RegExp(`\\s${packageDivider}\\s${size}${suffix}$`, "u"), "");
}

export function isValidPackageWeight(value: string | number): boolean {
  const text = String(value).trim();
  return /^\d+(?:\.\d{1,3})?$/.test(text) && Number(text) > 0 && Number(text) <= MAX_PACKAGE_WEIGHT_GRAMS;
}

export function packageWeightLabel(value: string | number): string {
  return `${Number(value)}g package`;
}

export function packagingStickerLabel(category: string, weight?: number | string | null): string | null {
  if (weight != null && isValidPackageWeight(weight)) return `${Number(weight)}g`;
  return category === "Flower" ? "Loose Grams" : null;
}

export function existingPackageWeights(products: readonly { category: string; package_size_grams?: number | null }[]): number[] {
  return [...new Set(products
    .filter((product) => product.category === "Flower" && product.package_size_grams != null && isValidPackageWeight(product.package_size_grams))
    .map((product) => Number(product.package_size_grams)))].sort((a, b) => a - b);
}
