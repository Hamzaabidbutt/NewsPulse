import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { handleApiError, requireAdminCapability, logPublishingHistory, canTransition, getAutomationSettings } from "@/lib/admin";
import { gateArticleForPublish } from "@/lib/generation/qa";
import { checkRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { articleUpdateSchema, bodyHasKey } from "@/lib/validation";
import { slugify } from "@/lib/seo";
import { ArticleModel } from "@/models/Article";
import { CategoryModel } from "@/models/Category";
import { ArticleReferenceModel } from "@/models/ArticleReference";
import { PublishingQueueModel } from "@/models/PublishingQueue";
import { Types } from "mongoose";
import { notFound, badRequest } from "@/lib/errors";
import { resolveTagNames, syncReferences, articleToJson } from "@/lib/articles-admin";

type Ctx = { params: Promise<{ id: string }> };

function rateLimited(userId: string): NextResponse | null {
  const rl = checkRateLimit(
    `admin-mutation:${userId}`,
    RATE_LIMITS.adminMutations.limit,
    RATE_LIMITS.adminMutations.windowMs,
  );
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: { code: "rate_limited", message: "Too many requests, please try again later." } },
      { status: 429 },
    );
  }
  return null;
}

async function loadArticle(id: string) {
  if (!Types.ObjectId.isValid(id)) throw notFound("Article not found.");
  const article = await ArticleModel.findById(id)
    .populate("category", "slug name")
    .populate("tags", "name slug")
    .populate("references", "url title publisher")
    .populate("topic", "title");
  if (!article) throw notFound("Article not found.");
  return article;
}

/** GET /api/admin/articles/[id] — one article for editing. */
export async function GET(_req: Request, ctx: Ctx) {
  try {
    await requireAdminCapability("articles.manage");
    await connectDB();
    const { id } = await ctx.params;
    const article = await loadArticle(id);
    return NextResponse.json({ ok: true, article: articleToJson(article.toObject() as unknown as Record<string, unknown>) });
  } catch (err) {
    return handleApiError(err);
  }
}

/** PATCH /api/admin/articles/[id] — edit fields / change status (validated transition). */
export async function PATCH(req: Request, ctx: Ctx) {
  try {
    const user = await requireAdminCapability("articles.manage");
    const limited = rateLimited(user.id);
    if (limited) return limited;
    const body: unknown = await req.json().catch(() => null);
    const parsed = articleUpdateSchema.parse(body);
    // Zod `.default()` fills in ABSENT keys ("" / [] / false), so a
    // `!== undefined` guard alone cannot tell "not sent" from "sent".
    // A partial PATCH must only touch fields actually present in the
    // request body — otherwise any edit wipes the image credit, tags,
    // references, keywords and the featured/breaking flags. (Seen live
    // 2026-12-03: an alt-only PATCH silently cleared featuredImageCredit.)
    const sent = (key: string): boolean => bodyHasKey(body, key);
    await connectDB();
    const { id } = await ctx.params;
    const article = await ArticleModel.findById(id);
    if (!article) throw notFound("Article not found.");

    if (parsed.status && !canTransition(article.status, parsed.status)) {
      throw badRequest(
        `Cannot move an article from "${article.status}" to "${parsed.status}".`,
        "invalid_transition",
      );
    }
    if (parsed.status === "scheduled" && !parsed.scheduledFor && !article.scheduledFor) {
      throw badRequest("Scheduling requires a scheduledFor date.", "scheduled_for_required");
    }
    if (parsed.categoryId) {
      const category = await CategoryModel.findById(parsed.categoryId).lean();
      if (!category) throw notFound("Category not found.");
      article.category = new Types.ObjectId(parsed.categoryId);
    }
    if (parsed.title !== undefined) {
      article.title = parsed.title;
      const newSlug = slugify(parsed.title);
      if (newSlug && newSlug !== article.slug) {
        const clash = await ArticleModel.findOne({ slug: newSlug, _id: { $ne: article._id } }).lean();
        if (clash) {
          return NextResponse.json(
            { ok: false, error: { code: "duplicate_slug", message: "Another article already uses this slug." } },
            { status: 409 },
          );
        }
        article.slug = newSlug;
      }
    }
    const prevStatus = article.status;
    const prevPublishedAt = article.publishedAt;
    if (parsed.excerpt !== undefined) article.excerpt = parsed.excerpt;
    if (parsed.content !== undefined) article.content = parsed.content;
    if (parsed.authorName !== undefined) article.authorName = parsed.authorName;
    if (parsed.authorBio !== undefined) article.authorBio = parsed.authorBio;
    if (parsed.authorId !== undefined)
      article.author = parsed.authorId ? new Types.ObjectId(parsed.authorId) : null;
    if (parsed.seoTitle !== undefined) article.seoTitle = parsed.seoTitle;
    if (parsed.seoDescription !== undefined) article.seoDescription = parsed.seoDescription;
    if (parsed.seoKeywords !== undefined && sent("seoKeywords")) article.seo.keywords = parsed.seoKeywords;
    if (parsed.seoOgImage !== undefined) article.seo.ogImage = parsed.seoOgImage ?? null;
    if (parsed.seoCanonical !== undefined) article.seo.canonical = parsed.seoCanonical ?? null;
    if (parsed.featuredImageUrl !== undefined) article.featuredImageUrl = parsed.featuredImageUrl ?? null;
    if (parsed.featuredImageAlt !== undefined && sent("featuredImageAlt")) article.featuredImageAlt = parsed.featuredImageAlt;
    if (parsed.featuredImageCredit !== undefined && sent("featuredImageCredit")) article.featuredImageCredit = parsed.featuredImageCredit;
    if (parsed.isFeatured !== undefined && sent("isFeatured")) article.isFeatured = parsed.isFeatured;
    if (parsed.isBreaking !== undefined && sent("isBreaking")) article.isBreaking = parsed.isBreaking;
    if (parsed.qualityScore !== undefined) article.qualityScore = parsed.qualityScore;
    if (parsed.topicId !== undefined)
      article.topic = parsed.topicId ? new Types.ObjectId(parsed.topicId) : null;
    if (parsed.tags !== undefined && sent("tags")) article.tags = await resolveTagNames(parsed.tags);
    if (parsed.status !== undefined) {
      article.status = parsed.status;
      if (parsed.status === "published" && prevStatus !== "published") {
        article.publishedAt = new Date();
      }
      if (parsed.status !== "published" && prevStatus === "published") {
        // Unpublishing keeps publishedAt as history; the public site only
        // shows status === "published".
      }
      if (parsed.status === "scheduled") {
        article.scheduledFor = parsed.scheduledFor ? new Date(parsed.scheduledFor) : article.scheduledFor;
      }
      if (parsed.status === "draft") article.scheduledFor = null;
    }
    if (parsed.scheduledFor !== undefined && parsed.status !== "draft") {
      article.scheduledFor = parsed.scheduledFor ? new Date(parsed.scheduledFor) : null;
    }
    // Keep the seo block in sync with the flat fields.
    article.seo.title = article.seoTitle;
    article.seo.description = article.seoDescription;
    article.seo.slug = article.slug;
    await article.save();
    if (parsed.references !== undefined && sent("references")) {
      const refIds = await syncReferences(article._id as Types.ObjectId, parsed.references);
      article.references = refIds;
      await article.save();
    }
    // QUALITY GATE (Phase 4): PATCH is a second publish path — the same
    // gate as POST /publish applies here. A refused publish reverts the
    // status to what it was; the field edits themselves are kept.
    if (parsed.status === "published" && prevStatus !== "published") {
      const settings = await getAutomationSettings();
      const gated = await gateArticleForPublish(
        article._id as Types.ObjectId,
        settings.minQualityScore ?? 70,
      );
      if (gated) {
        article.qualityScore = gated.report.score;
        if (!gated.gate.allowed) {
          article.status = prevStatus;
          article.publishedAt = prevPublishedAt;
          await article.save();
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
        await article.save();
      }
    }
    const action =
      parsed.status === "published" && prevStatus !== "published"
        ? "published"
        : parsed.status === "scheduled"
          ? "scheduled"
          : prevStatus === "published" && parsed.status === "draft"
            ? "unpublished"
            : "edited";
    await logPublishingHistory(String(article._id), action, user, `Article ${action}.`);
    const fresh = await loadArticle(String(article._id));
    return NextResponse.json({ ok: true, article: articleToJson(fresh.toObject() as unknown as Record<string, unknown>) });
  } catch (err) {
    return handleApiError(err);
  }
}

/** DELETE /api/admin/articles/[id] — delete + audit row (confirm is a UI concern). */
export async function DELETE(_req: Request, ctx: Ctx) {
  try {
    const user = await requireAdminCapability("articles.manage");
    const limited = rateLimited(user.id);
    if (limited) return limited;
    await connectDB();
    const { id } = await ctx.params;
    const article = await ArticleModel.findById(id);
    if (!article) throw notFound("Article not found.");
    const title = article.title;
    await ArticleReferenceModel.deleteMany({ article: article._id });
    await PublishingQueueModel.deleteMany({ article: article._id });
    await article.deleteOne();
    // Audit row survives the article (article ref remains as an ObjectId).
    await logPublishingHistory(id, "deleted", user, `Deleted article "${title}".`);
    return NextResponse.json({ ok: true, deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
