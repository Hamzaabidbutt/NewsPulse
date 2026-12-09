/**
 * POST /api/admin/google/[id]/disconnect — disconnect one Google account.
 * Admin only (settings.manage). Keeps the row + encrypted token so
 * reconnect is easy; status becomes "disconnected".
 */
import { NextResponse } from "next/server";
import { handleApiError, requireAdminCapability } from "@/lib/admin";
import { disconnectAccount } from "@/lib/google/accounts";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireAdminCapability("settings.manage");
    const { id } = await params;
    const account = await disconnectAccount(id);
    return NextResponse.json({ ok: true, account });
  } catch (err) {
    return handleApiError(err);
  }
}
