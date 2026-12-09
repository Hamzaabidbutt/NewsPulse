/**
 * Daily job logic — the work behind ScheduledJob kind "daily-publish".
 *
 * Steps (persisted in job.payload.progress, resumable across runs):
 *   discover -> select -> generate -> publish -> index -> report
 *
 * - discover: run Google News RSS discovery for the preferred
 *   categories/geography (skipped entirely when automation is paused).
 * - select: up to dailyTarget topics — admin-approved first (highest
 *   score), then highest-scored discovered topics in preferred
 *   categories; deduped; already-used/expired/rejected topics and
 *   topics that already have an article are excluded.
 * - generate: ONE topic per chunk (bounded work) via runGeneration.
 *   ai_not_configured / rate_limited / research_insufficient are honest
 *   outcomes, never fake articles: the topic stays queued and the miss
 *   is recorded for the shortfall report.
 * - publish: consume due PublishingQueue rows through the gated
 *   publish path (quality gate enforced).
 * - index: submit every article published by this job (generated +
 *   queue) to Google Search Console via the URL Inspection API
 *   (inspect + requestIndexing). When GSC is not connected each URL is
 *   recorded "skipped: GSC not connected" — never a fake submission.
 * - report: compute the shortfall and finish the job.
 *
 * SHORTFALL RULE: if fewer than dailyTarget articles publish, the
 * remaining slots stay EMPTY — nothing is backfilled with a weaker
 * topic or a placeholder article. The job result records
 * `published X/<target>` plus one reason per missing slot.
 *
 * PUBLISH RULE: an article goes live only when autoPublish is true
 * AND manualApproval is false AND the QA gate passes (enforced inside
 * runGeneration and again by the publish path). With the safe
 * defaults (autoPublish false, manualApproval true) every generated
 * article lands as a draft and the shortfall reason says so plainly.
 */
import { Types } from "mongoose";
import { connectDB } from "../db";
import { getAutomationSettings } from "../admin";
import { logger } from "../logger";
import { discoverTrends, type DiscoverySummary } from "../trends/discover";
import {
  runGeneration,
  type GenerationOutcomeStatus,
  type RunGenerationOptions,
} from "../generation/pipeline";
import { consumeDueQueue } from "./queue";
import { DEFAULT_AI_MODEL } from "../generation/provider";
import {
  runIndexingForArticles,
  type IndexingRunSummary,
  type RunIndexingOptions,
} from "../google/indexing";
import { ScheduledJobModel, type IScheduledJob } from "@/models/ScheduledJob";
import { TrendingTopicModel } from "@/models/TrendingTopic";
import { ArticleModel } from "@/models/Article";

export const DAILY_JOB_KIND = "daily-publish";

export type DailyStep = "discover" | "select" | "generate" | "publish" | "index" | "report";

export interface DailySettings {
  dailyTarget: number;
  minQualityScore: number;
  minTopicScore: number;
  preferredCategoryIds: string[];
  geography: string;
  language: string;
  aiModel: string;
  autoPublish: boolean;
  manualApproval: boolean;
  isPaused: boolean;
}

export interface GenerationAttemptOutcome {
  topicId: string;
  topicTitle: string;
  status: GenerationOutcomeStatus;
  articleId: string | null;
  articleStatus: string | null;
  qualityScore: number | null;
  note: string;
}

export interface DailyShortfall {
  /** Slots of the daily target that did not publish. */
  missing: number;
  /** One human-readable reason per missing slot (or per cause). */
  reasons: string[];
}

export interface DailyResult {
  date: string;
  target: number;
  published: number;
  drafts: number;
  generated: number;
  queuePublished: number;
  paused: boolean;
  shortfall: DailyShortfall;
  indexing: IndexingRunSummary | null;
  finishedAt: string;
}

export interface DailyProgress {
  step: DailyStep;
  heartbeatAt: string | null;
  paused: boolean;
  discovered: Pick<DiscoverySummary, "created" | "sourcesCreated" | "sourcesResolved" | "sourcesUnresolvable"> & { errors: string[] } | null;
  selectedTopicIds: string[];
  remainingTopicIds: string[];
  outcomes: GenerationAttemptOutcome[];
  queuePublished: string[];
  queueFailed: { articleId: string; error: string }[];
  indexing: IndexingRunSummary | null;
  result: DailyResult | null;
}

export function emptyDailyProgress(): DailyProgress {
  return {
    step: "discover",
    heartbeatAt: null,
    paused: false,
    discovered: null,
    selectedTopicIds: [],
    remainingTopicIds: [],
    outcomes: [],
    queuePublished: [],
    queueFailed: [],
    indexing: null,
    result: null,
  };
}

/** Idempotency key for a day: `daily-<UTC YYYY-MM-DD>`. One daily job per day, ever. */
export function dailyIdempotencyKey(date: Date): string {
  return `daily-${date.toISOString().slice(0, 10)}`;
}

export function getDailyProgress(job: IScheduledJob): DailyProgress {
  const raw = (job.payload?.progress ?? {}) as Partial<DailyProgress>;
  return { ...emptyDailyProgress(), ...raw };
}

async function saveDailyProgress(job: IScheduledJob, progress: DailyProgress): Promise<void> {
  await ScheduledJobModel.updateOne(
    { _id: job._id },
    { $set: { "payload.progress": progress } },
  );
}

/** Create today's daily job, or reuse the existing one (same idempotencyKey never runs twice). */
export async function getOrCreateDailyJob(date = new Date()): Promise<IScheduledJob> {
  await connectDB();
  const key = dailyIdempotencyKey(date);
  const job = await ScheduledJobModel.findOneAndUpdate(
    { idempotencyKey: key },
    {
      $setOnInsert: {
        kind: DAILY_JOB_KIND,
        payload: { date: key.slice("daily-".length), progress: emptyDailyProgress() },
        status: "pending",
        runAt: date,
        maxAttempts: 3,
      },
    },
    { upsert: true, returnDocument: "after" },
  );
  return job;
}

/** Map the singleton AutomationSettings doc to the plain settings the daily job reads. */
export function settingsToDaily(settings: {
  dailyTarget?: number;
  minQualityScore?: number;
  minTopicScore?: number;
  preferredCategories?: { toString(): string }[] | string[];
  geography?: string;
  language?: string;
  aiModel?: string;
  autoPublish?: boolean;
  manualApproval?: boolean;
  isPaused?: boolean;
}): DailySettings {
  return {
    dailyTarget: settings.dailyTarget ?? 5,
    minQualityScore: settings.minQualityScore ?? 70,
    minTopicScore: settings.minTopicScore ?? 40,
    preferredCategoryIds: (settings.preferredCategories ?? []).map(String),
    geography: settings.geography ?? "Global",
    language: settings.language ?? "en",
    aiModel: settings.aiModel ?? DEFAULT_AI_MODEL,
    autoPublish: settings.autoPublish ?? false,
    manualApproval: settings.manualApproval ?? true,
    isPaused: settings.isPaused ?? false,
  };
}

export async function loadDailySettings(): Promise<DailySettings> {
  const settings = await getAutomationSettings();
  return settingsToDaily(settings ?? {});
}

export interface TopicSelection {
  selected: { id: string; title: string; score: number; status: string }[];
  /** Reason when fewer topics were selected than the target (null when the target was met). */
  shortfallReason: string | null;
}

/**
 * Select up to `target` topics for today's generation: approved first
 * (highest score), then discovered (highest score), both restricted to
 * preferred categories when set. Excludes topics that are used /
 * expired / rejected and topics that already have an article (any
 * status — the pipeline is idempotent per topic, so re-selecting one
 * would only regenerate its draft).
 */
export async function selectDailyTopics(
  settings: DailySettings,
  target: number,
): Promise<TopicSelection> {
  const categoryFilter =
    settings.preferredCategoryIds.length > 0
      ? { category: { $in: settings.preferredCategoryIds.map((id) => new Types.ObjectId(id)) } }
      : {};
  const [approved, discovered] = await Promise.all([
    TrendingTopicModel.find({ status: "approved", ...categoryFilter })
      .sort({ score: -1 })
      .limit(target)
      .select("_id title score status")
      .lean(),
    TrendingTopicModel.find({ status: "discovered", ...categoryFilter })
      .sort({ score: -1 })
      .limit(target)
      .select("_id title score status")
      .lean(),
  ]);
  const withArticle = new Set(
    (await ArticleModel.distinct("topic", { topic: { $ne: null } })).map(String),
  );
  const selected: TopicSelection["selected"] = [];
  const seen = new Set<string>();
  for (const topic of [...approved, ...discovered]) {
    if (selected.length >= target) break;
    const id = String(topic._id);
    if (seen.has(id) || withArticle.has(id)) continue;
    seen.add(id);
    selected.push({ id, title: topic.title, score: topic.score, status: topic.status });
  }
  const shortfallReason =
    selected.length < target
      ? `Only ${selected.length} eligible topic(s) available for a target of ${target} (approved/discovered topics in the preferred categories, excluding topics that already have an article).`
      : null;
  return { selected, shortfallReason };
}

export interface AdvanceDailyJobOptions {
  /** Override settings (tests pass explicit settings; production loads the singleton). */
  settings?: DailySettings;
  /** Injectable discovery (tests pass a stub; production runs Google News RSS). */
  discoverFn?: (settings: DailySettings) => Promise<DiscoverySummary>;
  /** Injectable generator (tests pass a stub; production uses OpenAI via runGeneration). */
  generateFn?: RunGenerationOptions["generateFn"];
  /** Injectable fetch for publisher pages / Openverse (tests). */
  fetchFn?: typeof fetch;
  imageFetchFn?: typeof fetch;
  /** Injectable indexing step (tests pass a stub; production calls Google). */
  indexFn?: (articleIds: string[], opts: RunIndexingOptions) => Promise<IndexingRunSummary>;
}

export interface AdvanceResult {
  job: IScheduledJob;
  chunk: string;
  /** True when the job reached the report step and is finished. */
  done: boolean;
  progress: DailyProgress;
}

/**
 * Run ONE bounded chunk of the daily job (one discovery pass, one
 * selection, ONE topic's generation, one queue batch, or the final
 * report), persist the new step, and return. The next invocation
 * resumes from the stored step. Throws on a step failure — the runner
 * converts that into attempts/backoff, the step is NOT advanced.
 */
export async function advanceDailyJob(
  job: IScheduledJob,
  opts: AdvanceDailyJobOptions = {},
): Promise<AdvanceResult> {
  await connectDB();
  const settings = opts.settings ?? (await loadDailySettings());
  const progress = getDailyProgress(job);
  const target = settings.dailyTarget;

  if (progress.step === "discover") {
    if (settings.isPaused) {
      progress.paused = true;
      progress.step = "report";
      await saveDailyProgress(job, progress);
      logger.info("daily job paused: automation is paused, no discovery/generation will run", {
        jobId: String(job._id),
      });
      return { job, chunk: "paused: automation is paused", done: false, progress };
    }
    const discoverFn =
      opts.discoverFn ??
      ((s: DailySettings) =>
        discoverTrends({
          settings: {
            minTopicScore: s.minTopicScore,
            preferredCategoryIds: s.preferredCategoryIds,
            geography: s.geography,
            language: s.language,
            isPaused: s.isPaused,
            dailyTarget: s.dailyTarget,
          },
          fetchFn: opts.fetchFn,
        }));
    const summary = await discoverFn(settings);
    progress.discovered = {
      created: summary.created,
      sourcesCreated: summary.sourcesCreated,
      sourcesResolved: summary.sourcesResolved,
      sourcesUnresolvable: summary.sourcesUnresolvable,
      errors: summary.errors,
    };
    progress.step = "select";
    await saveDailyProgress(job, progress);
    return { job, chunk: `discovered ${summary.created} new topic(s)`, done: false, progress };
  }

  if (progress.step === "select") {
    const { selected, shortfallReason } = await selectDailyTopics(settings, target);
    progress.selectedTopicIds = selected.map((t) => t.id);
    progress.remainingTopicIds = selected.map((t) => t.id);
    progress.step = "generate";
    await saveDailyProgress(job, progress);
    if (shortfallReason) logger.info("daily job selection shortfall", { jobId: String(job._id), reason: shortfallReason });
    return { job, chunk: `selected ${selected.length}/${target} topic(s)`, done: false, progress };
  }

  if (progress.step === "generate") {
    const topicId = progress.remainingTopicIds[0];
    if (!topicId) {
      progress.step = "publish";
      await saveDailyProgress(job, progress);
      return { job, chunk: "generation complete (no topics left)", done: false, progress };
    }
    const topic = await TrendingTopicModel.findById(topicId).lean();
    const outcome = await runGeneration(topicId, {
      triggeredBy: `daily-job:${String(job._id)}`,
      fetchFn: opts.fetchFn,
      imageFetchFn: opts.imageFetchFn,
      generateFn: opts.generateFn,
    });
    progress.outcomes.push({
      topicId,
      topicTitle: topic?.title ?? topicId,
      status: outcome.status,
      articleId: outcome.articleId,
      articleStatus: outcome.articleStatus,
      qualityScore: outcome.qualityScore,
      note: outcome.note,
    });
    progress.remainingTopicIds = progress.remainingTopicIds.slice(1);
    if (progress.remainingTopicIds.length === 0) progress.step = "publish";
    await saveDailyProgress(job, progress);
    logger.info("daily job generated topic", { jobId: String(job._id), topicId, status: outcome.status, articleStatus: outcome.articleStatus });
    return { job, chunk: `generated ${topic?.title ?? topicId}: ${outcome.status} (${outcome.articleStatus ?? "no article"})`, done: false, progress };
  }

  if (progress.step === "publish") {
    const queue = await consumeDueQueue({
      minQualityScore: settings.minQualityScore,
      fetchFn: opts.fetchFn,
      jobId: String(job._id),
    });
    progress.queuePublished = queue.published;
    progress.queueFailed = queue.failed;
    progress.step = "index";
    await saveDailyProgress(job, progress);
    return { job, chunk: `queue: ${queue.published.length} published, ${queue.failed.length} failed`, done: false, progress };
  }

  if (progress.step === "index") {
    // Every article this job published (generated this run + queue) gets
    // submitted for indexing. A URL whose article vanished is skipped by
    // the indexer; GSC-not-connected is recorded as "skipped", never faked.
    const publishedIds = Array.from(
      new Set([
        ...progress.outcomes.filter((o) => o.articleStatus === "published" && o.articleId).map((o) => o.articleId as string),
        ...progress.queuePublished,
      ]),
    );
    const indexFn = opts.indexFn ?? ((ids: string[], o: RunIndexingOptions) => runIndexingForArticles(ids, o));
    const indexing = await indexFn(publishedIds, { fetchFn: opts.fetchFn });
    progress.indexing = indexing;
    progress.step = "report";
    await saveDailyProgress(job, progress);
    logger.info("daily job indexing step", { jobId: String(job._id), ...indexing, details: undefined });
    return {
      job,
      chunk: `indexing: ${indexing.submitted} submitted, ${indexing.indexed} already indexed, ${indexing.skipped} skipped, ${indexing.failed} failed, ${indexing.pending} pending`,
      done: false,
      progress,
    };
  }

  // report — compute the shortfall honestly and finish.
  const published = progress.outcomes.filter((o) => o.articleStatus === "published").length;
  const drafts = progress.outcomes.filter((o) => o.articleStatus === "draft").length;
  const missing = Math.max(0, target - published);
  const reasons: string[] = [];
  if (progress.paused) {
    reasons.push("Automation is paused — no articles were generated or published.");
  }
  if (progress.selectedTopicIds.length < target) {
    reasons.push(
      `Only ${progress.selectedTopicIds.length} eligible topic(s) for a target of ${target} — ${target - progress.selectedTopicIds.length} slot(s) left empty.`,
    );
  }
  for (const o of progress.outcomes) {
    if (o.articleStatus === "published") continue;
    if (o.status === "ai_not_configured") {
      reasons.push(`"${o.topicTitle}": AI not configured (LLM_API_KEY / OPENAI_API_KEY missing) — no article generated.`);
    } else if (o.status === "rate_limited") {
      reasons.push(`"${o.topicTitle}": LLM rate limit hit (429, free-tier quota) after retries — no article generated; the topic stays queued for a later run.`);
    } else if (o.status === "research_insufficient") {
      reasons.push(`"${o.topicTitle}": research insufficient (fewer than 2 fetchable publisher sources) — no article generated.`);
    } else if (o.articleStatus === "draft" && settings.manualApproval) {
      reasons.push(`"${o.topicTitle}": generated as a draft — manual approval is required before it can publish.`);
    } else if (o.articleStatus === "draft") {
      reasons.push(`"${o.topicTitle}": generated as a draft — quality gate did not allow auto-publish (score ${o.qualityScore ?? "unknown"}).`);
    } else {
      reasons.push(`"${o.topicTitle}": generation ${o.status} — ${o.note}`);
    }
  }
  progress.result = {
    date: String(job.payload?.date ?? dailyIdempotencyKey(new Date()).slice("daily-".length)),
    target,
    published,
    drafts,
    generated: progress.outcomes.length,
    queuePublished: progress.queuePublished.length,
    paused: progress.paused,
    shortfall: { missing, reasons },
    indexing: progress.indexing,
    finishedAt: new Date().toISOString(),
  };
  await saveDailyProgress(job, progress);
  logger.info("daily job finished", { jobId: String(job._id), published, target, missing });
  return { job, chunk: `report: published ${published}/${target}, shortfall ${missing}`, done: true, progress };
}
