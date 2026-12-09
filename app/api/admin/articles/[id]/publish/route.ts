import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { handleApiError, requireAdminCapability, logPublishingHistory, canTransition } from "@/lib/admin";
import { checkRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { ArticleModel } from "@/models/Article";
import { PublishingQueueModel } from "@/models/PublishingQueue";
import { TrendingTopicModel } from "@/models/TrendingTopic";
import { getAutomationSettings } from "@/lib/admin";
import { gateArticleForPublish } from "@/lib/generation/qa";
import { Types } from "mongoose";
import { notFound, badRequest } from "@/lib/errors";
import { articleToJson } from "@/lib/articles-admin";

type Ctx = { params: Promise<{ id: string }> };

/** POST /api/admin/articles/[id]/publish — publish a draft/scheduled article now. */
export async function POST(_req: Request, ctx: Ctx) {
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
    await connectDB();
    const { id } = await ctx.params;
    if (!Types.ObjectId.isValid(id)) throw notFound("Article not found.");
    const article = await ArticleModel.findById(id);
    if (!article) throw notFound("Article not found.");
    if (article.status === "published") {
      return NextResponse.json(
        { ok: false, error: { code: "already_published", message: "This article is already published." } },
        { status: 400 },
      );
    }
    if (!canTransition(article.status, "published")) {
      throw badRequest(`Cannot publish an article in status "${article.status}".`, "invalid_transition");
    }
    // QUALITY GATE (Phase 4): a draft whose QA score is below
    // minQualityScore — or which fails a blocking check — MUST NOT be
    // published. The gate runs here in code, not just in the UI, so a
    // weak draft can never go live through this route. The computed
    // score is stored on the article either way.
    const settings = await getAutomationSettings();
    const gated = await gateArticleForPublish(
      article._id as Types.ObjectId,
      settings.minQualityScore ?? 70,
    );
    if (gated) {
      article.qualityScore = gated.report.score;
      await article.save();
      if (!gated.gate.allowed) {
        return NextResponse.json(
          {
            ok: false,
            error: {
              code: "quality_gate_failed",
              message: `This article cannot be published yet: ${gated.gate.reason} Fix the failed checks and try again.`,
            },
            qualityScore: gated.report.score,
            minQualityScore: settings.minQualityScore ?? 70,
            checks: gated.report.checks.map((c) => ({
              id: c.id,
              name: c.name,
              pass: c.pass,
              blocking: c.blocking,
              score: c.score,
              detail: c.detail,
              issues: c.issues,
            })),
          },
          { status: 422 },
        );
      }
    }
    article.status = "published";
    article.publishedAt = new Date();
    article.scheduledFor = null;
    await article.save();
    await PublishingQueueModel.updateMany(
      { article: article._id, status: "queued" },
      { $set: { status: "published" } },
    );
    if (article.topic) {
      await TrendingTopicModel.updateOne(
        { _id: article.topic, status: "approved" },
        { $set: { status: "used" } },
      );
    }
    await logPublishingHistory(String(article._id), "published", user, "Published now from the admin.");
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
