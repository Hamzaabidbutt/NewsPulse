import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { handleApiError, requireAdminCapability } from "@/lib/admin";
import { PublishingHistoryModel } from "@/models/PublishingHistory";

/** GET /api/admin/history — recent publishing activity (audit log), newest first. */
export async function GET(req: Request) {
  try {
    await requireAdminCapability("analytics.view");
    await connectDB();
    const url = new URL(req.url);
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") ?? "25") || 25));
    const articleId = url.searchParams.get("articleId");
    const filter: Record<string, unknown> = {};
    if (articleId) filter.article = articleId;
    const rows = await PublishingHistoryModel.find(filter)
      .sort({ at: -1 })
      .limit(limit)
      .populate("article", "title slug")
      .lean();
    return NextResponse.json({
      ok: true,
      history: rows.map((h) => ({
        id: String(h._id),
        action: h.action,
        actor: h.actor,
        actorName: h.actorName,
        at: h.at,
        note: h.note,
        article: h.article
          ? { id: String((h.article as { _id: unknown })._id), title: (h.article as { title?: string }).title, slug: (h.article as { slug?: string }).slug }
          : null,
      })),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
