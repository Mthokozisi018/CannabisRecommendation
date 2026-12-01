import { ReceptionistPOS } from "@/components/receptionist/ReceptionistPOS";
import type { DashboardAccountProfile } from "@/components/account/account-types";
import { getCurrentStaff } from "@/lib/dal/auth";
import { requireCompletedReceptionistDashboardSession, type DashboardSession } from "@/lib/dashboard-session";
import { listReceptionistCatalog } from "@/lib/receptionist/products";

function accountProfileFromSession(session: DashboardSession): DashboardAccountProfile {
  return {
    firstName: session.profile.first_name ?? session.displayName.split(/\s+/)[0] ?? "",
    surname: session.profile.surname ?? "",
    email: session.email,
    phoneNumber: session.profile.phone_number ?? session.profile.mobile_number ?? "",
    alternativePhone: session.profile.alternative_phone ?? "",
    physicalAddress: session.profile.physical_address ?? "",
    city: session.profile.city ?? "",
    province: session.profile.province ?? "",
    postalCode: session.profile.postal_code ?? "",
    country: session.profile.country ?? "South Africa",
    employeeId: session.profile.employee_id ?? ""
  };
}

export async function ReceptionistPOSPage({ category }: { category?: string }) {
  const session = await requireCompletedReceptionistDashboardSession();
  const [catalog, staff] = await Promise.all([listReceptionistCatalog(), getCurrentStaff()]);
  const profileLabel = staff?.role === "manager" ? "Manager" : "Receptionist";
  const backToDashboardHref = staff?.role === "manager" ? "/dashboard/manager" : undefined;

  return (
    <ReceptionistPOS
      key={`${session.authUserId}:${session.storeId}`}
      products={catalog.products}
      categories={catalog.categories}
      unavailableReason={catalog.unavailableReason}
      initialCategory={category}
      profileLabel={profileLabel}
      accountRole={session?.isManager ? "manager" : "receptionist"}
      accountProfile={session ? accountProfileFromSession(session) : undefined}
      storeName={session?.storeName ?? "DISPENSARY"}
      saleOwnerId={session.authUserId}
      saleStoreId={session.storeId}
      backToDashboardHref={backToDashboardHref}
    />
  );
}
