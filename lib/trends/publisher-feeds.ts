/**
 * Publisher RSS feeds — the fix for discovery's generatable-topic gap.
 *
 * HONEST FINDING (verified live 2026-12-03, see lib/trends/resolve.ts):
 * Google News RSS article links are news.google.com redirects that never
 * resolve server-side to the publisher, so every topic discovered from
 * Google News RSS alone carries sources marked usableForGeneration=false
 * and generation stops at `research_insufficient`. All 129 topics in the
 * queue at that check had exactly one such source each.
 *
 * These feeds are the fix: direct per-publisher RSS 2.0 feeds whose
 * `<link>` elements are already the publisher's own article URLs, so
 * research marks them usableForGeneration=true with no resolution step.
 * They supplement Google News RSS (they do not replace it — Google News
 * still finds stories no single publisher feed surfaces, and its
 * coverage-based scoring still works when a story appears in several
 * publisher feeds).
 *
 * Rules for this list:
 * - Only canonical, publisher-operated RSS endpoints (BBC, CNBC, AP,
 *   Dawn, Al Jazeera, TechCrunch, CoinDesk, ...). No aggregators, no
 *   scraped HTML, no invented URLs. Every URL in the list was checked
 *   live on 2026-12-04 (HTTP 200 + real items through the app's own
 *   parser); feeds that failed that check were dropped, not kept:
 *   Reuters RSS returns 401, VentureBeat 429s, AP's feed host is
 *   unreachable from this server, Medical News Today 404s.
 * - 1–3 feeds per NewsPulse category; each feed is fetched with the
 *   same 15 s timeout as every other provider and a single feed failing
 *   never fails the run (discovery logs it and continues).
 * - A feed that starts returning non-RSS, 404s or permanent redirects
 *   should be removed here, not worked around at runtime.
 */
import { RssFeedProvider, type RawTopic } from "./providers";

/** One direct publisher RSS feed, mapped to a NewsPulse category slug. */
export interface PublisherFeed {
  /** Publisher name as it should appear on sources (matches the credibility lists in research.ts). */
  publisher: string;
  /** NewsPulse category slug this feed serves. */
  categorySlug: string;
  /** Canonical RSS 2.0 URL, operated by the publisher. */
  url: string;
}

/**
 * Curated direct feeds. BBC section feeds use feeds.bbci.co.uk (the
 * BBC's own feed host); Dawn uses dawn.com/feeds/*; CNBC uses its
 * documented device/rss endpoint; the rest are each publisher's
 * documented feed.
 */
export const PUBLISHER_FEEDS: PublisherFeed[] = [
  // Technology
  { publisher: "BBC News", categorySlug: "technology", url: "https://feeds.bbci.co.uk/news/technology/rss.xml" },
  { publisher: "The Verge", categorySlug: "technology", url: "https://www.theverge.com/rss/index.xml" },
  // Artificial intelligence
  { publisher: "TechCrunch", categorySlug: "artificial-intelligence", url: "https://techcrunch.com/category/artificial-intelligence/feed/" },
  { publisher: "MIT Technology Review", categorySlug: "artificial-intelligence", url: "https://www.technologyreview.com/feed/" },
  // Business
  { publisher: "BBC News", categorySlug: "business", url: "https://feeds.bbci.co.uk/news/business/rss.xml" },
  { publisher: "CNBC", categorySlug: "business", url: "https://www.cnbc.com/id/100003114/device/rss/rss.html" },
  // Finance
  { publisher: "MarketWatch", categorySlug: "finance", url: "https://www.marketwatch.com/rss/topstories" },
  { publisher: "CNBC", categorySlug: "finance", url: "https://www.cnbc.com/id/100003114/device/rss/rss.html" },
  // Cryptocurrency
  { publisher: "CoinDesk", categorySlug: "cryptocurrency", url: "https://www.coindesk.com/arc/outboundfeeds/rss/" },
  { publisher: "Cointelegraph", categorySlug: "cryptocurrency", url: "https://cointelegraph.com/rss" },
  // World news
  { publisher: "BBC News", categorySlug: "world-news", url: "https://feeds.bbci.co.uk/news/world/rss.xml" },
  { publisher: "Al Jazeera", categorySlug: "world-news", url: "https://www.aljazeera.com/xml/rss/all.xml" },
  { publisher: "Dawn", categorySlug: "world-news", url: "https://www.dawn.com/feeds/home" },
  // Politics
  { publisher: "BBC News", categorySlug: "politics", url: "https://feeds.bbci.co.uk/news/politics/rss.xml" },
  { publisher: "Dawn", categorySlug: "politics", url: "https://www.dawn.com/feeds/pakistan" },
  // Science
  { publisher: "BBC News", categorySlug: "science", url: "https://feeds.bbci.co.uk/news/science_and_environment/rss.xml" },
  { publisher: "ScienceDaily", categorySlug: "science", url: "https://www.sciencedaily.com/rss/all.xml" },
  // Health
  { publisher: "BBC News", categorySlug: "health", url: "https://feeds.bbci.co.uk/news/health/rss.xml" },
  { publisher: "ScienceDaily", categorySlug: "health", url: "https://www.sciencedaily.com/rss/health_medicine.xml" },
  // Entertainment
  { publisher: "BBC News", categorySlug: "entertainment", url: "https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml" },
  { publisher: "Variety", categorySlug: "entertainment", url: "https://variety.com/feed/" },
  // Sports
  { publisher: "BBC Sport", categorySlug: "sports", url: "https://feeds.bbci.co.uk/sport/rss.xml" },
  { publisher: "ESPN", categorySlug: "sports", url: "https://www.espn.com/espn/rss/news" },
  // Lifestyle — only one verified section feed; a single feed is better
  // than padding the list with a general-news feed that would pollute
  // the category with off-topic stories.
  { publisher: "The Guardian", categorySlug: "lifestyle", url: "https://www.theguardian.com/lifeandstyle/rss" },
];

/** Feeds serving one category, in list order. */
export function feedsForCategory(categorySlug: string): PublisherFeed[] {
  return PUBLISHER_FEEDS.filter((f) => f.categorySlug === categorySlug);
}

/** Every distinct feed URL in the list (CNBC's feed serves two categories). */
export function allPublisherFeedUrls(): string[] {
  return [...new Set(PUBLISHER_FEEDS.map((f) => f.url))];
}

/**
 * Build RawTopic rows from one publisher feed using the shared RSS
 * parser. Kept tiny so tests can drive it with a stub fetch: the
 * production path is RssFeedProvider in providers.ts, which does the
 * same fetch + parse.
 */
export async function fetchPublisherFeed(
  feed: PublisherFeed,
  fetchFn: typeof fetch,
): Promise<RawTopic[]> {
  const provider = new RssFeedProvider(feed.url, { name: `publisher:${feed.publisher}`, fetchFn });
  return provider.discover({ limit: 5 });
}
