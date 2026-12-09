/**
 * Trend providers — how NewsPulse discovers candidate topics.
 *
 * HONEST LIMIT, READ FIRST: there is no official Google Trends API.
 * The primary provider below reads the public **Google News RSS** feeds
 * (news.google.com/rss), which are a news-aggregator feed, NOT Google
 * Trends. They carry no search-volume numbers, so "interest" in our
 * scoring is coverage-based (how many distinct publishers cover a
 * story), never search-volume-based. Nothing here invents trend data.
 *
 * Providers share one interface so discovery never cares where a
 * candidate came from:
 *
 *   TrendProvider { name, discover(opts) => RawTopic[] }
 *
 * Optional providers that need keys or sidecars are STUBS ONLY — they
 * fail loudly with "not configured" instead of returning fake data.
 */
import { logger } from "../logger";
import { withRetryOn429 } from "../retry";

/** One candidate story as returned by a provider — raw, unscored. */
export interface RawTopic {
  /** Headline exactly as the feed published it (may carry a " - Publisher" suffix). */
  title: string;
  /** Canonical article URL from the feed (Google News RSS links are news.google.com redirect URLs). */
  url: string;
  /** Publisher name as reported by the feed (`<source>` tag or feed name). */
  publisher: string;
  /** Publication date from the feed, null when the feed omits it. */
  publishedAt: Date | null;
  /** Snippet from the feed description — the only snippet we store unless an article page is fetched. */
  snippet: string;
  /** Which feed/query produced this candidate (for debugging, not shown to readers). */
  sourceFeed: string;
}

export interface DiscoverOptions {
  /** Free-text query (Google News RSS search). Omit for top stories. */
  query?: string;
  /** Category slug the caller is discovering for (used for logging only). */
  categorySlug?: string;
  /** Max items to return from the feed. Default 10. */
  limit?: number;
  /** Injectable fetch for tests (defaults to the global fetch). */
  fetchFn?: typeof fetch;
}

export interface TrendProvider {
  readonly name: string;
  discover(opts: DiscoverOptions): Promise<RawTopic[]>;
}

/** Thrown when a provider needs credentials/configuration that is absent. Never fake data instead. */
export class ProviderNotConfiguredError extends Error {
  constructor(provider: string, detail: string) {
    super(`${provider} is not configured: ${detail}`);
    this.name = "ProviderNotConfiguredError";
  }
}

/** Thrown when a provider is a documented stub with no implementation yet. */
export class ProviderNotImplementedError extends Error {
  constructor(provider: string, detail: string) {
    super(`${provider} is not implemented: ${detail}`);
    this.name = "ProviderNotImplementedError";
  }
}

/** Google News RSS locale parameters. Defaults are Pakistan English (hl=en-PK, gl=PK). */
export interface NewsLocale {
  hl: string;
  gl: string;
  ceid: string;
}

export const LOCALE_PK: NewsLocale = { hl: "en-PK", gl: "PK", ceid: "PK:en" };
export const LOCALE_US: NewsLocale = { hl: "en-US", gl: "US", ceid: "US:en" };

/** Honest bot user-agent: identifies NewsPulse, never impersonates a browser. */
export const NEWSPULSE_UA = "NewsPulse/0.3 (automated news discovery; +https://newspulse.example)";

/** Fetch with a hard timeout so a hung feed never stalls a discovery run. */
export async function fetchWithTimeout(
  url: string,
  opts: { timeoutMs?: number; fetchFn?: typeof fetch; headers?: Record<string, string> } = {},
): Promise<Response> {
  const fetchFn = opts.fetchFn ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 15_000);
  try {
    return await fetchFn(url, {
      signal: controller.signal,
      headers: { "User-Agent": NEWSPULSE_UA, Accept: "application/rss+xml, application/xml, text/xml", ...(opts.headers ?? {}) },
    });
  } finally {
    clearTimeout(timer);
  }
}

/** Decode the HTML entities an RSS feed can carry (named + numeric). */
export function decodeEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec: string) => String.fromCodePoint(Number.parseInt(dec, 10)))
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'");
}

/** Strip HTML tags and collapse whitespace — for RSS descriptions. */
export function stripHtml(text: string): string {
  return decodeEntities(text.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

function extractTag(block: string, tag: string): string | null {
  const m = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i"));
  return m ? decodeEntities(m[1]).trim() : null;
}

/**
 * Parse an RSS 2.0 document into RawTopic rows. Hand-rolled (no new
 * dependency): Google News RSS is a flat `<item>` list, and a regex
 * parser over `<item>...</item>` blocks is enough — with tests against a
 * realistic fixture. Items missing a title or link are skipped, never
 * invented.
 *
 * Two real-world shapes are handled, because publisher feeds use both:
 * - RSS 2.0 `<item>` — including namespaced opens like Dawn's
 *   `<item xmlns:default="...">` (verified live 2026-12-04: Dawn's home
 *   feed returns 28 such items and zero bare `<item>` tags).
 * - Atom `<entry>` (The Verge's feed) — `<link href="..."/>` carries the
 *   URL as an attribute and `<published>`/`<summary>` replace pubDate /
 *   description.
 *
 * Google News RSS puts the publisher in `<source url="...">Name</source>`;
 * plain RSS feeds without a `<source>` tag fall back to the channel
 * `<title>` (passed in as `fallbackPublisher`).
 */
export function parseRss(xml: string, sourceFeed: string, fallbackPublisher = "Unknown"): RawTopic[] {
  const channelTitle = extractTag(xml.split(/<item[\s>]/i)[0] ?? "", "title") ?? fallbackPublisher;
  const items: RawTopic[] = [];
  const itemBlocks = xml.match(/<item\b[^>]*>([\s\S]*?)<\/item\s*>/gi) ?? [];
  const entryBlocks = xml.match(/<entry\b[^>]*>([\s\S]*?)<\/entry\s*>/gi) ?? [];
  for (const block of [...itemBlocks, ...entryBlocks]) {
    const title = extractTag(block, "title");
    // RSS: <link>url</link>. Atom: <link href="url" ... />.
    const url = extractTag(block, "link") ?? block.match(/<link[^>]*href="([^"]+)"/i)?.[1] ?? null;
    if (!title || !url) continue;
    const sourceMatch = block.match(/<source(?:\s[^>]*)?>([\s\S]*?)<\/source>/i);
    const publisher = (sourceMatch ? decodeEntities(sourceMatch[1]).trim() : channelTitle) || fallbackPublisher;
    const pubDateRaw = extractTag(block, "pubDate") ?? extractTag(block, "published") ?? extractTag(block, "updated");
    let publishedAt: Date | null = null;
    if (pubDateRaw) {
      const parsed = new Date(pubDateRaw);
      if (!Number.isNaN(parsed.getTime())) publishedAt = parsed;
    }
    const description = extractTag(block, "description") ?? extractTag(block, "summary") ?? extractTag(block, "content") ?? "";
    items.push({
      title,
      url,
      publisher,
      publishedAt,
      snippet: stripHtml(description).slice(0, 1000),
      sourceFeed,
    });
  }
  return items;
}

/**
 * GoogleNewsRssProvider — the PRIMARY provider (free, legitimate).
 *
 * Reads the public Google News RSS endpoints:
 * - Top stories: https://news.google.com/rss?hl=..&gl=..&ceid=..
 * - Search:     https://news.google.com/rss/search?q=<query>&hl=..&gl=..&ceid=..
 *
 * This is NOT the Google Trends API (none exists) and it returns no
 * search-volume data. `discover({ query })` runs a search; `discover()`
 * with no query returns top stories.
 */
export class GoogleNewsRssProvider implements TrendProvider {
  readonly name = "google-news-rss";
  private readonly locale: NewsLocale;
  private readonly fetchFn?: typeof fetch;

  constructor(opts: { locale?: NewsLocale; fetchFn?: typeof fetch } = {}) {
    this.locale = opts.locale ?? LOCALE_PK;
    this.fetchFn = opts.fetchFn;
  }

  topStoriesUrl(): string {
    const { hl, gl, ceid } = this.locale;
    return `https://news.google.com/rss?hl=${hl}&gl=${gl}&ceid=${ceid}`;
  }

  searchUrl(query: string): string {
    const { hl, gl, ceid } = this.locale;
    return `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=${hl}&gl=${gl}&ceid=${ceid}`;
  }

  async discover(opts: DiscoverOptions = {}): Promise<RawTopic[]> {
    const query = opts.query?.trim();
    const url = query ? this.searchUrl(query) : this.topStoriesUrl();
    const label = query ? `search:${query}` : "top-stories";
    let res: Response;
    try {
      // 429s are retried (max 2 retries, backoff) — Google throttles
      // aggressive feed polling and a retry usually succeeds.
      res = await withRetryOn429(
        async () => {
          const r = await fetchWithTimeout(url, { fetchFn: this.fetchFn });
          if (r.status === 429) {
            const err = new Error(`Google News RSS returned HTTP 429 (${label})`);
            (err as { status?: number }).status = 429;
            throw err;
          }
          return r;
        },
        { maxRetries: 2, baseDelayMs: 2000 },
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.warn("google-news-rss fetch failed", { url: label, error: message });
      throw new Error(`Google News RSS fetch failed (${label}): ${message}`);
    }
    if (!res.ok) {
      throw new Error(`Google News RSS returned HTTP ${res.status} (${label})`);
    }
    const xml = await res.text();
    const items = parseRss(xml, `google-news-rss:${label}`);
    return opts.limit ? items.slice(0, opts.limit) : items;
  }
}

/**
 * RssFeedProvider — any arbitrary RSS 2.0 feed (e.g. a per-category
 * Google News feed or a publisher feed). The query option is ignored:
 * the feed URL is the query.
 */
export class RssFeedProvider implements TrendProvider {
  readonly name: string;
  private readonly feedUrl: string;
  private readonly fetchFn?: typeof fetch;

  constructor(feedUrl: string, opts: { name?: string; fetchFn?: typeof fetch } = {}) {
    this.feedUrl = feedUrl;
    this.name = opts.name ?? `rss:${feedUrl}`;
    this.fetchFn = opts.fetchFn;
  }

  async discover(opts: DiscoverOptions = {}): Promise<RawTopic[]> {
    const res = await fetchWithTimeout(this.feedUrl, { fetchFn: this.fetchFn });
    if (!res.ok) {
      throw new Error(`RSS feed ${this.feedUrl} returned HTTP ${res.status}`);
    }
    const xml = await res.text();
    const items = parseRss(xml, this.name);
    return opts.limit ? items.slice(0, opts.limit) : items;
  }
}

/**
 * SerpApiTrendsProvider — STUB ONLY. SerpApi offers a Google Trends
 * endpoint, but no SERPAPI_KEY is configured for this project and the
 * integration is not implemented. discover() throws instead of ever
 * returning fabricated trend data:
 * - no key  -> ProviderNotConfiguredError (clear "not configured" message)
 * - key set -> ProviderNotImplementedError (needs a real SerpApi client)
 */
export class SerpApiTrendsProvider implements TrendProvider {
  readonly name = "serpapi-trends";

  async discover(): Promise<RawTopic[]> {
    if (!process.env.SERPAPI_KEY) {
      throw new ProviderNotConfiguredError(
        "SerpApiTrendsProvider",
        "SERPAPI_KEY is not set. Set it in .env.local to enable SerpApi Google Trends, and implement the SerpApi client first — this provider is a stub.",
      );
    }
    throw new ProviderNotImplementedError(
      "SerpApiTrendsProvider",
      "SERPAPI_KEY is set but no SerpApi client is implemented yet. Wire the SerpApi Google Trends endpoint before using this provider.",
    );
  }
}

/**
 * PytrendsProvider — DOCUMENTED NON-IMPLEMENTATION, not even a stub
 * class: pytrends is a Python library (unofficial Google Trends
 * scraper) and this codebase is TypeScript-only. Running it would need
 * a Python sidecar process plus request handling, and pytrends is
 * rate-limited/blocked by Google in practice. If real search-volume
 * trends are ever needed, the honest route is a SerpApi (or similar)
 * integration, not pytrends. See docs/DELIVERY.md Phase 3.
 */

/** Provider registry — discovery asks for a provider by name. */
export const TREND_PROVIDER_NAMES = ["google-news-rss", "rss-feed", "serpapi-trends"] as const;
export type TrendProviderName = (typeof TREND_PROVIDER_NAMES)[number];

export function getTrendProvider(
  name: TrendProviderName,
  opts: { locale?: NewsLocale; feedUrl?: string; fetchFn?: typeof fetch } = {},
): TrendProvider {
  switch (name) {
    case "google-news-rss":
      return new GoogleNewsRssProvider({ locale: opts.locale, fetchFn: opts.fetchFn });
    case "rss-feed": {
      if (!opts.feedUrl) throw new ProviderNotConfiguredError("RssFeedProvider", "no feedUrl was supplied.");
      return new RssFeedProvider(opts.feedUrl, { fetchFn: opts.fetchFn });
    }
    case "serpapi-trends":
      return new SerpApiTrendsProvider();
  }
}
