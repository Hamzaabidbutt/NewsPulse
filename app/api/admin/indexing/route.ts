/**
 * GET /api/admin/indexing — list indexing submissions (newest first).
 * Admin/editor (analytics.view). Includes the article title/slug so the
 * admin page can show what each row is.
 */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { handleApiError, requireAdminCapability } from "@/lib/admin";
import { IndexingSubmissionModel } from "@/models/IndexingSubmission";

export async function GET(req: Request) {
  try {
    await requireAdminCapability("analytics.view");
    await connectDB();
    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status");
    const filter: Record<string, unknown> = {};
    if (status) filter.status = status;
    const rows = await IndexingSubmissionModel.find(filter)
      .sort({ updatedAt: -1 })
      .limit(100)
      .populate("article", "title slug status")
      .lean();
    return NextResponse.json({ ok: true, submissions: rows });
  } catch (err) {
    return handleApiError(err);
  }
}
