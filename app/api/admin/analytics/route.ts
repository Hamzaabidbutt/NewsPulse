import { NextResponse } from "next/server";
import { handleApiError, requireAdminCapability } from "@/lib/admin";
import { getAnalytics } from "@/lib/analytics";

/**
 * GET /api/admin/analytics — real numbers from the DB only.
 * Google Search Console is NOT connected: the response says so honestly
 * and never invents impressions, clicks, or traffic. If there are no
 * articles, the aggregates are empty and the UI says so.
 */
export async function GET() {
  try {
    await requireAdminCapability("analytics.view");
    const analytics = await getAnalytics();
    return NextResponse.json({ ok: true, analytics });
  } catch (err) {
    return handleApiError(err);
  }
}
