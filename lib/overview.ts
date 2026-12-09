/**
 * Dashboard overview stats — shared by GET /api/admin/overview and the
 * /admin server page so both show the same numbers.
 */
import { connectDB } from "./db";
import { getAutomationSettings } from "./admin";
import { ArticleModel } from "@/models/Article";
import { TrendingTopicModel } from "@/models/TrendingTopic";
import { GenerationLogModel } from "@/models/GenerationLog";
import { PublishingQueueModel } from "@/models/PublishingQueue";
import { PublishingHistoryModel } from "@/models/PublishingHistory";
import { ScheduledJobModel } from "@/models/ScheduledJob";

export interface OverviewStats {
  totalPublished: number;
  publishedToday: number;
  scheduled: number;
  drafts: number;
  topicsDiscovered: number;
  researchQueueSize: number;
  publishingQueueSize: number;
  failedGenerations: number;
  automation: { isPaused: boolean; autoPublish: boolean; manualApproval: boolean; dailyTarget: number };
  dailyProgress: { publishedToday: number; target: number };
  /** Latest finished daily job's shortfall (null when no daily job has finished yet). */
  lastDailyShortfall: {
    date: string;
    published: number;
    target: number;
    missing: number;
    reasons: string[];
  } | null;
  recentActivity: {
    id: string;
    action: string;
    actorName: string;
    at: Date;
    note: string;
    article: { id: string; title?: string; slug?: string } | null;
  }[];
}

export async function getOverviewStats(): Promise<OverviewStats> {
  await connectDB();
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const [totalPublished, publishedToday, scheduled, drafts, topicsDiscovered, queueSize, failedGenerations, settings, recentActivity, lastDailyJob] =
    await Promise.all([
      ArticleModel.countDocuments({ status: "published" }),
      ArticleModel.countDocuments({ status: "published", publishedAt: { $gte: startOfToday } }),
      ArticleModel.countDocuments({ status: "scheduled" }),
      ArticleModel.countDocuments({ status: "draft" }),
      TrendingTopicModel.countDocuments({ status: "discovered" }),
      PublishingQueueModel.countDocuments({ status: "queued" }),
      GenerationLogModel.countDocuments({ status: "failed" }),
      getAutomationSettings(),
      PublishingHistoryModel.find({}).sort({ at: -1 }).limit(10).populate("article", "title slug").lean(),
      ScheduledJobModel.findOne({ kind: "daily-publish", status: "done" })
        .sort({ updatedAt: -1 })
        .select("payload")
        .lean(),
    ]);
  const lastResult = (lastDailyJob?.payload?.progress as { result?: {
    date?: string; published?: number; target?: number;
    shortfall?: { missing?: number; reasons?: string[] };
  } } | undefined)?.result;
  const lastDailyShortfall = lastResult
    ? {
        date: lastResult.date ?? "",
        published: lastResult.published ?? 0,
        target: lastResult.target ?? 0,
        missing: lastResult.shortfall?.missing ?? 0,
        reasons: lastResult.shortfall?.reasons ?? [],
      }
    : null;
  return {
    totalPublished,
    publishedToday,
    scheduled,
    drafts,
    topicsDiscovered,
    researchQueueSize: topicsDiscovered,
    publishingQueueSize: queueSize,
    failedGenerations,
    automation: {
      isPaused: settings?.isPaused ?? false,
      autoPublish: settings?.autoPublish ?? false,
      manualApproval: settings?.manualApproval ?? true,
      dailyTarget: settings?.dailyTarget ?? 5,
    },
    dailyProgress: { publishedToday, target: settings?.dailyTarget ?? 5 },
    lastDailyShortfall,
    recentActivity: recentActivity.map((h) => ({
      id: String(h._id),
      action: h.action,
      actorName: h.actorName,
      at: h.at,
      note: h.note,
      article: h.article
        ? {
            id: String((h.article as { _id: unknown })._id),
            title: (h.article as { title?: string }).title,
            slug: (h.article as { slug?: string }).slug,
          }
        : null,
    })),
  };
}
