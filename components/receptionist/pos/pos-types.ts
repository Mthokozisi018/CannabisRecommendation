import type { Route } from "next";
import type { ReceptionistCategory, ReceptionistProduct } from "@/lib/receptionist/products";
import type { CheckoutInput, CheckoutResult } from "@/app/dashboard/receptionist/actions";
import type { DashboardAccountProfile } from "@/components/account/account-types";
import type { ReceptionistPOSCustomer } from "@/lib/receptionist/customers";
import type { POSReceipt } from "@/lib/pos-receipt";
import type { POSPayment } from "@/lib/pos-payment";
import type { ReactNode } from "react";

export type ReceptionistCheckoutAction = (input: CheckoutInput) => Promise<CheckoutResult>;

export type CartItem = {
  productId: string;
  name: string;
  categoryName: string;
  subcategory: string;
  imageSrc: string;
  unitPrice: number;
  quantity: number;
  stockAvailable: number;
  sizeLabel: string | null;
};

export type POSMessage = {
  tone: "success" | "error";
  text: string;
};

export type SelectedPOSCustomer = ReceptionistPOSCustomer;

export type ReceptionistPOSProps = {
  products: ReceptionistProduct[];
  categories: ReceptionistCategory[];
  unavailableReason?: string;
  initialCategory?: string;
  profileLabel: string;
  accountProfile?: DashboardAccountProfile;
  accountRole?: "manager" | "receptionist";
  isDemo?: boolean;
  storeName?: string;
  saleOwnerId?: string;
  saleStoreId?: string;
  backToDashboardHref?: Route<string>;
  onBackToDashboard?: () => void;
  headerActions?: ReactNode;
  checkoutAction?: ReceptionistCheckoutAction;
  demoCustomers?: SelectedPOSCustomer[];
  demoReceipts?: POSReceipt[];
  onDemoRegisterCustomer?: (customer: { firstName: string; surname: string; phoneNumber: string }) => SelectedPOSCustomer;
  onDemoSale?: (input: { checkoutId: string; customer: SelectedPOSCustomer; payment: POSPayment; items: CartItem[] }) => POSReceipt;
  onDemoAmendReceipt?: (input: { saleId: string; kind: "payment_correction" | "refund"; payment: POSPayment; reason: string }) => POSReceipt | null;
};

export type SubcategoryOption = {
  label: string;
  value: string;
  count: number;
};

export type CultivationOption = {
  label: string;
  value: string;
  count: number;
};
