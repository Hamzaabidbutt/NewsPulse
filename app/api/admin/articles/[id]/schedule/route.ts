import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { handleApiError, requireAdminCapability, logPublishingHistory, canTransition } from "@/lib/admin";
import { checkRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { articleScheduleSchema } from "@/lib/validation";
import { ArticleModel } from "@/models/Article";
import { PublishingQueueModel } from "@/models/PublishingQueue";
import { Types } from "mongoose";
import { notFound, badRequest } from "@/lib/errors";
import { articleToJson } from "@/lib/articles-admin";

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST /api/admin/articles/[id]/schedule — schedule a draft for a future
 * publish time. Creates/updates the single PublishingQueue row for the
 * article (one queue entry per article). Past dates are rejected.
 */
export async function POST(req: Request, ctx: Ctx) {
  try {
    const user = await requireAdminCapability("articles.manage");
    const rl = checkRateLimit(
      `admin-mutation:${user.id}`,
      RATE_LIMITS.adminMutations.limit,
      RATE_LIMITS.adminMutations.windowMs,
    );
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false, error: { code: "rate_limited", message: "Too many requests, please try again later." } },
        { status: 429 },
      );
    }
    const body: unknown = await req.json().catch(() => null);
    const parsed = articleScheduleSchema.parse(body);
    const scheduledFor = new Date(parsed.scheduledFor);
    if (scheduledFor.getTime() <= Date.now()) {
      throw badRequest("scheduledFor must be in the future.", "scheduled_for_past");
    }
    await connectDB();
    const { id } = await ctx.params;
    if (!Types.ObjectId.isValid(id)) throw notFound("Article not found.");
    const article = await ArticleModel.findById(id);
    if (!article) throw notFound("Article not found.");
    if (article.status === "published") {
      throw badRequest("A published article cannot be scheduled. Unpublish it first.", "invalid_transition");
    }
    if (!canTransition(article.status, "scheduled")) {
      throw badRequest(`Cannot schedule an article in status "${article.status}".`, "invalid_transition");
    }
    article.status = "scheduled";
    article.scheduledFor = scheduledFor;
    await article.save();
    await PublishingQueueModel.findOneAndUpdate(
      { article: article._id },
      {
        $set: { scheduledFor, status: "queued", lastError: null },
        $setOnInsert: { attempts: 0, jobId: null },
      },
      { upsert: true, returnDocument: "after" },
    );
    await logPublishingHistory(
      String(article._id),
      "scheduled",
      user,
      `Scheduled for ${scheduledFor.toISOString()}.`,
    );
    const fresh = await ArticleModel.findById(article._id)
      .populate("category", "slug name")
      .populate("tags", "name slug")
      .populate("references", "url title publisher")
      .populate("topic", "title")
      .lean();
    return NextResponse.json({ ok: true, article: articleToJson(fresh as unknown as Record<string, unknown>) });
  } catch (err) {
    return handleApiError(err);
  }
}
