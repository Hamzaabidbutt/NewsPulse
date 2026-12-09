import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { handleApiError, requireAdminCapability } from "@/lib/admin";
import { checkRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { topicStatusSchema } from "@/lib/validation";
import { TrendingTopicModel } from "@/models/TrendingTopic";
import { Types } from "mongoose";
import { notFound } from "@/lib/errors";

/** GET /api/admin/topics/[id] — one topic. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    await requireAdminCapability("topics.manage");
    await connectDB();
    const { id } = await ctx.params;
    if (!Types.ObjectId.isValid(id)) throw notFound("Topic not found.");
    const topic = await TrendingTopicModel.findById(id).populate("category", "slug name").lean();
    if (!topic) throw notFound("Topic not found.");
    return NextResponse.json({
      ok: true,
      topic: {
        id: String(topic._id),
        title: topic.title,
        keywords: topic.keywords,
        source: topic.source,
        sourceUrl: topic.sourceUrl,
        score: topic.score,
        status: topic.status,
        category: topic.category
          ? { id: String((topic.category as { _id: unknown })._id), slug: (topic.category as { slug?: string }).slug, name: (topic.category as { name?: string }).name }
          : null,
        discoveredAt: topic.discoveredAt,
        scoreBreakdown: topic.scoreBreakdown,
        dedupeKey: topic.dedupeKey,
        notes: topic.notes,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

/** PATCH /api/admin/topics/[id] — approve / reject / mark used / expire. */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAdminCapability("topics.manage");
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
    const parsed = topicStatusSchema.parse(body);
    await connectDB();
    const { id } = await ctx.params;
    if (!Types.ObjectId.isValid(id)) throw notFound("Topic not found.");
    const topic = await TrendingTopicModel.findById(id);
    if (!topic) throw notFound("Topic not found.");
    topic.status = parsed.status;
    if (parsed.notes !== undefined) topic.notes = parsed.notes;
    await topic.save();
    return NextResponse.json({
      ok: true,
      topic: { id: String(topic._id), title: topic.title, status: topic.status, score: topic.score },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
