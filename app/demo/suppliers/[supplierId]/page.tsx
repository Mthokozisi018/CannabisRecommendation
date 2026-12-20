import { FrontendDemo } from "@/components/demo/FrontendDemo";

export default async function DemoSupplierPage({ params }: { params: Promise<{ supplierId: string }> }) {
  const { supplierId } = await params;
  return <FrontendDemo initialSupplierId={supplierId} />;
}
