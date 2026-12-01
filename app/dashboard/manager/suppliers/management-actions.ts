"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireActiveManager } from "@/lib/manager/auth";
import { assertRateLimit, verifyOrigin } from "@/lib/security";
import {
  getSupplierCustomerShare, getSupplierDirectory, getSupplierOpenSales, getSupplierOverview, getSupplierPaymentLinks, getSupplierTab,
  type SupplierTab
} from "@/lib/manager/supplier-dashboard";

export async function searchSupplierDirectoryAction(filters: unknown) {
  try {
    await verifyOrigin();
    return { ok: true as const, result: await getSupplierDirectory(filters) };
  } catch {
    return { ok: false as const, message: "Suppliers could not be loaded. Please retry." };
  }
}

export async function loadSupplierOutstandingSalesAction(supplierId: string) {
  try {
    await verifyOrigin();
    return { ok: true as const, rows: await getSupplierOpenSales(supplierId) };
  } catch {
    return { ok: false as const, message: "Outstanding sales could not be loaded. Please retry." };
  }
}
export async function loadSupplierSalePaymentsAction(supplierId: string, allocationId: string) {
  try {
    await verifyOrigin();
    return { ok: true as const, payments: await getSupplierPaymentLinks(supplierId, [], allocationId) };
  } catch {
    return { ok: false as const, message: "Sale payments could not be loaded. Please retry." };
  }
}
export async function loadSupplierTabAction(supplierId: string, tab: SupplierTab, filters: unknown) {
  try {
    await verifyOrigin();
    return { ok: true as const, result: await getSupplierTab(supplierId, tab, filters) };
  } catch {
    return { ok: false as const, message: "Supplier records could not be loaded. Please retry." };
  }
}
export async function loadSupplierCustomerShareAction(supplierId: string, filters: unknown) {
  try {
    await verifyOrigin();
    return { ok: true as const, result: await getSupplierCustomerShare(supplierId, filters) };
  } catch {
    return { ok: false as const, message: "Customer Share could not be loaded. Please retry." };
  }
}

const paymentSchema = z.object({
  supplierId: z.string().uuid(),
  amount: z.number().positive().max(100000000).refine(value => Math.abs(Math.round(value * 100) - value * 100) < 0.000001),
  paymentDate: z.iso.date(),
  method: z.enum(["Cash", "EFT", "Bank transfer", "Other"]),
  reference: z.string().trim().max(120).default(""),
  notes: z.string().trim().max(2000).default(""),
  requestId: z.string().uuid()
});
export async function recordSupplierPaymentAction(input: unknown) {
  try {
    await verifyOrigin();
    const { supabase, user } = await requireActiveManager();
    await assertRateLimit(`manager:supplier-payment:${user.id}`, 20, 60_000);
    const parsed = paymentSchema.parse(input);
    const { error } = await supabase.rpc("record_supplier_payment_v2", {
      p_supplier_id: parsed.supplierId, p_amount: parsed.amount,
      p_payment_date: parsed.paymentDate, p_method: parsed.method,
      p_reference: parsed.reference, p_notes: parsed.notes, p_request_id: parsed.requestId
    });
    if (error) {
      if (error.message.includes("exceeds outstanding")) throw new Error("Payment exceeds the outstanding balance.");
      if (error.message.includes("duplicate key")) throw new Error("This payment reference has already been recorded.");
      throw new Error("Payment could not be recorded. Check the balance and retry.");
    }
    revalidatePath(`/dashboard/manager/suppliers/${parsed.supplierId}`);
    return { ok: true as const, overview: await getSupplierOverview(parsed.supplierId) };
  } catch (error) {
    return { ok: false as const, message: error instanceof Error ? error.message : "Payment could not be recorded." };
  }
}

const selectedPaymentSchema = z.object({
  supplierId: z.string().uuid(),
  allocationIds: z.array(z.string().uuid()).min(1).max(10000).refine(ids => new Set(ids).size === ids.length),
  amount: z.number().positive().max(100000000).refine(value => Math.abs(Math.round(value * 100) - value * 100) < 0.000001),
  paymentDate: z.iso.date(),
  method: z.enum(["Cash", "EFT", "Card", "Other"]),
  reference: z.string().trim().max(120).default(""),
  notes: z.string().trim().max(2000).default(""),
  requestId: z.string().uuid()
});
export async function recordSupplierSalesPaymentAction(input: unknown) {
  try {
    await verifyOrigin();
    const { supabase, user } = await requireActiveManager();
    await assertRateLimit(`manager:supplier-payment:${user.id}`, 20, 60_000);
    const parsed = selectedPaymentSchema.parse(input);
    const { error } = await supabase.rpc("record_supplier_payment_for_sales", {
      p_supplier_id: parsed.supplierId, p_allocation_ids: parsed.allocationIds,
      p_amount: parsed.amount, p_payment_date: parsed.paymentDate, p_method: parsed.method,
      p_reference: parsed.reference, p_notes: parsed.notes, p_request_id: parsed.requestId
    });
    if (error) {
      if (error.message.includes("exceeds")) throw new Error("Payment exceeds the selected sales balance.");
      if (error.message.includes("already used")) throw new Error("This payment request was already used for a different payment.");
      if (error.message.includes("unavailable")) throw new Error("The selected sale is no longer available for payment.");
      throw new Error("Payment could not be recorded. Refresh the outstanding sales and retry.");
    }
    revalidatePath(`/dashboard/manager/suppliers/${parsed.supplierId}`);
    return { ok: true as const, overview: await getSupplierOverview(parsed.supplierId) };
  } catch (error) {
    return { ok: false as const, message: error instanceof Error ? error.message : "Payment could not be recorded." };
  }
}
