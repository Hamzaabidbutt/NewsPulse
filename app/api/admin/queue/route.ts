import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { handleApiError, requireAdminCapability } from "@/lib/admin";
import { PublishingQueueModel } from "@/models/PublishingQueue";

/** GET /api/admin/queue — the publishing queue (scheduled articles awaiting publish). */
export async function GET(req: Request) {
  try {
    await requireAdminCapability("articles.manage");
    await connectDB();
    const url = new URL(req.url);
    const status = url.searchParams.get("status");
    const filter: Record<string, unknown> = {};
    if (status) filter.status = status;
    const rows = await PublishingQueueModel.find(filter)
      .sort({ scheduledFor: 1 })
      .limit(50)
      .populate("article", "title slug status")
      .lean();
    return NextResponse.json({
      ok: true,
      queue: rows.map((q) => ({
        id: String(q._id),
        scheduledFor: q.scheduledFor,
        status: q.status,
        attempts: q.attempts,
        lastError: q.lastError,
        jobId: q.jobId,
        article: q.article
          ? { id: String((q.article as { _id: unknown })._id), title: (q.article as { title?: string }).title, slug: (q.article as { slug?: string }).slug, status: (q.article as { status?: string }).status }
          : null,
      })),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
