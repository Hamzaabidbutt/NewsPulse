/**
 * Research — gather ResearchSource rows for a topic from what was
 * actually fetched. Two rules, no exceptions:
 * 1. Snippets come from the RSS description or from an article page we
 *    really fetched. A failed fetch keeps the RSS snippet; nothing is
 *    ever fabricated to fill the gap.
 * 2. Credibility is NewsPulse's own tiering of the publisher, not a
 *    claim about the publisher. See the allowlists below.
 */
import { Types } from "mongoose";
import { logger } from "../logger";
import { fetchWithTimeout, stripHtml, type RawTopic } from "./providers";
import { isGoogleNewsUrl, resolveUrls } from "./resolve";
import { ResearchSourceModel, type Credibility } from "@/models/ResearchSource";

/**
 * HIGH credibility — well-known wire services, legacy national outlets,
 * and established specialist press. Matched by publisher name (contains)
 * or by hostname suffix. This is a curated list, not an exhaustive
 * ranking: an outlet missing from it lands in "medium", which is the
 * honest default for a real news publisher we have no reason to doubt.
 */
export const HIGH_CREDIBILITY_PUBLISHERS: string[] = [
  "reuters",
  "associated press",
  "ap news",
  "bbc",
  "bloomberg",
  "new york times",
  "wall street journal",
  "financial times",
  "the guardian",
  "washington post",
  "al jazeera",
  "agence france-presse",
  "france 24",
  "cnbc",
  "the verge",
  "techcrunch",
  "wired",
  "nature",
  "science",
  "espn",
  "sky news",
  "cnn",
  "npr",
  "axios",
  "politico",
  "the times",
  "dawn",
  "geo news",
  "ary news",
  "express tribune",
];

export const HIGH_CREDIBILITY_DOMAINS: string[] = [
  "reuters.com",
  "apnews.com",
  "bbc.com",
  "bbc.co.uk",
  "bloomberg.com",
  "nytimes.com",
  "wsj.com",
  "ft.com",
  "theguardian.com",
  "washingtonpost.com",
  "aljazeera.com",
  "afp.com",
  "france24.com",
  "cnbc.com",
  "theverge.com",
  "techcrunch.com",
  "wired.com",
  "nature.com",
  "science.org",
  "espn.com",
  "sky.com",
  "cnn.com",
  "npr.org",
  "axios.com",
  "politico.com",
  "thetimes.co.uk",
  "dawn.com",
  "geo.tv",
  "arynews.tv",
  "tribune.com.pk",
];

/**
 * LOW credibility — hosting platforms where anyone can publish (no
 * editorial desk) and names that advertise aggregation. Kept deliberately
 * small: most real publishers are "medium", and we do not blacklist
 * outlets we have not assessed.
 */
export const LOW_CREDIBILITY_HOST_SUFFIXES: string[] = ["blogspot.com", "wordpress.com"];
export const LOW_CREDIBILITY_NAME_MARKERS: string[] = ["aggregator", "news feed", "rss feed"];

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function credibilityForPublisher(publisher: string, url = ""): Credibility {
  const name = publisher.toLowerCase().trim();
  const host = hostnameOf(url);
  if (HIGH_CREDIBILITY_PUBLISHERS.some((p) => name.includes(p))) return "high";
  if (host && HIGH_CREDIBILITY_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`))) return "high";
  if (LOW_CREDIBILITY_HOST_SUFFIXES.some((s) => host === s || host.endsWith(`.${s}`))) return "low";
  if (LOW_CREDIBILITY_NAME_MARKERS.some((m) => name.includes(m))) return "low";
  return "medium";
}

/** Normalise a publisher name for distinct-publisher counting. */
export function normalizePublisher(publisher: string): string {
  return publisher.toLowerCase().replace(/^www\./, "").replace(/\s+/g, " ").trim();
}

export interface ResearchSummary {
  created: number;
  enriched: number;
  failed: number;
  /** Sources whose URL is a Google News redirect link (see enrichSources). */
  skipped: number;
  /** Google News redirect links resolved to a direct publisher URL before storing. */
  resolved: number;
  /** Google News redirect links that could not be resolved — stored with usableForGeneration=false. */
  unresolvable: number;
}

export interface StoreResearchOptions {
  /** Resolve Google News redirect links to direct publisher URLs before storing (default true). */
  resolveRedirects?: boolean;
  fetchFn?: typeof fetch;
  /** Max simultaneous resolutions (default 5). */
  resolveConcurrency?: number;
}

/**
 * A source is generatable when it is flagged usable AND its URL is not
 * a Google News redirect link. Pre-Phase-5 rows have no flag — the
 * host check covers them, so they are only generatable when their URL
 * is already a direct publisher URL.
 */
export function isGeneratableSource(source: { url: string; usableForGeneration?: boolean | null }): boolean {
  if (source.usableForGeneration === false) return false;
  return !isGoogleNewsUrl(source.url);
}

/** How many of a topic's sources can actually be fetched for generation. */
export async function countGeneratableSources(topicId: Types.ObjectId): Promise<number> {
  const sources = await ResearchSourceModel.find({ topic: topicId }).select("url usableForGeneration").lean();
  return sources.filter((s) => isGeneratableSource(s)).length;
}

/**
 * Store one ResearchSource row per distinct URL in the group.
 * Snippet = RSS description only. No fetch happens here.
 *
 * Google News redirect links are resolved to direct publisher URLs
 * FIRST (see lib/trends/resolve.ts): a resolved link is stored with
 * the direct URL (the redirect kept in `originalUrl`); a link that
 * cannot be resolved is stored as-is with usableForGeneration=false
 * so generation never wastes a fetch on it and the generatable-source
 * count stays honest. Nothing is ever invented: only URLs actually
 * returned by following the redirect chain are stored.
 */
export async function storeResearchSources(
  topicId: Types.ObjectId,
  items: RawTopic[],
  opts: StoreResearchOptions = {},
): Promise<{ created: number; resolved: number; unresolvable: number }> {
  const seen = new Set<string>();
  const uniqueItems = items.filter((item) => {
    if (seen.has(item.url)) return false;
    seen.add(item.url);
    return true;
  });
  const resolve = opts.resolveRedirects !== false;
  const resolutions = new Map<string, { url: string; usable: boolean; originalUrl: string | null }>();
  let resolved = 0;
  let unresolvable = 0;
  if (resolve) {
    const googleUrls = [...new Set(uniqueItems.filter((i) => isGoogleNewsUrl(i.url)).map((i) => i.url))];
    if (googleUrls.length > 0) {
      const results = await resolveUrls(googleUrls, {
        fetchFn: opts.fetchFn,
        concurrency: opts.resolveConcurrency ?? 5,
      });
      for (const { input, result } of results) {
        if (result.ok) {
          resolved += 1;
          resolutions.set(input, { url: result.url, usable: true, originalUrl: input });
        } else {
          unresolvable += 1;
          logger.info("google news link unresolvable, kept as unusable source", { url: input, reason: result.reason });
          resolutions.set(input, { url: input, usable: false, originalUrl: null });
        }
      }
    }
  }
  const docs = [];
  for (const item of uniqueItems) {
    const r = resolutions.get(item.url);
    const url = r ? r.url : item.url;
    docs.push({
      topic: topicId,
      url,
      title: item.title.slice(0, 300),
      publisher: item.publisher.slice(0, 120),
      publishedAt: item.publishedAt,
      credibility: credibilityForPublisher(item.publisher, url),
      snippet: item.snippet.slice(0, 1000),
      usableForGeneration: r ? r.usable : !isGoogleNewsUrl(item.url),
      originalUrl: r?.originalUrl ?? null,
    });
  }
  if (docs.length === 0) return { created: 0, resolved, unresolvable };
  await ResearchSourceModel.insertMany(docs, { ordered: false });
  return { created: docs.length, resolved, unresolvable };
}

/**
 * Fetch one article page and extract a longer real snippet: the page
 * `<title>` is ignored (we already have one); the snippet is the first
 * 2–3 substantial `<p>` paragraphs joined, max 1000 chars. Returns null
 * on ANY failure (network, non-HTML, no paragraphs) — the caller keeps
 * the RSS snippet and counts the failure. Never fabricates text.
 */
export async function fetchArticleSnippet(
  url: string,
  opts: { fetchFn?: typeof fetch; timeoutMs?: number } = {},
): Promise<string | null> {
  let res: Response;
  try {
    res = await fetchWithTimeout(url, {
      fetchFn: opts.fetchFn,
      timeoutMs: opts.timeoutMs ?? 8000,
      headers: { Accept: "text/html,application/xhtml+xml" },
    });
  } catch (err) {
    logger.debug("article fetch failed", { url, error: err instanceof Error ? err.message : String(err) });
    return null;
  }
  if (!res.ok) return null;
  const contentType = res.headers.get("content-type") ?? "";
  if (contentType && !/html/i.test(contentType)) return null;
  let html: string;
  try {
    html = await res.text();
  } catch {
    return null;
  }
  const paragraphs: string[] = [];
  const matches = html.match(/<p[^>]*>([\s\S]*?)<\/p>/gi) ?? [];
  for (const m of matches) {
    const text = stripHtml(m);
    if (text.length >= 40 && !/^(subscribe|sign up|cookie|advertisement)/i.test(text)) {
      paragraphs.push(text);
      if (paragraphs.length >= 3) break;
    }
  }
  if (paragraphs.length === 0) return null;
  return paragraphs.join(" ").slice(0, 1000);
}

/**
 * Enrich the top sources of a topic (highest credibility first, then
 * most recent — max 3) by fetching their article pages. A longer real
 * snippet replaces the RSS snippet; failures are logged and counted,
 * never fatal.
 *
 * KNOWN LIMIT: Google News RSS `<link>` URLs are news.google.com
 * redirect links, not publisher URLs. Fetching one returns Google's
 * own JavaScript interstitial page (no article paragraphs, no direct
 * publisher URL in the HTML), so server-side enrichment of those links
 * is impossible without a browser. Such sources are SKIPPED (counted
 * separately) and keep their RSS snippet — no pointless fetch, no
 * fabricated text. Direct publisher URLs (e.g. from RssFeedProvider)
 * are still enriched normally.
 */
export async function enrichSources(
  topicId: Types.ObjectId,
  opts: { fetchFn?: typeof fetch; maxSources?: number } = {},
): Promise<{ enriched: number; failed: number; skipped: number }> {
  const maxSources = opts.maxSources ?? 3;
  const sources = await ResearchSourceModel.find({ topic: topicId }).lean();
  const rank: Record<Credibility, number> = { high: 0, medium: 1, low: 2 };
  const top = [...sources]
    .sort((a, b) => rank[a.credibility] - rank[b.credibility] || (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0))
    .slice(0, maxSources);
  let enriched = 0;
  let failed = 0;
  let skipped = 0;
  for (const source of top) {
    if (source.usableForGeneration === false || hostnameOf(source.url).endsWith("news.google.com")) {
      skipped += 1;
      logger.debug("article enrichment skipped: Google News redirect link has no fetchable article page", {
        url: source.url,
      });
      continue;
    }
    const snippet = await fetchArticleSnippet(source.url, { fetchFn: opts.fetchFn });
    if (snippet && snippet.length > source.snippet.length) {
      await ResearchSourceModel.updateOne({ _id: source._id }, { $set: { snippet, fetchedAt: new Date() } });
      enriched += 1;
    } else if (!snippet) {
      failed += 1;
      logger.debug("article enrichment failed, kept RSS snippet", { url: source.url });
    }
  }
  return { enriched, failed, skipped };
}

/** Full research pass for one topic: store sources from the feed, then enrich the top 3. */
export async function researchTopic(
  topicId: Types.ObjectId,
  items: RawTopic[],
  opts: { fetchFn?: typeof fetch; enrich?: boolean; resolveRedirects?: boolean } = {},
): Promise<ResearchSummary> {
  const { created, resolved, unresolvable } = await storeResearchSources(topicId, items, {
    fetchFn: opts.fetchFn,
    resolveRedirects: opts.resolveRedirects,
  });
  if (opts.enrich === false) return { created, enriched: 0, failed: 0, skipped: 0, resolved, unresolvable };
  const { enriched, failed, skipped } = await enrichSources(topicId, { fetchFn: opts.fetchFn });
  return { created, enriched, failed, skipped, resolved, unresolvable };
}
