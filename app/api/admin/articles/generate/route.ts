/**
 * POST /api/admin/articles/generate — run the generation pipeline for
 * one topic (research → outline → generate → SEO → image → QA → draft).
 *
 * Honest states, all returned as 200 with an explicit `code` so the
 * admin UI can show them plainly:
 * - ai_not_configured: no OPENAI_API_KEY is set. No article is created;
 *   the topic stays queued. This is the expected state until Adam adds
 *   the key (see docs/DELIVERY.md Phase 4).
 * - research_insufficient: fewer than 2 publisher pages could be fetched.
 * - success: article saved as draft (or published only when autoPublish
 *   is on, manual approval is off, and the QA gate passed).
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { Types } from "mongoose";
import { connectDB } from "@/lib/db";
import { handleApiError, requireAdminCapability } from "@/lib/admin";
import { checkRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { runGeneration } from "@/lib/generation/pipeline";
import { TrendingTopicModel } from "@/models/TrendingTopic";
import { notFound, badRequest } from "@/lib/errors";

const generateSchema = z.object({ topicId: z.string().min(1) });

export async function POST(req: Request) {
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
    const parsed = generateSchema.parse(body);
    if (!Types.ObjectId.isValid(parsed.topicId)) throw notFound("Topic not found.");
    await connectDB();
    const topic = await TrendingTopicModel.findById(parsed.topicId).lean();
    if (!topic) throw notFound("Topic not found.");
    if (topic.status === "rejected" || topic.status === "expired") {
      throw badRequest(`Cannot generate for a ${topic.status} topic.`, "invalid_topic_status");
    }
    const outcome = await runGeneration(parsed.topicId, { triggeredBy: user.id });
    return NextResponse.json({
      ok: outcome.status === "success" || outcome.status === "already_published",
      code: outcome.status,
      generationLogId: outcome.generationLogId,
      articleId: outcome.articleId,
      articleStatus: outcome.articleStatus,
      qualityScore: outcome.qualityScore,
      intent: outcome.intent,
      error: outcome.error,
      note: outcome.note,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
