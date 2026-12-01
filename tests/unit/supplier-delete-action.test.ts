import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), manager: vi.fn(), revalidate: vi.fn(), origin: vi.fn(), limit: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
vi.mock("@/lib/manager/auth", () => ({
  requireActiveManager: mocks.manager, requireAdminClient: vi.fn()
}));
vi.mock("@/lib/store-scope", () => ({
  requireAssignedStoreId: (profile: { store_id: string | null }) => {
    if (!profile.store_id) throw new Error("Store assignment required");
    return profile.store_id;
  }
}));
vi.mock("@/lib/security", () => ({ verifyOrigin: mocks.origin, assertRateLimit: mocks.limit }));
vi.mock("@/lib/product-image-upload", () => ({ normalizeSupplierImage: vi.fn(), supplierImageObjectPath: vi.fn() }));
vi.mock("@/lib/manager/suppliers", () => ({ listManagerSupplierData: vi.fn() }));

import { deleteSupplierAction } from "@/app/dashboard/manager/suppliers/actions";

const id = "00000000-0000-4000-8000-000000000001";
afterEach(() => { vi.clearAllMocks(); });

describe("delete supplier server action", () => {
  it("uses the authenticated manager RPC and refreshes the supplier and stock views", async () => {
    mocks.manager.mockResolvedValue({ supabase: { rpc: mocks.rpc }, user: { id: "user-a" }, profile: { store_id: "store-a" } });
    mocks.rpc.mockResolvedValue({ error: null });
    expect(await deleteSupplierAction(id)).toMatchObject({ ok: true, supplierId: id });
    expect(mocks.origin).toHaveBeenCalledOnce();
    expect(mocks.rpc).toHaveBeenCalledWith("delete_supplier_atomic", { p_supplier_id: id });
    expect(mocks.revalidate).toHaveBeenCalledWith("/dashboard/manager/suppliers");
    expect(mocks.revalidate).toHaveBeenCalledWith("/dashboard/manager/inventory/manage");
  });

  it("does not call the RPC for an unassigned store or invalid supplier ID", async () => {
    mocks.manager.mockResolvedValue({ supabase: { rpc: mocks.rpc }, user: { id: "user-a" }, profile: { store_id: null } });
    expect((await deleteSupplierAction(id)).ok).toBe(false);
    expect(mocks.rpc).not.toHaveBeenCalled();
    mocks.manager.mockResolvedValue({ supabase: { rpc: mocks.rpc }, user: { id: "user-a" }, profile: { store_id: "store-a" } });
    expect((await deleteSupplierAction("invalid")).ok).toBe(false);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("returns a clear obligation error without reporting success", async () => {
    mocks.manager.mockResolvedValue({ supabase: { rpc: mocks.rpc }, user: { id: "user-a" }, profile: { store_id: "store-a" } });
    mocks.rpc.mockResolvedValue({ error: { message: "Settle outstanding consignment payments or credits before deleting this supplier" } });
    expect(await deleteSupplierAction(id)).toEqual({ ok: false, message: "Settle outstanding consignment payments or credits before deleting this supplier." });
    expect(mocks.revalidate).not.toHaveBeenCalled();
  });
});
