/**
 * Generation research — fetch real publisher pages for a topic and turn
 * them into structured, sourced facts.
 *
 * Rules (from the Professional SEO Content Writer skill + Phase 3 notes):
 * 1. NEVER fetch news.google.com redirect links — server-side they return
 *    Google's JavaScript interstitial page, not the article (verified in
 *    Phase 3). They are skipped, counted, and never fabricated around.
 * 2. Only facts actually fetched are stored. A failed fetch is logged and
 *    tolerated; nothing is invented to fill the gap.
 * 3. Fewer than 2 successfully fetched sources = research insufficient:
 *    the run stops honestly and the topic stays queued.
 *
 * Extraction is a small hand-rolled HTML reader (no new dependencies):
 * script/style/nav/header/footer/aside/form are dropped, the <article>
 * element is preferred, and <p> paragraphs are the facts.
 */
import { Types } from "mongoose";
import { logger } from "../logger";
import { fetchWithTimeout, NEWSPULSE_UA } from "../trends/providers";
import { isGoogleNewsUrl } from "../trends/resolve";
import { isGeneratableSource } from "../trends/research";
import { ResearchSourceModel } from "@/models/ResearchSource";

// Re-exported so existing callers/tests keep one import path.
export { isGoogleNewsUrl };

/** A single verifiable claim: one sentence from a page we really fetched. */
export interface FactNote {
  /** One sentence (40–500 chars) copied from the fetched page text. */
  claim: string;
  sourceUrl: string;
  publisher: string;
}

export interface FetchedPage {
  title: string;
  /** Full extracted body text (paragraphs joined). */
  text: string;
  paragraphs: string[];
}

export interface ResearchFetchResult {
  notes: FactNote[];
  /** Sources whose publisher page returned usable text. */
  fetched: number;
  failed: number;
  /** Google News redirect links skipped without fetching. */
  skipped: number;
  attempted: number;
  failures: { url: string; reason: string }[];
  /** True when fewer than 2 sources fetched successfully. */
  insufficient: boolean;
  /** Sources on this topic that are actually fetchable for generation (usable flag + direct URL). */
  generatableSources: number;
}

export const MIN_RESEARCH_SOURCES = 2;
/** Max publisher pages fetched per run (highest credibility first). */
export const MAX_RESEARCH_SOURCES = 5;

function decodeEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec: string) => String.fromCodePoint(Number.parseInt(dec, 10)))
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'");
}

/** Strip tags from an HTML fragment and collapse whitespace. */
export function stripTags(fragment: string): string {
  return decodeEntities(fragment.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

const DROP_TAGS = ["script", "style", "noscript", "svg", "nav", "header", "footer", "aside", "form", "iframe", "button"];

/**
 * Extract a page's title + main text from raw HTML. Drops the tags in
 * DROP_TAGS, prefers <article> content when present, and keeps only
 * substantial <p> paragraphs (>= 40 chars). Returns null when no usable
 * text survives — the caller treats that as a fetch failure, never as
 * an invitation to invent text.
 */
export function extractArticleText(html: string): FetchedPage | null {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? stripTags(titleMatch[1]) : "";
  let body = html;
  const articleMatch = html.match(/<article[^>]*>([\s\S]*?)<\/article>/i);
  if (articleMatch) body = articleMatch[1];
  for (const tag of DROP_TAGS) {
    body = body.replace(new RegExp(`<${tag}[^>]*>[\\s\\S]*?</${tag}>`, "gi"), " ");
  }
  // Drop common cookie/consent/subscribe banners by class or id.
  body = body.replace(
    /<[^>]+(?:class|id)=["'][^"']*(?:cookie|consent|newsletter|subscribe|paywall|advertisement)[^"']*["'][^>]*>[\s\S]*?<\/[a-z][^>]*>/gi,
    " ",
  );
  const paragraphs: string[] = [];
  const matches = body.match(/<p[^>]*>([\s\S]*?)<\/p>/gi) ?? [];
  for (const m of matches) {
    const text = stripTags(m);
    if (text.length >= 40 && !/^(subscribe|sign up|cookie|advertisement|read more)/i.test(text)) {
      paragraphs.push(text);
    }
  }
  if (paragraphs.length === 0) return null;
  return { title, text: paragraphs.join("\n\n"), paragraphs };
}

/** Split paragraph text into sentence claims (40–500 chars each). */
export function sentencesToClaims(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 40 && s.length <= 500);
}

/** Fetch one publisher page and extract its text. Null on ANY failure. */
export async function fetchPublisherPage(
  url: string,
  opts: { fetchFn?: typeof fetch; timeoutMs?: number } = {},
): Promise<FetchedPage | null> {
  let res: Response;
  try {
    res = await fetchWithTimeout(url, {
      fetchFn: opts.fetchFn,
      timeoutMs: opts.timeoutMs ?? 10_000,
      headers: {
        Accept: "text/html,application/xhtml+xml",
        "User-Agent": NEWSPULSE_UA,
      },
    });
  } catch (err) {
    logger.debug("publisher fetch failed", { url, error: err instanceof Error ? err.message : String(err) });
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
  return extractArticleText(html);
}

type SourceRow = {
  url: string;
  title: string;
  publisher: string;
  credibility: "high" | "medium" | "low";
  publishedAt?: Date | null;
  usableForGeneration?: boolean | null;
};

/**
 * Research pass for one topic: read its ResearchSource rows, fetch the
 * top publisher pages directly (highest credibility first, Google News
 * redirect links skipped), and build structured FactNotes from the text
 * actually fetched. Never invents a fact.
 */
export async function researchTopicSources(
  topicId: Types.ObjectId,
  opts: { fetchFn?: typeof fetch; maxSources?: number; sources?: SourceRow[] } = {},
): Promise<ResearchFetchResult> {
  const maxSources = opts.maxSources ?? MAX_RESEARCH_SOURCES;
  const rows =
    opts.sources ??
    (await ResearchSourceModel.find({ topic: topicId }).lean()).map((s) => ({
      url: s.url,
      title: s.title,
      publisher: s.publisher,
      credibility: s.credibility,
      publishedAt: s.publishedAt,
      usableForGeneration: s.usableForGeneration ?? null,
    }));
  const generatableSources = rows.filter((r) => isGeneratableSource(r)).length;
  const rank: Record<string, number> = { high: 0, medium: 1, low: 2 };
  const top = [...rows]
    .sort(
      (a, b) =>
        rank[a.credibility] - rank[b.credibility] ||
        (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0),
    )
    .slice(0, maxSources);
  const notes: FactNote[] = [];
  const failures: { url: string; reason: string }[] = [];
  let fetched = 0;
  let failed = 0;
  let skipped = 0;
  for (const source of top) {
    if (!isGeneratableSource(source)) {
      skipped += 1;
      logger.debug("generation research skipped unusable/Google News source", { url: source.url });
      continue;
    }
    const page = await fetchPublisherPage(source.url, { fetchFn: opts.fetchFn });
    if (!page) {
      failed += 1;
      failures.push({ url: source.url, reason: "publisher page fetch failed or returned no usable text" });
      logger.debug("generation research fetch failed", { url: source.url });
      continue;
    }
    fetched += 1;
    for (const paragraph of page.paragraphs) {
      for (const claim of sentencesToClaims(paragraph)) {
        if (notes.length >= 60) break;
        notes.push({ claim, sourceUrl: source.url, publisher: source.publisher });
      }
    }
  }
  return {
    notes,
    fetched,
    failed,
    skipped,
    attempted: top.length,
    failures,
    insufficient: fetched < MIN_RESEARCH_SOURCES,
    generatableSources,
  };
}
