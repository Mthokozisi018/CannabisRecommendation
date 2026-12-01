"use server";

import { verifyOrigin } from "@/lib/security";
import { getManagerStockTakeSession, searchManagerStockTakeHistory } from "@/lib/manager/stock-take-history";

export async function searchStockTakeHistoryAction(filters: unknown) {
  try {
    await verifyOrigin();
    return { ok: true as const, result: await searchManagerStockTakeHistory(filters) };
  } catch (error) {
    return { ok: false as const, message: error instanceof Error ? error.message : "History unavailable." };
  }
}

export async function loadStockTakeSessionAction(sessionId: string) {
  try {
    await verifyOrigin();
    return { ok: true as const, result: await getManagerStockTakeSession(sessionId) };
  } catch (error) {
    return { ok: false as const, message: error instanceof Error ? error.message : "Session unavailable." };
  }
}
