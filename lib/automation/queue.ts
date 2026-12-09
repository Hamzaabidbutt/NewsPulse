/**
 * Queue consumer — publish due PublishingQueue rows through the same
 * gated publish path the admin publish API uses (lib/generation/qa).
 *
 * A row is due when scheduledFor <= now and status is `queued`, or
 * `failed` with attempts left (< 3) — a failed row is retried by the
 * next run, with its attempts counter as the backoff record. Each row
 * is claimed (status -> publishing) before work starts so two runners
 * cannot publish the same article twice.
 *
 * Outcomes per row:
 *  - gate passes  -> article published, queue row published, audit log.
 *  - gate fails   -> article stays a draft (qualityScore stored),
 *                    queue row failed + lastError (deterministic: the
 *                    article needs human editing, not more retries —
 *                    but attempts still cap at 3).
 *  - article gone -> queue row failed + lastError.
 * A single row's failure never stops the batch: it is logged and the
 * consumer moves on to the next row.
 */
import { Types } from "mongoose";
import { connectDB } from "../db";
import { logger } from "../logger";
import { logPublishingHistory } from "../admin";
import { gateArticleForPublish } from "../generation/qa";
import { withRetryOn429 } from "../retry";
import { ArticleModel } from "@/models/Article";
import { PublishingQueueModel } from "@/models/PublishingQueue";
import { TrendingTopicModel } from "@/models/TrendingTopic";

export const QUEUE_BATCH_LIMIT = 5;
export const QUEUE_MAX_ATTEMPTS = 3;

export interface QueueConsumeResult {
  attempted: number;
  published: string[];
  failed: { articleId: string; error: string }[];
}

/**
 * Publish ONE queued article through the quality gate. Returns a
 * human-readable outcome; never throws for a per-article problem
 * (those become `failed` rows) — only a DB failure propagates.
 */
export async function publishQueuedArticle(
  queueId: Types.ObjectId,
  opts: { minQualityScore?: number; fetchFn?: typeof fetch } = {},
): Promise<{ ok: boolean; articleId: string | null; error: string | null }> {
  const minQualityScore = opts.minQualityScore ?? 70;
  const row = await PublishingQueueModel.findById(queueId);
  if (!row) return { ok: false, articleId: null, error: "Queue row no longer exists." };
  const articleId = row.article as Types.ObjectId;
  const article = await ArticleModel.findById(articleId);
  if (!article) {
    await PublishingQueueModel.updateOne(
      { _id: queueId },
      { $set: { status: "failed", lastError: "Article no longer exists." } },
    );
    return { ok: false, articleId: String(articleId), error: "Article no longer exists." };
  }
  if (article.status === "published") {
    await PublishingQueueModel.updateOne(
      { _id: queueId },
      { $set: { status: "published", lastError: null } },
    );
    return { ok: true, articleId: String(articleId), error: null };
  }
  // Same gate as POST /api/admin/articles/[id]/publish — a weak draft
  // can never go live through the queue either. The computed score is
  // stored on the article either way.
  const gated = await withRetryOn429(
    () => gateArticleForPublish(articleId, minQualityScore, { fetchFn: opts.fetchFn }),
    { maxRetries: 2, baseDelayMs: 1000 },
  );
  if (gated) {
    article.qualityScore = gated.report.score;
    await article.save();
    if (!gated.gate.allowed) {
      const error = `Quality gate refused publication: ${gated.gate.reason}`;
      await PublishingQueueModel.updateOne(
        { _id: queueId },
        { $set: { status: "failed", lastError: error.slice(0, 1000) } },
      );
      return { ok: false, articleId: String(articleId), error };
    }
  }
  article.status = "published";
  article.publishedAt = new Date();
  article.scheduledFor = null;
  await article.save();
  await PublishingQueueModel.updateOne(
    { _id: queueId },
    { $set: { status: "published", lastError: null } },
  );
  if (article.topic) {
    await TrendingTopicModel.updateOne(
      { _id: article.topic, status: "approved" },
      { $set: { status: "used" } },
    );
  }
  await logPublishingHistory(String(articleId), "published", "system", "Published by the automation queue consumer.");
  return { ok: true, articleId: String(articleId), error: null };
}

/** Publish every due queue row (bounded batch). Never throws on a per-row failure. */
export async function consumeDueQueue(
  opts: { limit?: number; minQualityScore?: number; fetchFn?: typeof fetch; jobId?: string } = {},
): Promise<QueueConsumeResult> {
  await connectDB();
  const limit = opts.limit ?? QUEUE_BATCH_LIMIT;
  const now = new Date();
  const due = await PublishingQueueModel.find({
    status: { $in: ["queued", "failed"] },
    attempts: { $lt: QUEUE_MAX_ATTEMPTS },
    scheduledFor: { $lte: now },
  })
    .sort({ scheduledFor: 1 })
    .limit(limit)
    .lean();
  const result: QueueConsumeResult = { attempted: due.length, published: [], failed: [] };
  for (const row of due) {
    // Claim the row so a concurrent runner skips it.
    const claimed = await PublishingQueueModel.findOneAndUpdate(
      { _id: row._id, status: { $in: ["queued", "failed"] } },
      { $set: { status: "publishing", jobId: opts.jobId ?? null }, $inc: { attempts: 1 } },
      { returnDocument: "after" },
    );
    if (!claimed) continue;
    try {
      const outcome = await publishQueuedArticle(row._id as Types.ObjectId, {
        minQualityScore: opts.minQualityScore,
        fetchFn: opts.fetchFn,
      });
      if (outcome.ok && outcome.articleId) {
        result.published.push(outcome.articleId);
        logger.info("queue consumer published article", { articleId: outcome.articleId });
      } else {
        result.failed.push({ articleId: outcome.articleId ?? String(row.article), error: outcome.error ?? "Unknown failure." });
        logger.warn("queue consumer failed to publish article", { articleId: outcome.articleId, error: outcome.error });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await PublishingQueueModel.updateOne(
        { _id: row._id },
        { $set: { status: "failed", lastError: message.slice(0, 1000) } },
      );
      result.failed.push({ articleId: String(row.article), error: message });
      logger.error("queue consumer threw for article", { articleId: String(row.article), error: message });
    }
  }
  return result;
}
