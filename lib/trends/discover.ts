/**
 * Discovery — turn provider candidates into scored, deduped
 * TrendingTopic rows with ResearchSource rows.
 *
 * Flow (one run):
 *  1. Load AutomationSettings (paused? -> refuse; preferred categories,
 *     geography, minTopicScore).
 *  2. For each category: Google News RSS search with a category-mapped
 *     query, plus the top-stories feed once (items auto-categorised by
 *     keyword, fallback "world-news").
 *  3. Group items in a category by story: exact normalised-title match,
 *     then a token-Jaccard merge (>= 0.8) for reworded headlines.
 *  4. Skip stories already in the DB (exact dedupeKey, or Jaccard >= 0.8
 *     vs a live discovered/approved topic in ANY category — a story can
 *     surface in two category feeds, so the check is global).
 *  5. Score each group (see lib/trends/score.ts). Below minTopicScore
 *     (default 40) -> dropped with a log line, never stored.
 *  6. Store the topic + its ResearchSource rows; enrich the top 3
 *     sources by fetching the article pages (failures tolerated).
 *
 * Idempotent: re-running discovery creates zero duplicates — the
 * dedupeKey unique index is the backstop and the checks above are the
 * first line. Discovery never touches topics a human already approved,
 * rejected, used, or expired; near-duplicate checks only compare
 * against `discovered`/`approved` topics.
 *
 * Assumes an open MongoDB connection (the caller connects first).
 */
import { Types } from "mongoose";
import { logger } from "../logger";
import { slugify } from "../seo";
import { CATEGORIES } from "../categories";
import { CategoryModel } from "@/models/Category";
import { TrendingTopicModel } from "@/models/TrendingTopic";
import {
  GoogleNewsRssProvider,
  LOCALE_PK,
  LOCALE_US,
  type NewsLocale,
  type RawTopic,
  type TrendProvider,
} from "./providers";
import { feedsForCategory, fetchPublisherFeed } from "./publisher-feeds";
import { DEFAULT_MIN_SCORE, meetsThreshold, scoreTopic } from "./score";
import { credibilityForPublisher, normalizePublisher, researchTopic } from "./research";

/** Two normalised titles this similar (>= 0.8 token-Jaccard) are the same story. */
export const SIMILARITY_THRESHOLD = 0.8;
/** Max new topics stored per category per run — keeps the review queue human-sized. */
export const MAX_NEW_PER_CATEGORY = 5;
/** Max raw items taken from one category feed per run. */
export const ITEMS_PER_CATEGORY = 10;
/** Max top-stories items folded into the run. */
export const TOP_STORIES_LIMIT = 15;

/** Category slug -> Google News RSS search query. */
export const CATEGORY_QUERIES: Record<string, string> = {
  technology: "technology news",
  "artificial-intelligence": "artificial intelligence",
  business: "business news",
  finance: "finance markets",
  cryptocurrency: "cryptocurrency",
  "world-news": "world news",
  politics: "politics",
  science: "science",
  health: "health",
  entertainment: "entertainment",
  sports: "sports",
  lifestyle: "lifestyle",
};

/** Keywords used to auto-categorise top-stories items (first match wins). */
export const CATEGORY_KEYWORDS: Record<string, string[]> = {
  technology: ["tech", "software", "smartphone", "gadget", "app", "internet", "computer", "chip"],
  "artificial-intelligence": ["ai", "artificial intelligence", "chatgpt", "openai", "llm", "machine learning", "gemini", "copilot"],
  business: ["business", "company", "startup", "market", "ceo", "earnings", "merger"],
  finance: ["finance", "bank", "interest rate", "inflation", "stock", "investor", "loan", "rupee", "dollar"],
  cryptocurrency: ["crypto", "bitcoin", "ethereum", "blockchain", "token", "coinbase"],
  politics: ["election", "minister", "parliament", "government", "president", "prime minister", "policy", "senate"],
  science: ["science", "research", "nasa", "space", "discovery", "study", "scientists"],
  health: ["health", "disease", "vaccine", "hospital", "doctor", "cancer", "virus"],
  entertainment: ["film", "movie", "music", "actor", "actress", "celebrity", "netflix", "concert", "bollywood"],
  sports: ["cricket", "football", "match", "tournament", "championship", "player", "psl", "world cup", "olympic"],
  lifestyle: ["lifestyle", "travel", "food", "fashion", "culture", "recipe"],
  "world-news": [],
};

/** Best category for a top-stories item by keyword match; fallback "world-news". */
export function categorizeByKeywords(title: string, snippet = ""): string {
  const text = `${title} ${snippet}`.toLowerCase();
  // Short keywords (<= 3 chars, e.g. "ai") match on word boundaries only —
  // a substring match would fire inside words like "against".
  const matches = (kw: string): boolean =>
    kw.length <= 3 ? new RegExp(`\\b${kw}\\b`).test(text) : text.includes(kw);
  for (const category of CATEGORIES) {
    const keywords = CATEGORY_KEYWORDS[category.slug] ?? [];
    if (keywords.some(matches)) return category.slug;
  }
  return "world-news";
}

/**
 * Normalise a headline for dedupe: strip a trailing " - Publisher" /
 * " | Publisher" suffix, lowercase, drop punctuation, collapse spaces.
 * The suffix strip is best-effort (a short trailing segment after the
 * last " - " or " | " with no sentence punctuation) — Google News RSS
 * titles commonly carry it, and without stripping the same story from
 * two publishers would never match.
 */
export function normalizeTitle(title: string): string {
  let text = title.trim();
  const suffix = text.match(/^(.*?)\s+[-–—|]\s+([^-\s–—|][^.,;:!?]{0,40})$/);
  if (suffix) text = suffix[1].trim();
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Short deterministic hash (djb2, hex) so the key stays stable and short. */
export function shortHash(input: string): string {
  let hash = 5381;
  for (let i = 0; i < input.length; i++) {
    hash = ((hash << 5) + hash + input.charCodeAt(i)) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

/** Stable dedupe key: slugified normalised title + category slug + title hash. */
export function buildDedupeKey(normalizedTitle: string, categorySlug: string): string {
  return `${slugify(normalizedTitle) || "untitled"}::${categorySlug}::${shortHash(normalizedTitle)}`;
}

const STOPWORDS = new Set([
  "the", "a", "an", "of", "to", "in", "on", "for", "and", "or", "with", "by", "at",
  "from", "as", "is", "are", "was", "were", "after", "amid", "over", "into", "its",
  "it", "this", "that", "has", "have", "had", "will", "would", "can", "could", "new",
]);

export function tokenize(normalizedTitle: string): Set<string> {
  const tokens = new Set<string>();
  for (const word of normalizedTitle.split(" ")) {
    if (word.length >= 3 && !STOPWORDS.has(word)) tokens.add(word);
  }
  return tokens;
}

/** Token-Jaccard similarity of two normalised titles (0 when either side has no tokens). */
export function titleSimilarity(aNormalized: string, bNormalized: string): number {
  const a = tokenize(aNormalized);
  const b = tokenize(bNormalized);
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const token of a) if (b.has(token)) intersection += 1;
  return intersection / (a.size + b.size - intersection);
}

export function isNearDuplicate(aNormalized: string, bNormalized: string): boolean {
  return titleSimilarity(aNormalized, bNormalized) >= SIMILARITY_THRESHOLD;
}

/** Geography string -> Google News RSS locale. Pakistan keeps en-PK; everything else is Global (en-US). */
export function geographyToLocale(geography: string): NewsLocale {
  if (/pakistan|\bpk\b/i.test(geography)) return LOCALE_PK;
  return LOCALE_US;
}

export interface DiscoverySettings {
  minTopicScore?: number;
  /** Preferred category ObjectIds from AutomationSettings (empty = all). */
  preferredCategoryIds?: string[];
  geography?: string;
  language?: string;
  isPaused?: boolean;
  dailyTarget?: number;
}

export interface DiscoverRunOptions {
  settings?: DiscoverySettings;
  /** Category slugs to run (CLI/tests). Overrides settings.preferredCategoryIds. */
  categorySlugs?: string[];
  /** Injectable provider (tests use a stub; production uses Google News RSS). */
  provider?: TrendProvider;
  /** Injectable fetch for the default provider. */
  fetchFn?: typeof fetch;
  /** Fetch article pages for longer snippets (default true). */
  enrich?: boolean;
  /** Resolve Google News redirect links to direct publisher URLs before storing (default true). */
  resolveRedirects?: boolean;
  /** Items taken per category feed. Default 10. */
  itemsPerCategory?: number;
  /**
   * Also fetch the curated direct publisher RSS feeds for each category
   * (lib/trends/publisher-feeds.ts). Default true — their links are
   * already direct publisher URLs, which is what makes new topics
   * generatable. Tests with stub providers pass false so no live
   * network is touched.
   */
  usePublisherFeeds?: boolean;
}

export interface DiscoverySummary {
  paused: boolean;
  locale: string;
  categoriesRun: string[];
  candidates: number;
  grouped: number;
  created: number;
  skippedDuplicate: number;
  skippedSimilar: number;
  skippedBelowThreshold: number;
  sourcesCreated: number;
  enriched: number;
  enrichmentFailed: number;
  enrichmentSkipped: number;
  /** Google News links resolved to direct publisher URLs this run. */
  sourcesResolved: number;
  /** Google News links that could not be resolved (stored unusable). */
  sourcesUnresolvable: number;
  /** Raw items fetched from direct publisher RSS feeds this run. */
  publisherFeedItems: number;
  errors: string[];
  perCategory: Record<string, { candidates: number; created: number }>;
}

interface StoryGroup {
  normalizedTitle: string;
  displayTitle: string;
  items: RawTopic[];
}

function groupByStory(items: RawTopic[]): StoryGroup[] {
  const groups: StoryGroup[] = [];
  for (const item of items) {
    const normalized = normalizeTitle(item.title);
    if (!normalized) continue;
    // Exact normalised-title match first…
    let group = groups.find((g) => g.normalizedTitle === normalized);
    // …then a Jaccard merge for reworded headlines of the same story.
    if (!group) {
      group = groups.find((g) => isNearDuplicate(g.normalizedTitle, normalized));
    }
    if (group) {
      group.items.push(item);
    } else {
      groups.push({ normalizedTitle: normalized, displayTitle: item.title.trim(), items: [item] });
    }
  }
  return groups;
}

export async function discoverTrends(opts: DiscoverRunOptions = {}): Promise<DiscoverySummary> {
  const settings = opts.settings ?? {};
  const summary: DiscoverySummary = {
    paused: false,
    locale: "",
    categoriesRun: [],
    candidates: 0,
    grouped: 0,
    created: 0,
    skippedDuplicate: 0,
    skippedSimilar: 0,
    skippedBelowThreshold: 0,
    sourcesCreated: 0,
    enriched: 0,
    enrichmentFailed: 0,
    enrichmentSkipped: 0,
    sourcesResolved: 0,
    sourcesUnresolvable: 0,
    publisherFeedItems: 0,
    errors: [],
    perCategory: {},
  };

  if (settings.isPaused) {
    summary.paused = true;
    logger.warn("discovery skipped: automation is paused");
    return summary;
  }

  const minScore = settings.minTopicScore ?? DEFAULT_MIN_SCORE;
  const locale = geographyToLocale(settings.geography ?? "Global");
  summary.locale = `${locale.hl}/${locale.gl}`;
  const provider = opts.provider ?? new GoogleNewsRssProvider({ locale, fetchFn: opts.fetchFn });
  const itemsPerCategory = opts.itemsPerCategory ?? ITEMS_PER_CATEGORY;

  // Resolve which categories to run.
  const allCategories = await CategoryModel.find({ isActive: true }).sort({ order: 1 }).lean();
  const bySlug = new Map(allCategories.map((c) => [c.slug, c]));
  let slugs: string[];
  if (opts.categorySlugs && opts.categorySlugs.length > 0) {
    slugs = opts.categorySlugs;
  } else if (settings.preferredCategoryIds && settings.preferredCategoryIds.length > 0) {
    const wanted = new Set(settings.preferredCategoryIds.map(String));
    slugs = allCategories.filter((c) => wanted.has(String(c._id))).map((c) => c.slug);
  } else {
    slugs = CATEGORIES.map((c) => c.slug);
  }
  slugs = slugs.filter((slug) => {
    if (!bySlug.has(slug)) {
      logger.warn("discovery skipped unknown/unseeded category", { slug });
      summary.errors.push(`Category not seeded in DB, skipped: ${slug}`);
      return false;
    }
    return true;
  });
  summary.categoriesRun = slugs;

  // Live titles already in the review pipeline — GLOBAL across categories.
  // (A story can surface in two category feeds, e.g. science + health;
  // the near-duplicate check must compare against every live topic, not
  // just the same category, or the same story is stored twice.)
  const liveTitlesGlobal: string[] = (
    await TrendingTopicModel.find({ status: { $in: ["discovered", "approved"] } })
      .select("title")
      .lean()
  ).map((t) => normalizeTitle(t.title));

  // Collect candidates per category: category search + top stories once.
  const candidatesByCategory = new Map<string, RawTopic[]>(slugs.map((s) => [s, []]));
  const addCandidates = (slug: string, items: RawTopic[]) => {
    const list = candidatesByCategory.get(slug);
    if (list) list.push(...items);
  };

  try {
    const topStories = await provider.discover({ limit: TOP_STORIES_LIMIT });
    for (const item of topStories) {
      const slug = categorizeByKeywords(item.title, item.snippet);
      if (candidatesByCategory.has(slug)) addCandidates(slug, [item]);
    }
    logger.info("discovery top-stories fetched", { count: topStories.length });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    summary.errors.push(`top-stories: ${message}`);
    logger.warn("discovery top-stories failed, continuing with category feeds", { error: message });
  }

  for (const slug of slugs) {
    const query = CATEGORY_QUERIES[slug] ?? slug;
    try {
      const items = await provider.discover({ query, categorySlug: slug, limit: itemsPerCategory });
      addCandidates(slug, items);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      summary.errors.push(`${slug}: ${message}`);
      logger.warn("discovery category feed failed", { category: slug, error: message });
    }
    // Direct publisher feeds: their links are already publisher URLs,
    // so topics built from them are generatable without any redirect
    // resolution. One failing feed never fails the run.
    if (opts.usePublisherFeeds !== false) {
      for (const feed of feedsForCategory(slug)) {
        try {
          const items = await fetchPublisherFeed(feed, opts.fetchFn ?? fetch);
          summary.publisherFeedItems += items.length;
          addCandidates(slug, items);
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          summary.errors.push(`publisher-feeds:${slug}:${feed.publisher}: ${message}`);
          logger.warn("discovery publisher feed failed, continuing", {
            category: slug,
            feed: feed.url,
            error: message,
          });
        }
      }
    }
  }

  // Score, dedupe, store — per category, best first.
  const now = new Date();
  const sixHoursAgo = now.getTime() - 6 * 3_600_000;
  for (const slug of slugs) {
    const category = bySlug.get(slug);
    if (!category) continue;
    const rawItems = candidatesByCategory.get(slug) ?? [];
    const groups = groupByStory(rawItems);
    summary.candidates += rawItems.length;
    summary.grouped += groups.length;
    const liveTitles = liveTitlesGlobal;
    let createdInCategory = 0;

    // Score every group first so the best ones win the per-category cap.
    const scored = groups
      .map((group) => {
        const publishers = new Set(group.items.map((i) => normalizePublisher(i.publisher)));
        const highCred = new Set(
          group.items
            .filter((i) => credibilityForPublisher(i.publisher, i.url) === "high")
            .map((i) => normalizePublisher(i.publisher)),
        );
        const publishedAts = group.items.map((i) => i.publishedAt).filter((d): d is Date => d !== null);
        const firstSeenAt = publishedAts.length > 0 ? new Date(Math.min(...publishedAts.map((d) => d.getTime()))) : null;
        const recentCount = publishedAts.filter((d) => d.getTime() >= sixHoursAgo).length;
        const { score, breakdown } = scoreTopic({
          distinctPublishers: publishers.size,
          recentCount,
          totalCount: group.items.length,
          firstSeenAt,
          now,
          title: group.displayTitle,
          snippet: group.items[0]?.snippet ?? "",
          highCredibilityCount: highCred.size,
        });
        return { group, score, breakdown };
      })
      .sort((a, b) => b.score - a.score);

    for (const { group, score, breakdown } of scored) {
      if (createdInCategory >= MAX_NEW_PER_CATEGORY) break;
      const dedupeKey = buildDedupeKey(group.normalizedTitle, slug);
      const existing = await TrendingTopicModel.findOne({ dedupeKey }).lean();
      if (existing) {
        summary.skippedDuplicate += 1;
        logger.debug("discovery skipped duplicate dedupeKey", { dedupeKey });
        continue;
      }
      if (liveTitles.some((live) => isNearDuplicate(live, group.normalizedTitle))) {
        summary.skippedSimilar += 1;
        logger.debug("discovery skipped near-duplicate title", { title: group.displayTitle, category: slug });
        continue;
      }
      if (!meetsThreshold(score, minScore)) {
        summary.skippedBelowThreshold += 1;
        logger.info("discovery dropped below-threshold topic", { title: group.displayTitle, score, minScore });
        continue;
      }
      const bestItem = [...group.items].sort(
        (a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0),
      )[0];
      const keywords = [...new Set(tokenize(group.normalizedTitle))].slice(0, 10);
      try {
        const topic = await TrendingTopicModel.create({
          title: group.displayTitle.slice(0, 200),
          keywords,
          source: bestItem?.publisher ?? provider.name,
          sourceUrl: bestItem?.url ?? "",
          score,
          status: "discovered",
          category: category._id as Types.ObjectId,
          scoreBreakdown: breakdown,
          dedupeKey,
          notes: `Discovered by ${provider.name} (${group.items.length} coverage items, ${new Set(group.items.map((i) => normalizePublisher(i.publisher))).size} publishers).`,
        });
        const research = await researchTopic(topic._id as Types.ObjectId, group.items, {
          fetchFn: opts.fetchFn,
          enrich: opts.enrich,
          resolveRedirects: opts.resolveRedirects,
        });
        summary.sourcesCreated += research.created;
        summary.sourcesResolved += research.resolved;
        summary.sourcesUnresolvable += research.unresolvable;
        summary.enriched += research.enriched;
        summary.enrichmentFailed += research.failed;
        summary.enrichmentSkipped += research.skipped;
        summary.created += 1;
        createdInCategory += 1;
        liveTitles.push(group.normalizedTitle);
        logger.info("discovery stored topic", { title: topic.title, score, category: slug, sources: research.created });
      } catch (err) {
        // Unique-index race: another run stored it first — count as duplicate, not a failure.
        if ((err as { code?: number }).code === 11000) {
          summary.skippedDuplicate += 1;
          continue;
        }
        throw err;
      }
    }
    summary.perCategory[slug] = { candidates: rawItems.length, created: createdInCategory };
  }

  logger.info("discovery run finished", {
    created: summary.created,
    skippedDuplicate: summary.skippedDuplicate,
    skippedSimilar: summary.skippedSimilar,
    skippedBelowThreshold: summary.skippedBelowThreshold,
    sourcesCreated: summary.sourcesCreated,
    sourcesResolved: summary.sourcesResolved,
    sourcesUnresolvable: summary.sourcesUnresolvable,
    publisherFeedItems: summary.publisherFeedItems,
    enrichmentSkipped: summary.enrichmentSkipped,
    errors: summary.errors.length,
  });
  return summary;
}
