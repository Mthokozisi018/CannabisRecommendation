import type { ManagerReceptionistAccount } from "@/lib/manager/data";

export const initialDemoStaff: ManagerReceptionistAccount[] = [
  { id: "demo-staff-thando", first_name: "Thando", surname: "Nkosi", full_name: "Thando Nkosi", email: "thando.nkosi@example.test", physical_address: null, account_status: "active", is_active: true, account_setup_complete: true, temporary_password_active: false, created_at: "2026-01-15T08:00:00.000Z" },
  { id: "demo-staff-lerato", first_name: "Lerato", surname: "Mokoena", full_name: "Lerato Mokoena", email: "lerato.mokoena@example.test", physical_address: null, account_status: "active", is_active: true, account_setup_complete: true, temporary_password_active: false, created_at: "2026-02-10T08:00:00.000Z" },
  { id: "demo-staff-sipho", first_name: "Sipho", surname: "Dlamini", full_name: "Sipho Dlamini", email: "sipho.dlamini@example.test", physical_address: null, account_status: "active", is_active: true, account_setup_complete: true, temporary_password_active: false, created_at: "2026-03-05T08:00:00.000Z" }
];

export function baselineDemoReceptionist(receiptId: string) {
  const match = /^DEMO-HIST-(\d+)/.exec(receiptId);
  return match ? initialDemoStaff[(Number(match[1]) - 1) % initialDemoStaff.length].full_name! : null;
}
