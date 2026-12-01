import { packagingStickerLabel } from "@/lib/manager/package-sizes";

export function PackagingSticker({ category, weight }: { category: string; weight?: number | string | null }) {
  const label = packagingStickerLabel(category, weight);
  if (!label) return null;

  return <span aria-label={label === "Loose Grams" ? "Loose grams product" : `${label} package`}
    className="gc-packaging-sticker pointer-events-none absolute left-2 top-2 z-10 max-w-[calc(100%-4rem)] rounded-l-md rounded-r-full border border-lime-200/75 bg-[linear-gradient(135deg,#c5f75a,#79bd22)] px-2.5 py-1 text-center text-[0.65rem] font-black leading-tight tracking-wide text-[#09200b] shadow-[0_3px_10px_rgba(0,0,0,0.5)] sm:text-xs">
    {label}
  </span>;
}
