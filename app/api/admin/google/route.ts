/**
 * GET /api/admin/google — list connected Google accounts + config state.
 * Admin only (settings.manage). Never returns tokens.
 */
import { NextResponse } from "next/server";
import { handleApiError, requireAdminCapability } from "@/lib/admin";
import { googleConfigured } from "@/lib/google/oauth";
import { defaultPropertyUrl, listGoogleAccounts } from "@/lib/google/accounts";

export async function GET() {
  try {
    await requireAdminCapability("settings.manage");
    const accounts = await listGoogleAccounts();
    return NextResponse.json({
      ok: true,
      configured: googleConfigured(),
      defaultPropertyUrl: defaultPropertyUrl(),
      accounts,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
