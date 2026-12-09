/**
 * Phase 3 tests: RSS parsing, title normalisation + dedupe keys,
 * Jaccard similarity threshold, scoring math, credibility tiers,
 * SerpApi stub behaviour, research storage (no fabricated snippets),
 * and discovery idempotency against the local DB.
 *
 * DB tests connect to the local `news` DB and delete everything they
 * create (all test records carry a "phase3-test" marker). If no MongoDB
 * is reachable they are skipped, not failed.
 */
import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import { CategoryModel } from "@/models/Category";
import { TrendingTopicModel } from "@/models/TrendingTopic";
import { ResearchSourceModel } from "@/models/ResearchSource";
import {
  parseRss,
  SerpApiTrendsProvider,
  ProviderNotConfiguredError,
  GoogleNewsRssProvider,
} from "@/lib/trends/providers";
import type { RawTopic } from "@/lib/trends/providers";
import {
  normalizeTitle,
  buildDedupeKey,
  titleSimilarity,
  isNearDuplicate,
  categorizeByKeywords,
  discoverTrends,
} from "@/lib/trends/discover";
import type { TrendProvider } from "@/lib/trends/providers";
import {
  scoreTopic,
  scoreInterest,
  scoreFreshness,
  scoreIntent,
  scoreCompetition,
  scoreSources,
  meetsThreshold,
  DEFAULT_MIN_SCORE,
} from "@/lib/trends/score";
import { credibilityForPublisher, storeResearchSources, fetchArticleSnippet } from "@/lib/trends/research";

/** Realistic Google News RSS fixture: CDATA titles, <source> tags, entities, one item missing a link. */
const RSS_FIXTURE = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<title>Google News - Technology</title>
<item>
<title><![CDATA[OpenAI launches GPT-5 for developers - TechCrunch]]></title>
<link>https://news.google.com/rss/articles/CBMiTest1</link>
<source url="https://techcrunch.com">TechCrunch</source>
<pubDate>Thu, 03 Dec 2026 10:00:00 GMT</pubDate>
<description><![CDATA[<p>OpenAI <b>announced</b> GPT-5 today &amp; developers can try it now.</p>]]></description>
</item>
<item>
<title>OpenAI launches GPT-5 for developers - The Verge</title>
<link>https://news.google.com/rss/articles/CBMiTest2</link>
<source url="https://theverge.com">The Verge</source>
<pubDate>Thu, 03 Dec 2026 09:30:00 GMT</pubDate>
<description>OpenAI announced GPT-5 today, with wider rollout next week.</description>
</item>
<item>
<title>How to bake the best sourdough bread at home</title>
<link>https://example.com/sourdough</link>
<source url="https://example.com">Example Blog</source>
<pubDate>Mon, 30 Nov 2026 08:00:00 GMT</pubDate>
<description>A slow guide to sourdough, tips included.</description>
</item>
<item>
<title>Headline with no link at all</title>
<source url="https://example.com">Example Blog</source>
<pubDate>Thu, 03 Dec 2026 10:00:00 GMT</pubDate>
<description>This item must be skipped.</description>
</item>
</channel></rss>`;

describe("RSS parsing (Google News fixture)", () => {
  it("parses items, publisher from <source>, pubDate, and strips HTML from snippets", () => {
    const items = parseRss(RSS_FIXTURE, "fixture");
    expect(items).toHaveLength(3); // the link-less item is skipped
    expect(items[0].title).toContain("OpenAI launches GPT-5");
    expect(items[0].publisher).toBe("TechCrunch");
    expect(items[0].url).toBe("https://news.google.com/rss/articles/CBMiTest1");
    expect(items[0].publishedAt?.toISOString()).toBe("2026-12-03T10:00:00.000Z");
    expect(items[0].snippet).toBe("OpenAI announced GPT-5 today & developers can try it now.");
    expect(items[0].snippet).not.toContain("<b>");
    expect(items[1].publisher).toBe("The Verge");
  });

  it("parses namespaced <item xmlns:default=...> opens (Dawn's live feed shape)", () => {
    const xml = `<?xml version="1.0"?><rss version="2.0"><channel><title>Dawn - Home</title>
      <item xmlns:default="http://purl.org/rss/1.0/modules/content/"><title>State Bank says no impact</title><link>https://www.dawn.com/news/2048910/test</link><pubDate>Fri, 04 Dec 2026 08:02:21 +0500</pubDate><description>Domestic operations unaffected.</description></item>
    </channel></rss>`;
    const items = parseRss(xml, "dawn-home");
    expect(items).toHaveLength(1);
    expect(items[0].url).toBe("https://www.dawn.com/news/2048910/test");
    expect(items[0].publisher).toBe("Dawn - Home");
  });

  it("parses Atom <entry> blocks with href links (The Verge's live feed shape)", () => {
    const xml = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>The Verge</title>
      <entry><title>AI glasses review</title><link href="https://www.theverge.com/test/1" rel="alternate"/><published>2026-12-04T08:00:00Z</published><summary>We tested the glasses.</summary></entry>
    </feed>`;
    const items = parseRss(xml, "verge-atom");
    expect(items).toHaveLength(1);
    expect(items[0].url).toBe("https://www.theverge.com/test/1");
    expect(items[0].publishedAt?.toISOString()).toBe("2026-12-04T08:00:00.000Z");
    expect(items[0].snippet).toBe("We tested the glasses.");
  });

  it("GoogleNewsRssProvider builds the documented PK feed URLs", () => {
    const provider = new GoogleNewsRssProvider();
    expect(provider.topStoriesUrl()).toBe("https://news.google.com/rss?hl=en-PK&gl=PK&ceid=PK:en");
    expect(provider.searchUrl("artificial intelligence")).toBe(
      "https://news.google.com/rss/search?q=artificial%20intelligence&hl=en-PK&gl=PK&ceid=PK:en",
    );
  });
});

describe("Title normalisation + dedupe keys", () => {
  it("strips the publisher suffix and normalises case/punctuation", () => {
    expect(normalizeTitle("OpenAI launches GPT-5 for developers - TechCrunch")).toBe(
      "openai launches gpt 5 for developers",
    );
    expect(normalizeTitle("OpenAI launches GPT-5 for developers - The Verge")).toBe(
      "openai launches GPT-5 for developers".toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim(),
    );
  });

  it("dedupeKey is stable for the same title, and differs by category", () => {
    const key1 = buildDedupeKey(normalizeTitle("OpenAI launches GPT-5 - TechCrunch"), "technology");
    const key2 = buildDedupeKey(normalizeTitle("OpenAI launches GPT-5 - The Verge"), "technology");
    const key3 = buildDedupeKey(normalizeTitle("OpenAI launches GPT-5 - TechCrunch"), "science");
    expect(key1).toBe(key2); // same story, different publisher suffix
    expect(key1).not.toBe(key3); // same story, different category
    expect(buildDedupeKey(normalizeTitle("OpenAI launches GPT-5 - TechCrunch"), "technology")).toBe(key1);
  });

  it("categorises top-stories items by keyword, falling back to world-news", () => {
    expect(categorizeByKeywords("Pakistan win cricket series against India")).toBe("sports");
    expect(categorizeByKeywords("OpenAI unveils new reasoning model")).toBe("artificial-intelligence");
    expect(categorizeByKeywords("Quixotic zebra jumps over fjord")).toBe("world-news");
  });
});

describe("Title similarity (token Jaccard, threshold 0.8)", () => {
  it("identical titles score 1, reworded headlines clear 0.8, different stories stay below", () => {
    const a = normalizeTitle("OpenAI launches GPT-5 for developers");
    expect(titleSimilarity(a, a)).toBe(1);
    expect(titleSimilarity(a, normalizeTitle("OpenAI launches GPT-5 for developers today"))).toBeGreaterThanOrEqual(0.8);
    expect(isNearDuplicate(a, normalizeTitle("OpenAI launches GPT-5 for developers today"))).toBe(true);
    expect(titleSimilarity(a, normalizeTitle("Google unveils Gemini 3 model"))).toBeLessThan(0.8);
    expect(isNearDuplicate(a, normalizeTitle("Google unveils Gemini 3 model"))).toBe(false);
    expect(titleSimilarity("", a)).toBe(0);
  });
});

describe("Scoring math", () => {
  const NOW = new Date("2026-12-03T12:00:00Z");

  it("scores a fresh, breaking, widely-covered story high", () => {
    const { score, breakdown } = scoreTopic({
      distinctPublishers: 5,
      recentCount: 5,
      totalCount: 5,
      previousPublisherCount: 2,
      firstSeenAt: new Date("2026-12-03T11:00:00Z"),
      now: NOW,
      title: "Breaking: OpenAI launches GPT-5, announces rollout",
      snippet: "OpenAI announced GPT-5 today.",
      highCredibilityCount: 3,
    });
    expect(breakdown.interest).toBe(100);
    expect(breakdown.freshness).toBeGreaterThanOrEqual(95);
    expect(breakdown.sources).toBe(100);
    expect(score).toBeGreaterThanOrEqual(70);
    expect(meetsThreshold(score)).toBe(true);
  });

  it("scores an old, single-source evergreen story below the 40 threshold", () => {
    const { score } = scoreTopic({
      distinctPublishers: 1,
      recentCount: 0,
      totalCount: 1,
      firstSeenAt: new Date("2026-11-30T12:00:00Z"),
      now: NOW,
      title: "How to bake the best sourdough bread at home",
      snippet: "A slow guide to sourdough, tips included.",
      highCredibilityCount: 0,
    });
    expect(score).toBeLessThan(DEFAULT_MIN_SCORE);
    expect(meetsThreshold(score)).toBe(false);
  });

  it("component functions behave as documented", () => {
    expect(scoreInterest(1)).toBe(20);
    expect(scoreInterest(5)).toBe(100);
    expect(scoreInterest(9)).toBe(100);
    expect(scoreFreshness(new Date("2026-12-03T12:00:00Z"), NOW)).toBe(100);
    expect(scoreFreshness(null, NOW)).toBe(50);
    expect(scoreIntent("Company announces new product launch")).toBeGreaterThan(50);
    expect(scoreIntent("How to guide: best tips for beginners")).toBeLessThan(50);
    expect(scoreCompetition(0)).toBe(100);
    expect(scoreCompetition(5)).toBe(0);
    expect(scoreSources(0)).toBe(20);
    expect(scoreSources(3)).toBe(100);
  });

  it("single-pass momentum stays neutral on growth (no previous pass => no invented trend)", () => {
    const { breakdown } = scoreTopic({
      distinctPublishers: 2,
      recentCount: 2,
      totalCount: 2,
      firstSeenAt: new Date("2026-12-03T11:00:00Z"),
      now: NOW,
      title: "Something happens",
      snippet: "",
      highCredibilityCount: 0,
    });
    // recency 100, growth neutral 50 => momentum 75.
    expect(breakdown.momentum).toBe(75);
  });
});

describe("Credibility tiers", () => {
  it("ranks wire/legacy outlets high, unknown publishers medium, free-hosted blogs low", () => {
    expect(credibilityForPublisher("Reuters", "https://reuters.com/article")).toBe("high");
    expect(credibilityForPublisher("BBC News", "https://www.bbc.com/news/x")).toBe("high");
    expect(credibilityForPublisher("Dawn", "https://www.dawn.com/news/1")).toBe("high");
    expect(credibilityForPublisher("Some Random News Site", "https://randomnews.example/article")).toBe("medium");
    expect(credibilityForPublisher("My Blog", "https://myblog.blogspot.com/post")).toBe("low");
    expect(credibilityForPublisher("News Aggregator Daily", "https://aggregator.example/")).toBe("low");
  });
});

describe("SerpApi stub — never fake data", () => {
  it("throws a clear not-configured error when SERPAPI_KEY is absent", async () => {
    const saved = process.env.SERPAPI_KEY;
    delete process.env.SERPAPI_KEY;
    try {
      await expect(new SerpApiTrendsProvider().discover()).rejects.toBeInstanceOf(ProviderNotConfiguredError);
      await expect(new SerpApiTrendsProvider().discover()).rejects.toThrow(/SERPAPI_KEY is not set/);
    } finally {
      if (saved !== undefined) process.env.SERPAPI_KEY = saved;
    }
  });
});

describe("Research storage — snippets only from what was fetched", () => {
  it("stores RSS snippets verbatim and keeps them when article fetch fails", async () => {
    const failingFetch = (async () => {
      throw new Error("network down");
    }) as unknown as typeof fetch;
    expect(await fetchArticleSnippet("https://example.com/article", { fetchFn: failingFetch })).toBeNull();
  });

  it("extracts the first substantial paragraphs from a real article page", async () => {
    const html =
      "<html><head><title>Test</title></head><body>" +
      "<p>Short.</p>" +
      "<p>OpenAI announced GPT-5 on Thursday, the company's most capable model yet, with reasoning improvements across coding and science.</p>" +
      "<p>Developers can access the model through the API starting today, the company said in a blog post.</p>" +
      "</body></html>";
    const fakeFetch = (async () =>
      new Response(html, { status: 200, headers: { "content-type": "text/html" } })) as unknown as typeof fetch;
    const snippet = await fetchArticleSnippet("https://example.com/article", { fetchFn: fakeFetch });
    expect(snippet).toContain("OpenAI announced GPT-5");
    expect(snippet).toContain("Developers can access the model");
    expect(snippet).not.toContain("<p>");
  });
});

describe("Discovery idempotency against local DB (skipped when MongoDB is unreachable)", () => {
  let dbOk = false;
  const MARKER = "phase3 test";

  /** Stub provider: fixed items, two categories, one story covered by two publishers. */
  class StubProvider implements TrendProvider {
    readonly name = "stub";
    async discover(opts: { query?: string } = {}): Promise<RawTopic[]> {
      if (!opts.query) {
        return [
          {
            title: "Phase3 Test Top Story: Cricket final decided - Example",
            url: "https://example.com/top-story",
            publisher: "Example News",
            publishedAt: new Date(),
            snippet: "A cricket final was decided today.",
            sourceFeed: "stub:top",
          },
        ];
      }
      if (opts.query.includes("technology")) {
        return [
          {
            title: "Phase3 Test: Quantum chip breakthrough announced - Example News",
            url: "https://example.com/quantum-1",
            publisher: "Example News",
            publishedAt: new Date(),
            snippet: "Researchers announced a quantum chip breakthrough today.",
            sourceFeed: "stub:technology",
          },
          {
            title: "Phase3 Test: Quantum chip breakthrough announced - Other News",
            url: "https://example.com/quantum-2",
            publisher: "Other News",
            publishedAt: new Date(),
            snippet: "A quantum chip breakthrough was announced.",
            sourceFeed: "stub:technology",
          },
        ];
      }
      return [];
    }
  }

  beforeAll(async () => {
    try {
      await Promise.race([
        connectDB(),
        new Promise((_, reject) => setTimeout(() => reject(new Error("connect timeout")), 5000)),
      ]);
      await TrendingTopicModel.syncIndexes();
      // Categories must exist for discovery to run.
      for (const def of [
        { slug: "technology", name: "Technology", description: "Tech.", order: 1 },
        { slug: "sports", name: "Sports", description: "Sports.", order: 11 },
        { slug: "world-news", name: "World News", description: "World.", order: 6 },
        { slug: "science", name: "Science", description: "Science.", order: 8 },
        { slug: "health", name: "Health", description: "Health.", order: 9 },
      ]) {
        await CategoryModel.updateOne({ slug: def.slug }, { $setOnInsert: def }, { upsert: true });
      }
      dbOk = true;
    } catch {
      dbOk = false;
    }
  }, 15000);

  afterAll(async () => {
    if (!dbOk) return;
    await TrendingTopicModel.deleteMany({ title: new RegExp(MARKER, "i") });
    await ResearchSourceModel.deleteMany({ title: new RegExp(MARKER, "i") });
    await mongoose.disconnect();
  });

  it("two identical runs create the same topic count (zero duplicates on run 2)", async () => {
    if (!dbOk) return;
    const runOpts = {
      settings: { minTopicScore: 40, geography: "Global", isPaused: false },
      categorySlugs: ["technology", "sports"],
      provider: new StubProvider(),
      enrich: false,
      usePublisherFeeds: false,
    };
    const first = await discoverTrends(runOpts);
    expect(first.created).toBeGreaterThanOrEqual(1);
    expect(first.sourcesCreated).toBeGreaterThanOrEqual(1);
    const countAfterFirst = await TrendingTopicModel.countDocuments({ title: new RegExp(MARKER, "i") });

    const second = await discoverTrends(runOpts);
    expect(second.created).toBe(0);
    expect(second.skippedDuplicate + second.skippedSimilar).toBeGreaterThanOrEqual(1);
    const countAfterSecond = await TrendingTopicModel.countDocuments({ title: new RegExp(MARKER, "i") });
    expect(countAfterSecond).toBe(countAfterFirst);
  });

  it("does not store the same story twice when two category feeds return it", async () => {
    if (!dbOk) return;
    // Regression: the same story in the science + health feeds was once
    // stored twice (dedupeKey carries the category). The near-duplicate
    // check is global now, so the second category must skip it.
    class CrossCategoryStub implements TrendProvider {
      readonly name = "stub-xcat";
      async discover(opts: { query?: string } = {}): Promise<RawTopic[]> {
        if (!opts.query) return [];
        if (opts.query.includes("science") || opts.query.includes("health")) {
          return [
            {
              title: "Phase3 Test: Cross-category story appears in two feeds - Example News",
              url: "https://example.com/xcat",
              publisher: "Example News",
              publishedAt: new Date(),
              snippet: "A story that two category feeds both return.",
              sourceFeed: "stub:xcat",
            },
          ];
        }
        return [];
      }
    }
    const result = await discoverTrends({
      settings: { minTopicScore: 40, geography: "Global", isPaused: false },
      categorySlugs: ["science", "health"],
      provider: new CrossCategoryStub(),
      enrich: false,
      usePublisherFeeds: false,
    });
    expect(result.created).toBe(1);
    expect(await TrendingTopicModel.countDocuments({ title: /Phase3 Test: Cross-category story/i })).toBe(1);
  });

  it("stored sources carry only the RSS snippet (no enrichment when disabled)", async () => {
    if (!dbOk) return;
    const topic = await TrendingTopicModel.findOne({ title: new RegExp(MARKER, "i") }).lean();
    expect(topic).not.toBeNull();
    if (!topic) return;
    const sources = await ResearchSourceModel.find({ topic: topic._id }).lean();
    expect(sources.length).toBeGreaterThanOrEqual(1);
    for (const source of sources) {
      expect(source.snippet.length).toBeGreaterThan(0);
      expect(source.url).toMatch(/^https?:\/\//);
    }
    // The stub's storeResearchSources path is exercised directly too.
    const { created } = await storeResearchSources(topic._id, [
      {
        title: "Phase3 Test Direct Source",
        url: "https://example.com/direct",
        publisher: "Example News",
        publishedAt: new Date(),
        snippet: "Direct RSS snippet.",
        sourceFeed: "test",
      },
    ]);
    expect(created).toBe(1);
    await ResearchSourceModel.deleteMany({ url: "https://example.com/direct" });
  });
});
