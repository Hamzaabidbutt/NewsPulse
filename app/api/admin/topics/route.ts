import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { handleApiError, requireAdminCapability } from "@/lib/admin";
import { checkRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { topicCreateSchema } from "@/lib/validation";
import { slugify } from "@/lib/seo";
import { TrendingTopicModel } from "@/models/TrendingTopic";
import { ResearchSourceModel } from "@/models/ResearchSource";
import { Types } from "mongoose";
import type { SessionUser } from "@/lib/auth";

function rateLimited(user: SessionUser): NextResponse | null {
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
  return null;
}

/** GET /api/admin/topics — list with status/category filters + pagination. */
export async function GET(req: Request) {
  try {
    await requireAdminCapability("topics.manage");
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
    if (q) filter.title = { $regex: q, $options: "i" };
    const [total, topics] = await Promise.all([
      TrendingTopicModel.countDocuments(filter),
      TrendingTopicModel.find(filter)
        .sort({ score: -1, discoveredAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate("category", "slug name")
        .lean(),
    ]);
    // Research sources per topic (additive — Phase 2 clients ignore this field).
    const topicIds = topics.map((t) => t._id);
    const sources = await ResearchSourceModel.find({ topic: { $in: topicIds } })
      .sort({ fetchedAt: -1 })
      .lean();
    const sourcesByTopic = new Map<string, typeof sources>();
    for (const source of sources) {
      const key = String(source.topic);
      const list = sourcesByTopic.get(key) ?? [];
      list.push(source);
      sourcesByTopic.set(key, list);
    }
    const sourceShape = (s: (typeof sources)[number]) => ({
      id: String(s._id),
      url: s.url,
      title: s.title,
      publisher: s.publisher,
      publishedAt: s.publishedAt,
      credibility: s.credibility,
      snippet: s.snippet,
      fetchedAt: s.fetchedAt,
    });
    return NextResponse.json({
      ok: true,
      topics: topics.map((t) => ({
        id: String(t._id),
        title: t.title,
        keywords: t.keywords,
        source: t.source,
        sourceUrl: t.sourceUrl,
        score: t.score,
        status: t.status,
        category: t.category
          ? { id: String((t.category as { _id: unknown })._id), slug: (t.category as { slug?: string }).slug, name: (t.category as { name?: string }).name }
          : null,
        discoveredAt: t.discoveredAt,
        scoreBreakdown: t.scoreBreakdown,
        dedupeKey: t.dedupeKey,
        notes: t.notes,
        sources: (sourcesByTopic.get(String(t._id)) ?? []).map(sourceShape),
      })),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

/**
 * POST /api/admin/topics — manually add a topic.
 * Dedupe: dedupeKey is slug(title) + source. If an existing topic has the
 * same key (or a very similar title), the response carries
 * `dedupeWarning` with the existing topic — the caller decides whether
 * to proceed. The unique index still rejects an exact duplicate (409).
 */
export async function POST(req: Request) {
  try {
    const user = await requireAdminCapability("topics.manage");
    const limited = rateLimited(user);
    if (limited) return limited;
    const body: unknown = await req.json().catch(() => null);
    const parsed = topicCreateSchema.parse(body);
    await connectDB();
    const dedupeKey = `${slugify(parsed.title)}::${slugify(parsed.source)}`;
    const existing = await TrendingTopicModel.findOne({ dedupeKey }).lean();
    if (existing) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "duplicate_topic",
            message: "A very similar topic already exists.",
            dedupeWarning: {
              id: String(existing._id),
              title: existing.title,
              status: existing.status,
              score: existing.score,
            },
          },
        },
        { status: 409 },
      );
    }
    // Similar-title warning (non-blocking): same first 40 chars of the title.
    const similar = await TrendingTopicModel.findOne({
      title: { $regex: `^${parsed.title.slice(0, 40).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, $options: "i" },
    })
      .lean();
    const topic = await TrendingTopicModel.create({
      title: parsed.title,
      keywords: parsed.keywords,
      source: parsed.source,
      sourceUrl: parsed.sourceUrl,
      score: parsed.score,
      status: "discovered",
      category: parsed.categoryId ? new Types.ObjectId(parsed.categoryId) : null,
      scoreBreakdown: parsed.scoreBreakdown ?? {},
      dedupeKey,
      notes: parsed.notes,
    });
    return NextResponse.json(
      {
        ok: true,
        topic: {
          id: String(topic._id),
          title: topic.title,
          status: topic.status,
          score: topic.score,
          dedupeKey: topic.dedupeKey,
        },
        dedupeWarning: similar
          ? { id: String(similar._id), title: similar.title, status: similar.status, score: similar.score }
          : null,
      },
      { status: 201 },
    );
  } catch (err) {
    return handleApiError(err);
  }
}
