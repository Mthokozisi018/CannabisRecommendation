import { NextResponse } from "next/server";
import { getReceptionistCustomerById, searchReceptionistCustomers } from "@/lib/receptionist/customers";
import { verifyOrigin } from "@/lib/security";

export const runtime = "nodejs";

// Read-only POST keeps customer names and phone numbers out of URL/access logs.
// Route handlers are not serialized in the client's Server Action queue.
export async function POST(request: Request) {
  const headers = { "Cache-Control": "private, no-store", Vary: "Cookie, Authorization" };
  try {
    await verifyOrigin();
    const input = await request.json();
    const customer = input?.mode === "id" ? await getReceptionistCustomerById(input.query, request.signal) : null;
    const customers = input?.mode === "id" ? (customer ? [customer] : []) : await searchReceptionistCustomers(input, request.signal);
    return NextResponse.json({ ok: true, customers }, { headers });
  } catch {
    return NextResponse.json({ ok: false, message: "Customer search is unavailable. Check your search or sign in again." }, { status: 400, headers });
  }
}
