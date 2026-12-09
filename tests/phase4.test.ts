/**
 * Phase 4 tests: generation research extraction, intent classification +
 * outline building, SEO metadata, Openverse image picking, QA checks
 * (pass + fail cases), the quality gate, OpenAI-absent behaviour, and
 * pipeline idempotency against the local DB.
 *
 * DB tests connect to the local `news` DB and delete everything they
 * create (all test records carry a "phase4-test" marker). If no MongoDB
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
import { ArticleModel } from "@/models/Article";
import { GenerationLogModel } from "@/models/GenerationLog";
import {
  extractArticleText,
  sentencesToClaims,
  isGoogleNewsUrl,
  researchTopicSources,
} from "@/lib/generation/research";
import type { FactNote } from "@/lib/generation/research";
import { classifyIntent, buildOutline } from "@/lib/generation/outline";
import { generateArticle, AI_NOT_CONFIGURED_MESSAGE } from "@/lib/generation/generate";
import type { GenerateInput } from "@/lib/generation/generate";
import { buildGenerationSeo, validateGenerationSeo } from "@/lib/generation/seo";
import { searchOpenverse, pickFeaturedImage } from "@/lib/generation/images";
import { runQa, qualityGateAllows, computeQualityScore } from "@/lib/generation/qa";
import type { QaInput } from "@/lib/generation/qa";
import { runGeneration, buildImageQueries } from "@/lib/generation/pipeline";

const ARTICLE_HTML = `<!doctype html><html><head><title>OpenAI launches GPT-5 for developers - TechCrunch</title>
<script>var x = 1; this is tracking code that must never appear in the facts.</script>
<style>.ad { display: none; }</style></head><body>
<nav>Home | Tech | Subscribe to our newsletter today</nav>
<article>
<p>OpenAI announced GPT-5 on December 3, 2026, saying the new model reasons faster than GPT-4 and costs 20 percent less per token for developers building production apps.</p>
<p>The company said GPT-5 is available now through its API, with wider rollout to ChatGPT users expected next week, according to the announcement.</p>
<p>Developers welcomed the launch, noting that early tests showed stronger performance on coding tasks, though some warned that independent benchmarks are still missing.</p>
</article>
<footer>Copyright 2026. All rights reserved.</footer>
</body></html>`;

const NOTES: FactNote[] = [
  {
    claim: "OpenAI announced GPT-5 on December 3, 2026, saying the new model reasons faster than GPT-4 and costs 20 percent less per token for developers building production apps.",
    sourceUrl: "https://example.com/techcrunch-gpt5",
    publisher: "TechCrunch",
  },
  {
    claim: "The company said GPT-5 is available now through its API, with wider rollout to ChatGPT users expected next week, according to the announcement.",
    sourceUrl: "https://example.com/verge-gpt5",
    publisher: "The Verge",
  },
];

function stubFetchFactory(html: string) {
  return (async (url: unknown, init?: { method?: string }) => {
    if (init?.method === "HEAD") return new Response(null, { status: 200 });
    const u = String(url);
    if (u.includes("api.openverse.org")) {
      return new Response(JSON.stringify({ results: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(html, { status: 200, headers: { "Content-Type": "text/html" } });
  }) as unknown as typeof fetch;
}

const GOOD_CONTENT = [
  "OpenAI announced GPT-5 on December 3, 2026, saying the new model reasons faster than GPT-4 and costs 20 percent less per token for developers building production apps.",
  "The launch answers a direct question from developers who have waited months for a faster model that keeps costs down while handling longer coding tasks in production.",
  "",
  "## What was announced",
  "",
  "OpenAI said GPT-5 is available now through its API, with wider rollout to ChatGPT users expected next week, according to the announcement.",
  "The model builds on the previous generation with stronger reasoning, longer context handling, and lower latency for interactive tools and coding assistants.",
  "Developers who tested early builds reported smoother multi-step work, though the company has not published a full independent benchmark set yet.",
  "",
  "## What it can do",
  "",
  "The new model handles coding, writing, and analysis tasks with fewer errors, and it keeps track of longer conversations without losing the thread of the work.",
  "Pricing is lower per token than the previous model, which matters for teams running large volumes of requests every day in production systems.",
  "Early users noted better results on math and planning tasks, while cautioning that real-world testing across many domains is still under way.",
  "",
  "## Why it matters",
  "",
  "A faster and cheaper model changes what small teams can build, because heavy reasoning work no longer needs the largest and most expensive setup.",
  "Competitors will now have to answer with their own updates, and users can expect a round of price and capability changes across the market.",
  "For readers, the practical effect is simple: tools built on this model should respond faster and cost less to run, starting with the API rollout.",
].join("\n");

function goodQaInput(overrides: Partial<QaInput> = {}): QaInput {
  return {
    title: "OpenAI launches GPT-5 for developers",
    slug: "openai-launches-gpt-5-for-developers",
    excerpt:
      "OpenAI announced GPT-5 on December 3, 2026, with faster reasoning and lower prices for developers using the API.",
    content: GOOD_CONTENT,
    seoTitle: "OpenAI Launches GPT-5 for Developers",
    seoDescription:
      "OpenAI announced GPT-5 on December 3, 2026, with faster reasoning and lower prices for developers using the API.",
    keywords: ["GPT-5", "OpenAI", "AI model"],
    featuredImageUrl: "https://images.example.com/chip.jpg",
    sources: [
      { url: "https://example.com/techcrunch-gpt5", title: "GPT-5 launch", publisher: "TechCrunch", credibility: "high" },
      { url: "https://example.com/verge-gpt5", title: "GPT-5 launch", publisher: "The Verge", credibility: "high" },
    ],
    references: [
      { url: "https://example.com/techcrunch-gpt5", title: "GPT-5 launch", publisher: "TechCrunch" },
      { url: "https://example.com/verge-gpt5", title: "GPT-5 launch", publisher: "The Verge" },
    ],
    checkLinks: false,
    ...overrides,
  };
}

describe("generation research extraction", () => {
  it("strips scripts/nav/footer and keeps article paragraphs", () => {
    const page = extractArticleText(ARTICLE_HTML);
    expect(page).not.toBeNull();
    expect(page!.title).toContain("GPT-5");
    expect(page!.text).not.toContain("tracking code");
    expect(page!.text).not.toContain("Subscribe");
    expect(page!.paragraphs.length).toBe(3);
    expect(page!.text).toContain("December 3, 2026");
  });

  it("returns null when no usable paragraphs survive", () => {
    expect(extractArticleText("<html><head><title>Empty</title></head><body><p>Hi.</p></body></html>")).toBeNull();
  });

  it("splits paragraphs into sentence claims", () => {
    const claims = sentencesToClaims(
      "Short. OpenAI announced GPT-5 on December 3, 2026, saying the new model reasons faster than GPT-4 for developers.",
    );
    expect(claims.length).toBe(1);
    expect(claims[0]).toContain("GPT-5");
  });

  it("identifies Google News redirect links", () => {
    expect(isGoogleNewsUrl("https://news.google.com/rss/articles/CBMiTest1")).toBe(true);
    expect(isGoogleNewsUrl("https://techcrunch.com/2026/12/03/gpt-5/")).toBe(false);
  });

  it("skips Google News links and reports insufficient research below 2 sources", async () => {
    const fetchFn = stubFetchFactory(ARTICLE_HTML);
    const ok = await researchTopicSources(new mongoose.Types.ObjectId(), {
      fetchFn,
      sources: [
        { url: "https://example.com/techcrunch-gpt5", title: "t", publisher: "TechCrunch", credibility: "high" },
        { url: "https://news.google.com/rss/articles/CBMiTest1", title: "t", publisher: "TechCrunch", credibility: "high" },
        { url: "https://example.com/verge-gpt5", title: "t", publisher: "The Verge", credibility: "high" },
      ],
    });
    expect(ok.fetched).toBe(2);
    expect(ok.skipped).toBe(1);
    expect(ok.insufficient).toBe(false);
    expect(ok.notes.length).toBeGreaterThan(0);
    expect(ok.notes.every((n) => n.claim.length >= 40)).toBe(true);

    const thin = await researchTopicSources(new mongoose.Types.ObjectId(), {
      fetchFn,
      sources: [
        { url: "https://example.com/techcrunch-gpt5", title: "t", publisher: "TechCrunch", credibility: "high" },
        { url: "https://news.google.com/rss/articles/CBMiTest1", title: "t", publisher: "TechCrunch", credibility: "high" },
      ],
    });
    expect(thin.fetched).toBe(1);
    expect(thin.insufficient).toBe(true);
  });
});

describe("intent classification + outline", () => {
  it.each([
    ["Bitcoin surges past $100,000 as ETF inflows rise", ["bitcoin"], "crypto"],
    ["Stock market falls as inflation data disappoints", ["inflation"], "finance"],
    ["Government announces new data protection bill", ["parliament"], "government-announcement"],
    ["OpenAI launches GPT-5 for developers", ["openai"], "ai-development"],
    ["What is quantum computing, explained", ["quantum"], "explainer"],
    ["iPhone 17 launches with a new camera system", ["apple"], "product-launch"],
    ["Earthquake hits the region, rescue teams deployed", ["earthquake"], "breaking-news"],
    ["Chip shortage eases for car makers", ["semiconductor"], "tech-update"],
  ])("classifies %s as %s", (title, keywords, intent) => {
    expect(classifyIntent(title, keywords, []).intent).toBe(intent);
  });

  it("builds an outline whose sections all carry researched facts", () => {
    const outline = buildOutline("ai-development", "OpenAI launches GPT-5", NOTES);
    expect(outline.intent).toBe("ai-development");
    expect(outline.sections.length).toBeGreaterThanOrEqual(2);
    for (const section of outline.sections) {
      expect(section.keyFacts.length).toBeGreaterThan(0);
      expect(section.need.length).toBeGreaterThan(0);
    }
    // Every note is used somewhere, none invented.
    const used = outline.sections.flatMap((s) => s.keyFacts.map((f) => f.claim));
    expect(used.sort()).toEqual(NOTES.map((n) => n.claim).sort());
  });
});

describe("generation SEO metadata", () => {
  it("truncates the SEO title to 60 chars and the description to 160", () => {
    const meta = buildGenerationSeo({
      title: "OpenAI launches GPT-5 for developers with faster reasoning and much lower prices than before",
      excerpt: "OpenAI announced GPT-5 on December 3, 2026, with faster reasoning and lower prices for developers using the API.",
      content: GOOD_CONTENT,
      topicTitle: "OpenAI launches GPT-5",
      keywords: ["GPT-5", "OpenAI"],
    });
    expect(meta.seoTitle.length).toBeLessThanOrEqual(60);
    expect(meta.metaDescription.length).toBeLessThanOrEqual(160);
    expect(meta.slug).toBeTruthy();
    expect(meta.slug).toMatch(/^[a-z0-9-]+$/);
    expect(meta.primaryKeyword).toBe("GPT-5");
    expect(meta.secondaryKeywords).toContain("OpenAI");
    expect(validateGenerationSeo(meta).ok).toBe(true);
    expect((meta.jsonLd["@type"] as string) ?? "").toBe("NewsArticle");
    expect(meta.jsonLd.image).toBeUndefined(); // no image => no image claim
    expect(meta.twitter.card).toBe("summary");
  });

  it("flags an over-long title and missing keywords", () => {
    const meta = buildGenerationSeo({
      title: "Short title",
      excerpt: "x".repeat(80),
      content: GOOD_CONTENT,
      topicTitle: "Short title",
      keywords: ["GPT-5"],
    });
    const bad = { ...meta, seoTitle: "x".repeat(70), secondaryKeywords: [] };
    const result = validateGenerationSeo(bad);
    expect(result.ok).toBe(false);
    expect(result.issues.some((i) => i.includes("60"))).toBe(true);
  });
});

describe("Openverse image picking (stubbed fetch)", () => {
  const openverseFetch = (async (url: unknown, init?: { method?: string }) => {
    if (init?.method === "HEAD" || init?.method === "GET") {
      return new Response(null, { status: 200 });
    }
    return new Response(
      JSON.stringify({
        results: [
          {
            url: "https://images.example.com/chip.jpg",
            title: "AI computer chips on a circuit board",
            creator: "Jane Doe",
            license: "by",
            license_url: "https://creativecommons.org/licenses/by/4.0/",
            foreign_landing_url: "https://example.com/photo",
          },
          {
            url: "https://images.example.com/bike.jpg",
            title: "A red bicycle in the park",
            creator: "John Smith",
            license: "by",
            license_url: "https://creativecommons.org/licenses/by/4.0/",
            foreign_landing_url: "https://example.com/bike",
          },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }) as unknown as typeof fetch;

  it("picks a relevant CC-licensed image with attribution", async () => {
    const results = await searchOpenverse("ai chips", { fetchFn: openverseFetch });
    expect(results.length).toBe(2);
    const pick = await pickFeaturedImage(["ai chips"], { fetchFn: openverseFetch });
    expect(pick.image).not.toBeNull();
    expect(pick.image!.url).toContain("chip.jpg");
    expect(pick.image!.attribution).toContain("Jane Doe");
    expect(pick.image!.attribution).toContain("BY");
  });

  it("returns no image (honestly) when nothing is relevant", async () => {
    const emptyFetch = (async (url: unknown, init?: { method?: string }) => {
      if (init?.method) return new Response(null, { status: 200 });
      return new Response(JSON.stringify({ results: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as unknown as typeof fetch;
    const pick = await pickFeaturedImage(["ai chips"], { fetchFn: emptyFetch });
    expect(pick.image).toBeNull();
    expect(pick.note).toMatch(/no .* image found/i);
  });
});

describe("image query building (pipeline)", () => {
  it("adds subject + product keyword-pair fallbacks after the phrase queries", () => {
    const queries = buildImageQueries(
      ["google", "launches", "gemini", "live", "translate"],
      "Google launches Gemini 4 Live and Gemini 4 Live Translate with faster voice responses",
    );
    expect(queries[0]).toBe("google launches gemini");
    expect(queries[1]).toBe("Google launches Gemini 4 Live");
    // The short brand query is what actually finds product images on Openverse.
    expect(queries).toContain("google gemini");
    expect(queries).toContain("google launches");
    expect(new Set(queries).size).toBe(queries.length);
  });

  it("returns only the phrase queries when fewer than 2 keywords exist", () => {
    const queries = buildImageQueries(["gemini"], "Gemini Live is faster now");
    expect(queries).toEqual(["gemini", "Gemini Live is faster now"]);
  });
});

describe("QA checks", () => {
  it("passes a well-formed draft (score >= 70, gate allows)", async () => {
    const report = await runQa(goodQaInput());
    expect(report.score).toBeGreaterThanOrEqual(70);
    expect(qualityGateAllows(report, 70).allowed).toBe(true);
    expect(report.checks.find((c) => c.id === "references")?.pass).toBe(true);
    expect(report.checks.find((c) => c.id === "heading-structure")?.pass).toBe(true);
  });

  it("refuses publication when there is no featured image (blocking check)", async () => {
    const report = await runQa(goodQaInput({ featuredImageUrl: null }));
    const image = report.checks.find((c) => c.id === "image-availability")!;
    expect(image.pass).toBe(false);
    expect(image.blocking).toBe(true);
    expect(image.score).toBe(0);
    expect(qualityGateAllows(report, 70).allowed).toBe(false);
  });

  it("fails a broken featured image URL as a blocking check", async () => {
    const failFetch = (async (url: unknown, init?: { method?: string }) => {
      if (init?.method === "HEAD") return new Response(null, { status: 404 });
      return new Response(null, { status: 404 });
    }) as unknown as typeof fetch;
    const report = await runQa(
      goodQaInput({ featuredImageUrl: "https://images.example.com/missing.jpg", fetchFn: failFetch, checkLinks: true }),
    );
    const image = report.checks.find((c) => c.id === "image-availability")!;
    expect(image.pass).toBe(false);
    expect(image.blocking).toBe(true);
    expect(qualityGateAllows(report, 70).allowed).toBe(false);
  });

  it("refuses a weak draft: thin content, no H2s, no references (score < 70)", async () => {
    const report = await runQa(
      goodQaInput({
        content: "AI chips are important. They are fast. Everyone wants them.",
        excerpt: "Short.",
        seoTitle: "AI chips are very important for the future of computing today",
        seoDescription: "Short.",
        keywords: [],
        sources: [],
        references: [],
      }),
    );
    expect(report.score).toBeLessThan(70);
    expect(qualityGateAllows(report, 70).allowed).toBe(false);
    expect(report.checks.find((c) => c.id === "references")?.score).toBe(0);
    expect(report.checks.find((c) => c.id === "heading-structure")?.score).toBeLessThan(70);
  });

  it("fails placeholder text as a blocking check", async () => {
    const report = await runQa(goodQaInput({ content: `${GOOD_CONTENT}\n\nLorem ipsum dolor sit amet TODO.` }));
    const grammar = report.checks.find((c) => c.id === "grammar")!;
    expect(grammar.blocking).toBe(true);
    expect(grammar.pass).toBe(false);
    expect(qualityGateAllows(report, 70).allowed).toBe(false);
  });

  it("fails a low-credibility cited source as a blocking check", async () => {
    const report = await runQa(
      goodQaInput({
        sources: [
          { url: "https://example.com/techcrunch-gpt5", title: "t", publisher: "TechCrunch", credibility: "high" },
          { url: "https://spam.example.com/x", title: "t", publisher: "Random Blog", credibility: "low" },
        ],
      }),
    );
    const credibility = report.checks.find((c) => c.id === "source-credibility")!;
    expect(credibility.blocking).toBe(true);
    expect(credibility.pass).toBe(false);
    expect(qualityGateAllows(report, 70).allowed).toBe(false);
  });

  it("flags figures/quotes that do not trace to research notes", async () => {
    const withNotes = goodQaInput({ notes: NOTES });
    const bad = await runQa(
      goodQaInput({
        notes: NOTES,
        content: `${GOOD_CONTENT}\n\nThe price rose 12% in March 2026, and one executive said "this changes everything forever".`,
      }),
    );
    const factual = bad.checks.find((c) => c.id === "factual-consistency")!;
    expect(factual.pass).toBe(false);
    expect(factual.issues.length).toBeGreaterThan(0);
    // An invented quote is blocking; a traced article passes the check.
    expect(factual.blocking).toBe(true);
    const good = await runQa(withNotes);
    expect(good.checks.find((c) => c.id === "factual-consistency")?.pass).toBe(true);
  });

  it("fails a near-duplicate of a published article as a blocking check", async () => {
    const report = await runQa(goodQaInput({ existingArticles: [{ title: "OpenAI launches GPT-5 for developers", content: GOOD_CONTENT }] }));
    const dup = report.checks.find((c) => c.id === "duplicate")!;
    expect(dup.blocking).toBe(true);
    expect(dup.pass).toBe(false);
    expect(qualityGateAllows(report, 70).allowed).toBe(false);
  });

  it("fails a body H1 and skipped heading levels", async () => {
    const report = await runQa(
      goodQaInput({ content: "# A second H1\n\nSome text here to fill the body.\n\n#### Skipped to H4\n\nMore text." }),
    );
    expect(report.checks.find((c) => c.id === "heading-structure")?.pass).toBe(false);
  });

  it("renormalises weights when a check is skipped", () => {
    const checks = [
      { id: "seo", name: "s", pass: true, blocking: false, score: 100, detail: "", issues: [] },
      { id: "factual-consistency", name: "f", pass: true, blocking: false, score: 100, detail: "", issues: [], skipped: true },
    ];
    expect(computeQualityScore(checks)).toBe(100);
  });
});

describe("OpenAI-absent behaviour", () => {
  it("returns ai_not_configured and generates no article text", async () => {
    const input: GenerateInput = {
      topicTitle: "OpenAI launches GPT-5",
      keywords: ["GPT-5"],
      categoryName: "Technology",
      outline: buildOutline("ai-development", "OpenAI launches GPT-5", NOTES),
      notes: NOTES,
      model: "gpt-4o-mini",
    };
    const result = await generateArticle(input, { apiKey: "" });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("ai_not_configured");
      expect(result.message).toBe(AI_NOT_CONFIGURED_MESSAGE);
    }
  });

  it("parses a stubbed OpenAI JSON response", async () => {
    const client = {
      chat: {
        completions: {
          create: async () => ({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    title: "OpenAI launches GPT-5 for developers",
                    excerpt: "GPT-5 is here with faster reasoning.",
                    content: "## What was announced\n\nOpenAI announced GPT-5.",
                  }),
                },
              },
            ],
          }),
        },
      },
    };
    const result = await generateArticle(
      {
        topicTitle: "OpenAI launches GPT-5",
        keywords: ["GPT-5"],
        categoryName: "Technology",
        outline: buildOutline("ai-development", "OpenAI launches GPT-5", NOTES),
        notes: NOTES,
        model: "gpt-4o-mini",
      },
      { client: client as never },
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.article.title).toContain("GPT-5");
  });
});

describe("pipeline idempotency + ai_not_configured (local DB)", () => {
  let dbAvailable = false;
  let categoryId: mongoose.Types.ObjectId;
  let topicId: mongoose.Types.ObjectId;

  beforeAll(async () => {
    try {
      await connectDB();
      await ArticleModel.syncIndexes();
      dbAvailable = true;
    } catch {
      dbAvailable = false;
      return;
    }
    const category = await CategoryModel.create({
      name: "Phase4 Test",
      slug: "phase4-test-category",
      description: "Test category for Phase 4 pipeline tests.",
      order: 99,
      isActive: true,
    });
    categoryId = category._id as mongoose.Types.ObjectId;
    const topic = await TrendingTopicModel.create({
      title: "phase4-test OpenAI launches GPT-5 for developers",
      keywords: ["GPT-5", "OpenAI"],
      source: "TechCrunch",
      sourceUrl: "https://example.com/techcrunch-gpt5",
      score: 55,
      status: "approved",
      category: categoryId,
      dedupeKey: "phase4-test-gpt5::technology::test",
      notes: "phase4-test",
    });
    topicId = topic._id as mongoose.Types.ObjectId;
    await ResearchSourceModel.create([
      {
        topic: topicId,
        url: "https://example.com/techcrunch-gpt5",
        title: "OpenAI launches GPT-5",
        publisher: "TechCrunch",
        credibility: "high",
        snippet: "OpenAI announced GPT-5.",
      },
      {
        topic: topicId,
        url: "https://example.com/verge-gpt5",
        title: "OpenAI launches GPT-5",
        publisher: "The Verge",
        credibility: "high",
        snippet: "GPT-5 is available now.",
      },
      {
        topic: topicId,
        url: "https://news.google.com/rss/articles/CBMiTest1",
        title: "OpenAI launches GPT-5",
        publisher: "TechCrunch",
        credibility: "high",
        snippet: "Redirect link, must be skipped.",
      },
    ]);
  });

  afterAll(async () => {
    if (!dbAvailable) return;
    await ArticleModel.deleteMany({ title: /phase4-test/i });
    await GenerationLogModel.deleteMany({ "checks.research": { $exists: true } });
    await ResearchSourceModel.deleteMany({ topic: topicId });
    await TrendingTopicModel.deleteMany({ dedupeKey: /phase4-test/ });
    await CategoryModel.deleteMany({ slug: "phase4-test-category" });
    await mongoose.disconnect();
  });

  const stubGenerate = async () => ({
    ok: true as const,
    article: {
      title: "phase4-test OpenAI launches GPT-5 for developers",
      excerpt:
        "OpenAI announced GPT-5 on December 3, 2026, with faster reasoning and lower prices for developers using the API.",
      content: GOOD_CONTENT,
    },
    model: "gpt-4o-mini",
  });

  it("two runs create exactly one draft article (idempotent)", async () => {
    if (!dbAvailable) return;
    const fetchFn = stubFetchFactory(ARTICLE_HTML);
    const first = await runGeneration(String(topicId), { fetchFn, imageFetchFn: fetchFn, generateFn: stubGenerate });
    expect(first.status).toBe("success");
    expect(first.articleStatus).toBe("draft"); // default settings: no auto-publish
    expect(first.articleId).toBeTruthy();
    const second = await runGeneration(String(topicId), { fetchFn, imageFetchFn: fetchFn, generateFn: stubGenerate });
    expect(second.status).toBe("success");
    expect(second.articleId).toBe(first.articleId);
    const count = await ArticleModel.countDocuments({ topic: topicId });
    expect(count).toBe(1);
  });

  it("ai_not_configured via the pipeline creates no article", async () => {
    if (!dbAvailable) return;
    const topic = await TrendingTopicModel.create({
      title: "phase4-test second topic for ai-not-configured",
      keywords: ["GPT-5"],
      source: "TechCrunch",
      sourceUrl: "https://example.com/techcrunch-gpt5",
      score: 55,
      status: "approved",
      category: categoryId,
      dedupeKey: "phase4-test-gpt5-nokey::technology::test",
      notes: "phase4-test",
    });
    await ResearchSourceModel.create([
      { topic: topic._id, url: "https://example.com/techcrunch-gpt5", title: "t", publisher: "TechCrunch", credibility: "high", snippet: "x" },
      { topic: topic._id, url: "https://example.com/verge-gpt5", title: "t", publisher: "The Verge", credibility: "high", snippet: "x" },
    ]);
    const outcome = await runGeneration(String(topic._id), {
      fetchFn: stubFetchFactory(ARTICLE_HTML),
      generateFn: async () => ({ ok: false as const, code: "ai_not_configured" as const, message: AI_NOT_CONFIGURED_MESSAGE }),
    });
    expect(outcome.status).toBe("ai_not_configured");
    expect(outcome.articleId).toBeNull();
    const count = await ArticleModel.countDocuments({ topic: topic._id });
    expect(count).toBe(0);
    await ResearchSourceModel.deleteMany({ topic: topic._id });
    await TrendingTopicModel.deleteOne({ _id: topic._id });
  });

  it("rate_limited via the pipeline creates no article and logs rate_limited", async () => {
    if (!dbAvailable) return;
    const topic = await TrendingTopicModel.create({
      title: "phase4-test third topic for rate-limited",
      keywords: ["GPT-5"],
      source: "TechCrunch",
      sourceUrl: "https://example.com/techcrunch-gpt5",
      score: 55,
      status: "approved",
      category: categoryId,
      dedupeKey: "phase4-test-gpt5-ratelimited::technology::test",
      notes: "phase4-test",
    });
    await ResearchSourceModel.create([
      { topic: topic._id, url: "https://example.com/techcrunch-gpt5", title: "t", publisher: "TechCrunch", credibility: "high", snippet: "x" },
      { topic: topic._id, url: "https://example.com/verge-gpt5", title: "t", publisher: "The Verge", credibility: "high", snippet: "x" },
    ]);
    const outcome = await runGeneration(String(topic._id), {
      fetchFn: stubFetchFactory(ARTICLE_HTML),
      generateFn: async () => ({
        ok: false as const,
        code: "rate_limited" as const,
        message: "Gemini rate limit hit (429) after retries with backoff — free-tier quota. Topic stays queued; retry later.",
      }),
    });
    expect(outcome.status).toBe("rate_limited");
    expect(outcome.articleId).toBeNull();
    const count = await ArticleModel.countDocuments({ topic: topic._id });
    expect(count).toBe(0);
    const log = await GenerationLogModel.findById(outcome.generationLogId).lean();
    expect(log?.status).toBe("rate_limited");
    expect(log?.error).toMatch(/rate limit/i);
    await ResearchSourceModel.deleteMany({ topic: topic._id });
    await TrendingTopicModel.deleteOne({ _id: topic._id });
    await GenerationLogModel.deleteOne({ _id: outcome.generationLogId });
  });
});
