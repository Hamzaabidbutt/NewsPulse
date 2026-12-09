/**
 * Topic scoring — pure functions, no DB, no network. Fully unit-tested.
 *
 * A topic scores 0–100 as a weighted sum of six 0–100 components:
 *
 *   component     weight   what it measures (and its honest limit)
 *   ----------    ------   ------------------------------------------------
 *   interest      25%      distinct publishers covering the story.
 *                            Google News RSS carries NO search-volume
 *                            numbers, so this is coverage, not demand.
 *   momentum      20%      recency clustering: share of coverage
 *                            published in the last 6h, plus growth vs a
 *                            previous discovery pass when one exists
 *                            (no previous pass => neutral 50% of this
 *                            half — a single pass cannot measure growth).
 *   freshness     15%      hours since the story first appeared
 *                            (oldest publishedAt in the group).
 *   intent        20%      news-intent keywords in title/snippet
 *                            ("announces", "launches", "verdict") vs
 *                            evergreen markers ("how to", "guide",
 *                            "best") — a heuristic, not a classifier.
 *   competition   10%      room for an original angle: falls as more
 *                            high-credibility outlets already cover it.
 *                            RSS cannot tell coverage depth, so the
 *                            proxy is distinct high-credibility
 *                            publishers — documented, not exact.
 *   sources       10%      count of high-credibility sources.
 *
 * Weights sum to 100, so the total is a plain weighted average.
 * DEFAULT_MIN_SCORE (40) is the discovery threshold: topics below it
 * are dropped with a log line and never stored as `discovered`.
 * The live threshold is read from AutomationSettings.minTopicScore.
 */

export const SCORE_WEIGHTS = {
  interest: 0.25,
  momentum: 0.2,
  freshness: 0.15,
  intent: 0.2,
  competition: 0.1,
  sources: 0.1,
} as const;

export const DEFAULT_MIN_SCORE = 40;

export interface ScoreBreakdown {
  interest: number;
  momentum: number;
  freshness: number;
  intent: number;
  competition: number;
  sources: number;
}

export interface ScoreInput {
  /** Distinct publishers covering this story (coverage = interest proxy). */
  distinctPublishers: number;
  /** Coverage items published within the last 6 hours. */
  recentCount: number;
  /** Total coverage items in the group. */
  totalCount: number;
  /** Distinct publishers in the previous discovery pass (undefined = no previous pass). */
  previousPublisherCount?: number;
  /** Oldest publishedAt in the group; null when unknown (treated as now). */
  firstSeenAt: Date | null;
  /** "now" for the calculation (injectable for tests). Defaults to new Date(). */
  now?: Date;
  /** Story title (for intent keywords). */
  title: string;
  /** Snippet text (for intent keywords). */
  snippet?: string;
  /** Distinct high-credibility publishers covering the story. */
  highCredibilityCount: number;
}

/** News-intent signals: the story is an event, not a reference page. */
export const NEWS_INTENT_KEYWORDS = [
  "breaking",
  "announces",
  "announced",
  "launches",
  "launched",
  "unveils",
  "unveiled",
  "reveals",
  "revealed",
  "reports",
  "reported",
  "says",
  "warns",
  "verdict",
  "election",
  "deal",
  "update",
  "wins",
  "loses",
  "dies",
  "arrested",
  "resigns",
  "confirms",
  "denies",
  "crisis",
  "outage",
  "record",
] as const;

/** Evergreen signals: the story is reference content, not news. */
export const EVERGREEN_KEYWORDS = [
  "how to",
  "guide",
  "best",
  "tips",
  "tutorial",
  "history of",
  "what is",
  "meaning of",
  "top 10",
  "review",
  "vs",
] as const;

export function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

/** Interest: 1 publisher = 20, 5+ = 100 (coverage, not search volume). */
export function scoreInterest(distinctPublishers: number): number {
  return clampScore(Math.max(0, distinctPublishers) * 20);
}

/**
 * Momentum: half recency clustering (share of coverage in the last 6h),
 * half growth vs the previous pass. Without a previous pass the growth
 * half is neutral (50) — one pass cannot measure growth, and pretending
 * otherwise would fabricate a trend.
 */
export function scoreMomentum(input: {
  recentCount: number;
  totalCount: number;
  distinctPublishers: number;
  previousPublisherCount?: number;
}): number {
  const total = Math.max(1, input.totalCount);
  const recency = clampScore((input.recentCount / total) * 100);
  let growth = 50;
  if (input.previousPublisherCount !== undefined) {
    const prev = Math.max(1, input.previousPublisherCount);
    const delta = (input.distinctPublishers - prev) / prev;
    // -50% or worse => 0; flat => 50; +100% or better => 100.
    growth = clampScore(50 + delta * 50);
  }
  return clampScore(recency * 0.5 + growth * 0.5);
}

/** Freshness: linear decay, 100 fresh -> 5 at ~76h old. */
export function scoreFreshness(firstSeenAt: Date | null, now: Date = new Date()): number {
  if (!firstSeenAt) return 50; // Unknown age: neutral, not fresh.
  const hours = Math.max(0, (now.getTime() - firstSeenAt.getTime()) / 3_600_000);
  return clampScore(Math.max(5, 100 - hours * 1.25));
}

/** Intent: base 50, +10 per news-intent hit (cap +50), -15 per evergreen hit (floor 10). */
export function scoreIntent(title: string, snippet = ""): number {
  const text = `${title} ${snippet}`.toLowerCase();
  let score = 50;
  for (const kw of NEWS_INTENT_KEYWORDS) {
    if (text.includes(kw)) score += 10;
  }
  for (const kw of EVERGREEN_KEYWORDS) {
    if (text.includes(kw)) score -= 15;
  }
  return clampScore(Math.max(10, Math.min(100, score)));
}

/**
 * Competition (room for an original angle): 100 with no big-outlet
 * coverage, -20 per distinct high-credibility publisher, floor 0.
 * Proxy only — RSS cannot measure how deep each outlet's coverage is.
 */
export function scoreCompetition(highCredibilityCount: number): number {
  return clampScore(100 - Math.max(0, highCredibilityCount) * 20);
}

/** Sources: 0 high-credibility sources = 20, 1 = 50, 2 = 80, 3+ = 100. */
export function scoreSources(highCredibilityCount: number): number {
  return clampScore(20 + Math.max(0, highCredibilityCount) * 30);
}

export function scoreTopic(input: ScoreInput): { score: number; breakdown: ScoreBreakdown } {
  const now = input.now ?? new Date();
  const breakdown: ScoreBreakdown = {
    interest: scoreInterest(input.distinctPublishers),
    momentum: scoreMomentum({
      recentCount: input.recentCount,
      totalCount: input.totalCount,
      distinctPublishers: input.distinctPublishers,
      previousPublisherCount: input.previousPublisherCount,
    }),
    freshness: scoreFreshness(input.firstSeenAt, now),
    intent: scoreIntent(input.title, input.snippet ?? ""),
    competition: scoreCompetition(input.highCredibilityCount),
    sources: scoreSources(input.highCredibilityCount),
  };
  const score = clampScore(
    breakdown.interest * SCORE_WEIGHTS.interest +
      breakdown.momentum * SCORE_WEIGHTS.momentum +
      breakdown.freshness * SCORE_WEIGHTS.freshness +
      breakdown.intent * SCORE_WEIGHTS.intent +
      breakdown.competition * SCORE_WEIGHTS.competition +
      breakdown.sources * SCORE_WEIGHTS.sources,
  );
  return { score, breakdown };
}

export function meetsThreshold(score: number, minScore: number = DEFAULT_MIN_SCORE): boolean {
  return score >= minScore;
}
