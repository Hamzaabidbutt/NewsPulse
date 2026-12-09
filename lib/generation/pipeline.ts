/**
 * Generation pipeline orchestration:
 *   research → intent + outline → generate → image → SEO → QA → save
 *
 * Flow (Professional SEO Content Writer skill: research → classify →
 * outline → write → optimise → QA):
 * - Research must fetch >= 2 publisher pages, or the run stops honestly.
 * - No LLM key => ai_not_configured, no article is created. A 429
 *   (free-tier quota hit) is retried with backoff and, if it still
 *   fails, logged as `rate_limited` — the topic stays queued.
 * - The article is saved as a DRAFT by default. It becomes PUBLISHED
 *   only when autoPublish is true AND manualApproval is false AND the
 *   QA score meets minQualityScore (the quality gate is also enforced
 *   at the publish API, so a draft can never slip through later).
 * - Idempotent per topic: a second run reuses/updates the existing
 *   draft, never creates a duplicate article (enforced by the lookup
 *   below and by the partial unique index on Article {topic, draft}).
 */
import { Types } from "mongoose";
import { connectDB } from "../db";
import { getAutomationSettings } from "../admin";
import { logger } from "../logger";
import { researchTopicSources, type FactNote } from "./research";
import { classifyIntent, buildOutline, type NewsIntent } from "./outline";
import { generateArticle, type GenerateInput, type GenerateResult } from "./generate";
import { resolveLlmConfig } from "./provider";
import { buildGenerationSeo } from "./seo";
import { pickFeaturedImage } from "./images";
import { runQa, qualityGateAllows, type QaInput } from "./qa";
import { TrendingTopicModel } from "@/models/TrendingTopic";
import { ResearchSourceModel } from "@/models/ResearchSource";
import { ArticleModel } from "@/models/Article";
import { AuthorModel } from "@/models/Author";
import { CategoryModel } from "@/models/Category";
import { GenerationLogModel } from "@/models/GenerationLog";
import { PublishingQueueModel } from "@/models/PublishingQueue";
import { syncReferences } from "@/lib/articles-admin";

export type GenerationOutcomeStatus =
  | "success"
  | "failed"
  | "ai_not_configured"
  | "rate_limited"
  | "research_insufficient"
  | "already_published";

export interface GenerationOutcome {
  status: GenerationOutcomeStatus;
  generationLogId: string;
  articleId: string | null;
  articleStatus: string | null;
  qualityScore: number | null;
  intent: NewsIntent | null;
  error: string | null;
  note: string;
}

export interface RunGenerationOptions {
  triggeredBy?: string;
  /** Injectable fetch for publisher pages (tests). */
  fetchFn?: typeof fetch;
  /** Injectable Openverse fetch (tests). */
  imageFetchFn?: typeof fetch;
  /** Injectable generator (tests pass a stub; production uses OpenAI). */
  generateFn?: (input: GenerateInput) => Promise<GenerateResult>;
}

/**
 * Build the Openverse queries for a topic's featured image.
 *
 * Phrase queries with verbs ("launches") and version numbers ("4")
 * return nothing relevant on Openverse — verified live 2026-12-03 for
 * a Gemini launch story: "google launches gemini" returned 1
 * irrelevant result and "Google launches Gemini 4 Live" returned 0,
 * while the short subject + product query "google gemini" returned 95
 * results with the product's own images on top. The keyword-pair
 * fallbacks (1st + 3rd, then 1st + 2nd keyword) are what actually
 * find product images; the picker still relevance-checks every
 * result's title and verifies reachability before accepting one.
 */
export function buildImageQueries(keywords: string[], title: string): string[] {
  const keywordList = (keywords ?? []).filter(Boolean);
  const titleWords = title
    .replace(/[^a-zA-Z0-9 ]/g, "")
    .split(" ")
    .filter(Boolean);
  const queries = [
    keywordList.slice(0, 3).join(" "),
    titleWords.slice(0, 5).join(" "),
    ...(keywordList.length >= 3 ? [`${keywordList[0]} ${keywordList[2]}`] : []),
    ...(keywordList.length >= 2 ? [`${keywordList[0]} ${keywordList[1]}`] : []),
  ].filter(Boolean);
  return [...new Set(queries)];
}

const AI_DESK_FALLBACK = {
  name: "NewsPulse AI Desk",
  bio: "NewsPulse AI Desk — articles are drafted with AI assistance and reviewed by a human editor before publishing. No article is presented as written by a human journalist.",
};

async function ensureUniqueSlug(base: string, excludeId?: Types.ObjectId): Promise<string> {
  let slug = base || "news-article";
  let n = 2;
  while (true) {
    const clash = await ArticleModel.findOne({
      slug,
      ...(excludeId ? { _id: { $ne: excludeId } } : {}),
    })
      .lean()
      .select("_id");
    if (!clash) return slug;
    slug = `${base}-${n}`;
    n += 1;
  }
}

export async function runGeneration(
  topicId: string,
  opts: RunGenerationOptions = {},
): Promise<GenerationOutcome> {
  const startedAt = Date.now();
  await connectDB();
  const settings = await getAutomationSettings();
  // Model: the admin-visible AutomationSettings.aiModel wins; the env
  // LLM_MODEL is the fallback, and the provider default (free-tier
  // Gemini model on Gemini's endpoint) is the last resort.
  const model = settings.aiModel || resolveLlmConfig().model;
  const minQualityScore = settings.minQualityScore ?? 70;
  if (!Types.ObjectId.isValid(topicId)) {
    throw new Error("Invalid topic id.");
  }
  const topicObjectId = new Types.ObjectId(topicId);
  const topic = await TrendingTopicModel.findById(topicObjectId).lean();
  if (!topic) throw new Error("Topic not found.");
  const log = await GenerationLogModel.create({
    topic: topicObjectId,
    article: null,
    model,
    status: "started",
    qualityScore: null,
    checks: {},
    durationMs: null,
    error: null,
  });
  const finish = async (
    patch: Partial<{ status: string; qualityScore: number | null; checks: Record<string, unknown>; error: string | null; article: Types.ObjectId | null }>,
    outcome: Omit<GenerationOutcome, "generationLogId">,
  ): Promise<GenerationOutcome> => {
    await GenerationLogModel.updateOne(
      { _id: log._id },
      { $set: { ...patch, durationMs: Date.now() - startedAt } },
    );
    return { ...outcome, generationLogId: String(log._id) };
  };

  if (topic.status === "rejected" || topic.status === "expired") {
    return finish(
      { status: "failed", error: `Topic is ${topic.status}; generation refused.` },
      {
        status: "failed",
        articleId: null,
        articleStatus: null,
        qualityScore: null,
        intent: null,
        error: `Topic is ${topic.status}; generation refused.`,
        note: "Topic must be discovered or approved to generate.",
      },
    );
  }
  if (topic.status === "used") {
    const existing = await ArticleModel.findOne({ topic: topicObjectId, status: "published" }).lean();
    return finish(
      { status: "failed", article: (existing?._id as Types.ObjectId) ?? null, error: "Topic already used (article published)." },
      {
        status: "already_published",
        articleId: existing ? String(existing._id) : null,
        articleStatus: "published",
        qualityScore: existing?.qualityScore ?? null,
        intent: null,
        error: null,
        note: "This topic already has a published article; no duplicate was created.",
      },
    );
  }

  // 1. Research — fetch publisher pages directly.
  const research = await researchTopicSources(topicObjectId, { fetchFn: opts.fetchFn });
  if (research.insufficient || research.notes.length === 0) {
    const reason = `Research insufficient: only ${research.fetched} of ${research.attempted} publisher page(s) fetched successfully (${research.skipped} Google News redirect/unusable link(s) skipped, ${research.failed} failed; ${research.generatableSources} generatable source(s) on this topic). At least 2 fetched sources are required.`;
    logger.info("generation stopped: research insufficient", { topicId, ...research });
    return finish(
      { status: "failed", error: reason, checks: { research } },
      {
        status: "research_insufficient",
        articleId: null,
        articleStatus: null,
        qualityScore: null,
        intent: null,
        error: reason,
        note: "Topic stays queued. Add or fix its sources, or approve a different topic.",
      },
    );
  }

  // 2. Intent + outline from the researched facts.
  const classification = classifyIntent(topic.title, topic.keywords ?? [], research.notes);
  const outline = buildOutline(classification.intent, topic.title, research.notes);
  if (outline.sections.length === 0) {
    return finish(
      { status: "failed", error: "Outline has no sections supported by research facts." },
      {
        status: "failed",
        articleId: null,
        articleStatus: null,
        qualityScore: null,
        intent: classification.intent,
        error: "Outline has no sections supported by research facts.",
        note: "Research fetched, but no section could be supported by the facts.",
      },
    );
  }

  // 3. Category + author (transparent AI desk).
  const category = topic.category
    ? await CategoryModel.findById(topic.category).lean()
    : await CategoryModel.findOne({ isActive: true }).sort({ order: 1 }).lean();
  if (!category) {
    return finish(
      { status: "failed", error: "No category available for this article." },
      {
        status: "failed",
        articleId: null,
        articleStatus: null,
        qualityScore: null,
        intent: classification.intent,
        error: "No category available for this article.",
        note: "Seed categories first (npm run seed:categories).",
      },
    );
  }
  const author = await AuthorModel.findOne({ slug: "newspulse-ai-desk" }).lean();

  // 4. Generate (LLM provider — Gemini free tier by default) — ai_not_configured
  // stops the run, no article. A rate_limited result is recorded as
  // such in the GenerationLog, never silently dropped.
  const generateFn = opts.generateFn ?? ((input: GenerateInput) => generateArticle(input));
  const generated = await generateFn({
    topicTitle: topic.title,
    keywords: topic.keywords ?? [],
    categoryName: category.name,
    outline,
    notes: research.notes,
    model,
  });
  if (!generated.ok) {
    if (generated.code === "ai_not_configured") {
      logger.info("generation stopped: AI not configured", { topicId });
      return finish(
        { status: "failed", error: generated.message, checks: { research, intent: classification } },
        {
          status: "ai_not_configured",
          articleId: null,
          articleStatus: null,
          qualityScore: null,
          intent: classification.intent,
          error: generated.message,
          note: "Topic stays queued. Add LLM_API_KEY (Gemini free tier) or OPENAI_API_KEY to .env.local, then retry.",
        },
      );
    }
    if (generated.code === "rate_limited") {
      logger.info("generation stopped: LLM rate limited", { topicId, model });
      return finish(
        { status: "rate_limited", error: generated.message, checks: { research, intent: classification } },
        {
          status: "rate_limited",
          articleId: null,
          articleStatus: null,
          qualityScore: null,
          intent: classification.intent,
          error: generated.message,
          note: "Free-tier quota hit (429) after retries with backoff. Topic stays queued — retry later; no article was created.",
        },
      );
    }
    return finish(
      { status: "failed", error: generated.message, checks: { research, intent: classification } },
      {
        status: "failed",
        articleId: null,
        articleStatus: null,
        qualityScore: null,
        intent: classification.intent,
        error: generated.message,
        note: "LLM request failed; no article was created.",
      },
    );
  }

  // 5. Featured image (Openverse, CC-licensed, verified reachable).
  const imageQueries = buildImageQueries(topic.keywords ?? [], topic.title);
  const imagePick = await pickFeaturedImage(imageQueries, { fetchFn: opts.imageFetchFn });

  // 6. SEO metadata (uses the image URL for OG/Twitter when present).
  const seo = buildGenerationSeo({
    title: generated.article.title,
    excerpt: generated.article.excerpt,
    content: generated.article.content,
    topicTitle: topic.title,
    keywords: topic.keywords ?? [],
    imageUrl: imagePick.image?.url ?? null,
  });

  // 7. QA over the generated article + research notes + live sources.
  const sources = await ResearchSourceModel.find({ topic: topicObjectId }).lean();
  const published = await ArticleModel.find({ status: "published" }).select("title content").lean();
  const qaInput: QaInput = {
    title: generated.article.title,
    slug: seo.slug,
    excerpt: generated.article.excerpt,
    content: generated.article.content,
    seoTitle: seo.seoTitle,
    seoDescription: seo.metaDescription,
    keywords: [seo.primaryKeyword, ...seo.secondaryKeywords],
    featuredImageUrl: imagePick.image?.url ?? null,
    sources: sources.map((s) => ({ url: s.url, title: s.title, publisher: s.publisher, credibility: s.credibility })),
    references: sources.slice(0, 5).map((s) => ({ url: s.url, title: s.title, publisher: s.publisher })),
    notes: research.notes as FactNote[],
    existingArticles: published.map((p) => ({ title: p.title, content: p.content })),
    checkLinks: true,
    fetchFn: opts.fetchFn,
  };
  const qa = await runQa(qaInput);
  const gate = qualityGateAllows(qa, minQualityScore);

  // 8. Save — reuse the existing draft for this topic, never duplicate.
  const existingDraft = await ArticleModel.findOne({ topic: topicObjectId, status: "draft" });
  const canPublish = settings.autoPublish && !settings.manualApproval && gate.allowed;
  const status: "published" | "draft" = canPublish ? "published" : "draft";
  const slug = await ensureUniqueSlug(
    seo.slug,
    existingDraft ? (existingDraft._id as Types.ObjectId) : undefined,
  );
  const articleFields = {
    title: generated.article.title,
    slug,
    excerpt: generated.article.excerpt,
    content: generated.article.content,
    category: category._id,
    authorName: author?.name ?? AI_DESK_FALLBACK.name,
    authorBio: author?.bio ?? AI_DESK_FALLBACK.bio,
    author: author ? author._id : null,
    seoTitle: seo.seoTitle,
    seoDescription: seo.metaDescription,
    seo: {
      title: seo.seoTitle,
      description: seo.metaDescription,
      slug,
      keywords: [seo.primaryKeyword, ...seo.secondaryKeywords],
      ogImage: imagePick.image?.url ?? null,
      canonical: null,
    },
    featuredImageUrl: imagePick.image?.url ?? null,
    featuredImageAlt: imagePick.image ? `${generated.article.title} — featured image` : "",
    featuredImageCredit: imagePick.image?.attribution ?? "",
    sources: sources.slice(0, 5).map((s) => ({ title: s.title, url: s.url })),
    status,
    qualityScore: qa.score,
    topic: topicObjectId,
    generationLog: log._id,
    ...(status === "published" ? { publishedAt: new Date() } : {}),
  };
  let article;
  if (existingDraft) {
    Object.assign(existingDraft, articleFields);
    article = await existingDraft.save();
  } else {
    article = await ArticleModel.create(articleFields);
  }
  const refIds = await syncReferences(
    article._id as Types.ObjectId,
    sources.slice(0, 5).map((s) => ({ url: s.url, title: s.title, publisher: s.publisher })),
  );
  article.references = refIds;
  await article.save();

  if (status === "published") {
    await PublishingQueueModel.findOneAndUpdate(
      { article: article._id },
      { $set: { scheduledFor: new Date(), status: "published" } },
      { upsert: true },
    );
    await TrendingTopicModel.updateOne({ _id: topicObjectId }, { $set: { status: "used" } });
  }

  const checksSummary = {
    research: { fetched: research.fetched, failed: research.failed, skipped: research.skipped, notes: research.notes.length },
    intent: classification,
    image: imagePick.note,
    qa: { score: qa.score, checks: qa.checks.map((c) => ({ id: c.id, pass: c.pass, score: c.score, detail: c.detail })) },
    gate,
  };
  return finish(
    {
      status: "success",
      qualityScore: qa.score,
      checks: checksSummary,
      article: article._id as Types.ObjectId,
    },
    {
      status: "success",
      articleId: String(article._id),
      articleStatus: status,
      qualityScore: qa.score,
      intent: classification.intent,
      error: null,
      note: canPublish
        ? `Published automatically (autoPublish on, manual approval off, QA ${qa.score} >= ${minQualityScore}).`
        : gate.allowed
          ? `Saved as draft (QA ${qa.score} >= ${minQualityScore}); publish it from the admin after human review.`
          : `Saved as draft — quality gate failed (${gate.reason}); it cannot be published until the score meets ${minQualityScore}.`,
    },
  );
}
