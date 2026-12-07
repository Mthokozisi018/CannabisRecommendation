import "server-only";

import { requireActiveManager } from "@/lib/manager/auth";
import { requireAssignedStoreId } from "@/lib/store-scope";

export type PackagingConfiguration = {
  id: string;
  name: string;
  weightGrams: number;
};

export async function listManagerPackagingConfigurations(): Promise<PackagingConfiguration[]> {
  const { supabase, profile } = await requireActiveManager();
  const storeId = requireAssignedStoreId(profile, "Manager");
  const { data, error } = await supabase.from("packaging_configurations")
    .select("id,name,weight_grams").eq("store_id", storeId)
    .order("weight_grams", { ascending: true });
  if (error) throw new Error("Saved package sizes could not be loaded. Apply the latest database migration.");
  return (data ?? []).map(row => ({ id: row.id, name: row.name, weightGrams: Number(row.weight_grams) }));
}
