import { NextResponse } from "next/server";
import { handleApiError, requireAdminCapability } from "@/lib/admin";
import { getOverviewStats } from "@/lib/overview";

/** GET /api/admin/overview — dashboard counters + today's progress + recent activity. */
export async function GET() {
  try {
    await requireAdminCapability("analytics.view");
    const overview = await getOverviewStats();
    return NextResponse.json({ ok: true, overview });
  } catch (err) {
    return handleApiError(err);
  }
}
