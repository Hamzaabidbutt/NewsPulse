import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { handleApiError, requireAdminCapability, logPublishingHistory } from "@/lib/admin";
import { checkRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { articleCreateSchema } from "@/lib/validation";
import { slugify } from "@/lib/seo";
import { ArticleModel } from "@/models/Article";
import { CategoryModel } from "@/models/Category";
import { Types } from "mongoose";
import { notFound } from "@/lib/errors";
import { resolveTagNames, syncReferences, articleToJson } from "@/lib/articles-admin";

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

/** GET /api/admin/articles — list with status filter + search + pagination. */
export async function GET(req: Request) {
  try {
    await requireAdminCapability("articles.manage");
    await connectDB();
    const url = new URL(req.url);
    const status = url.searchParams.get("status");
    const category = url.searchParams.get("category");
    const q = url.searchParams.get("q")?.trim();
    const page = Math.max(1, Number(url.searchParams.get("page") ?? "1") || 1);
    const limit = Math.min(50, Math.max(1, Number(url.searchParams.get("limit") ?? "20") || 20));
    const filter: Record<string, unknown> = {};
    if (status) filter.status = status;
    if (category) filter.category = new Types.ObjectId(category);
    if (q) {
      filter.$or = [
        { title: { $regex: q, $options: "i" } },
        { excerpt: { $regex: q, $options: "i" } },
      ];
    }
    const [total, articles] = await Promise.all([
      ArticleModel.countDocuments(filter),
      ArticleModel.find(filter)
        .sort({ updatedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate("category", "slug name")
        .populate("tags", "name slug")
        .lean(),
    ]);
    return NextResponse.json({
      ok: true,
      articles: articles.map((a) => articleToJson(a as unknown as Record<string, unknown>)),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

/** POST /api/admin/articles — create a draft. Slug must be unique (409 on clash). */
export async function POST(req: Request) {
  try {
    const user = await requireAdminCapability("articles.manage");
    const limited = rateLimited(user.id);
    if (limited) return limited;
    const body: unknown = await req.json().catch(() => null);
    const parsed = articleCreateSchema.parse(body);
    await connectDB();
    const category = await CategoryModel.findById(parsed.categoryId).lean();
    if (!category) throw notFound("Category not found.");
    const slug = slugify(parsed.title);
    if (!slug) {
      return NextResponse.json(
        { ok: false, error: { code: "invalid_title", message: "Title must contain letters or numbers." } },
        { status: 400 },
      );
    }
    const slugTaken = await ArticleModel.findOne({ slug }).lean();
    if (slugTaken) {
      return NextResponse.json(
        { ok: false, error: { code: "duplicate_slug", message: "An article with this slug already exists." } },
        { status: 409 },
      );
    }
    const tagIds = await resolveTagNames(parsed.tags);
    const article = await ArticleModel.create({
      title: parsed.title,
      slug,
      excerpt: parsed.excerpt,
      content: parsed.content,
      category: new Types.ObjectId(parsed.categoryId),
      authorName: parsed.authorName,
      authorBio: parsed.authorBio,
      author: parsed.authorId ? new Types.ObjectId(parsed.authorId) : null,
      seoTitle: parsed.seoTitle,
      seoDescription: parsed.seoDescription,
      seo: {
        title: parsed.seoTitle,
        description: parsed.seoDescription,
        slug,
        keywords: parsed.seoKeywords,
        ogImage: parsed.seoOgImage ?? null,
        canonical: parsed.seoCanonical ?? null,
      },
      featuredImageUrl: parsed.featuredImageUrl ?? null,
      featuredImageAlt: parsed.featuredImageAlt,
      featuredImageCredit: parsed.featuredImageCredit,
      tags: tagIds,
      sources: parsed.sources,
      status: "draft",
      isFeatured: parsed.isFeatured,
      isBreaking: parsed.isBreaking,
      topic: parsed.topicId ? new Types.ObjectId(parsed.topicId) : null,
    });
    const refIds = await syncReferences(article._id as Types.ObjectId, parsed.references);
    article.references = refIds;
    await article.save();
    await logPublishingHistory(String(article._id), "edited", user, "Draft created.");
    const fresh = await ArticleModel.findById(article._id)
      .populate("category", "slug name")
      .populate("tags", "name slug")
      .populate("references", "url title publisher")
      .lean();
    return NextResponse.json(
      { ok: true, article: articleToJson(fresh as unknown as Record<string, unknown>) },
      { status: 201 },
    );
  } catch (err) {
    return handleApiError(err);
  }
}
