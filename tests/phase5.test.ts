/**
 * Phase 5 tests: Google News redirect resolver (fixture-based), cron
 * auth, 429 retry + job backoff, daily-job idempotency, pause honored,
 * manual-approval honored (drafts only), shortfall reporting, queue
 * consumer publishing due items, and runner retry fields.
 *
 * DB tests connect to the local `news` DB and delete everything they
 * create (all test records carry a "phase5-test" marker or a 2099
 * idempotencyKey). If no MongoDB is reachable they are skipped, not
 * failed.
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
import { ArticleReferenceModel } from "@/models/ArticleReference";
import { GenerationLogModel } from "@/models/GenerationLog";
import { PublishingQueueModel } from "@/models/PublishingQueue";
import { ScheduledJobModel } from "@/models/ScheduledJob";
import { AutomationSettingsModel } from "@/models/AutomationSettings";
import { resolveRedirectUrl } from "@/lib/trends/resolve";
import { isCronAuthorized } from "@/lib/automation/cron-auth";
import { withRetryOn429, retryDelayMs, nextRetryAt } from "@/lib/retry";
import {
  dailyIdempotencyKey,
  getOrCreateDailyJob,
  selectDailyTopics,
  type DailySettings,
} from "@/lib/automation/daily";
import { runJob } from "@/lib/automation/runner";
import { consumeDueQueue } from "@/lib/automation/queue";

const MARKER = "phase5-test";
const TEST_DATE = (day: string) => new Date(`2099-01-${day}T00:00:00.000Z`);

const ARTICLE_HTML = `<!doctype html><html><head><title>OpenAI launches GPT-5 for developers - TechCrunch</title>
<script>var x = 1; this is tracking code that must never appear in the facts.</script>
</head><body><article>
<p>OpenAI announced GPT-5 on December 3, 2026, saying the new model reasons faster than GPT-4 and costs 20 percent less per token for developers building production apps.</p>
<p>The company said GPT-5 is available now through its API, with wider rollout to ChatGPT users expected next week, according to the announcement.</p>
<p>Developers welcomed the launch, noting that early tests showed stronger performance on coding tasks, though some warned that independent benchmarks are still missing.</p>
</article></body></html>`;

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

/** Stub fetch: HEAD -> 200, Openverse -> no results, everything else -> ARTICLE_HTML. */
function stubFetchFactory() {
  return (async (url: unknown, init?: { method?: string }) => {
    if (init?.method === "HEAD") return new Response(null, { status: 200 });
    const u = String(url);
    if (u.includes("api.openverse.org")) {
      return new Response(JSON.stringify({ results: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(ARTICLE_HTML, { status: 200, headers: { "Content-Type": "text/html" } });
  }) as unknown as typeof fetch;
}

const BASE_SETTINGS: DailySettings = {
  dailyTarget: 5,
  minQualityScore: 70,
  minTopicScore: 40,
  preferredCategoryIds: [],
  geography: "Global",
  language: "en",
  aiModel: "gpt-4o-mini",
  autoPublish: false,
  manualApproval: true,
  isPaused: false,
};

function stubFetchForRedirectChain(chain: { status: number; location?: string }[]) {
  let call = 0;
  return (async () => {
    const step = chain[Math.min(call, chain.length - 1)];
    call += 1;
    const headers = new Headers();
    if (step.location) headers.set("location", step.location);
    return new Response(null, { status: step.status, headers });
  }) as unknown as typeof fetch;
}

describe("redirect resolver (fixture-based)", () => {
  it("follows a 302 chain to the direct publisher URL", async () => {
    const fetchFn = stubFetchForRedirectChain([
      { status: 302, location: "https://example.com/real-article" },
      { status: 200 },
    ]);
    const result = await resolveRedirectUrl("https://news.google.com/rss/articles/CBMiTest", { fetchFn });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.url).toBe("https://example.com/real-article");
      expect(result.hops).toBe(1);
    }
  });

  it("resolves relative Location headers against the current URL", async () => {
    const fetchFn = stubFetchForRedirectChain([
      { status: 301, location: "/real-article" },
      { status: 200 },
    ]);
    const result = await resolveRedirectUrl("https://short.example/abc", { fetchFn });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.url).toBe("https://short.example/real-article");
  });

  it("fails when the final page is still on news.google.com (JS interstitial)", async () => {
    const fetchFn = stubFetchForRedirectChain([
      { status: 302, location: "https://news.google.com/rss/articles/CBMiTest?oc=5&hl=en-US&gl=US&ceid=US:en" },
      { status: 200 },
    ]);
    const result = await resolveRedirectUrl("https://news.google.com/rss/articles/CBMiTest?oc=5", { fetchFn });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/interstitial/i);
  });

  it("fails after too many redirects", async () => {
    const fetchFn = stubFetchForRedirectChain([{ status: 302, location: "https://example.com/loop" }]);
    const result = await resolveRedirectUrl("https://example.com/loop", { fetchFn, maxHops: 3 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/too many redirects/);
  });

  it("fails on a network error instead of inventing a URL", async () => {
    const fetchFn = (async () => {
      throw new Error("socket hang up");
    }) as unknown as typeof fetch;
    const result = await resolveRedirectUrl("https://news.google.com/rss/articles/CBMiTest", { fetchFn });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/fetch failed/);
  });
});

describe("cron auth", () => {
  const secret = "test-cron-secret-123";
  it("accepts a matching Bearer token", () => {
    const req = new Request("https://example.com/api/cron/daily", {
      headers: { Authorization: `Bearer ${secret}` },
    });
    expect(isCronAuthorized(req, secret)).toBe(true);
  });

  it("accepts a matching x-cron-secret header", () => {
    const req = new Request("https://example.com/api/cron/daily", {
      headers: { "x-cron-secret": secret },
    });
    expect(isCronAuthorized(req, secret)).toBe(true);
  });

  it("rejects a wrong Bearer token, a missing secret, and an unconfigured env", () => {
    const wrong = new Request("https://example.com/api/cron/daily", {
      headers: { Authorization: "Bearer wrong-secret" },
    });
    expect(isCronAuthorized(wrong, secret)).toBe(false);
    const none = new Request("https://example.com/api/cron/daily");
    expect(isCronAuthorized(none, secret)).toBe(false);
    const unconfigured = new Request("https://example.com/api/cron/daily", {
      headers: { Authorization: `Bearer ${secret}` },
    });
    expect(isCronAuthorized(unconfigured, "")).toBe(false);
  });
});

describe("429 retry + job backoff (pure)", () => {
  it("retries a 429 twice, then succeeds, with exponential delays", async () => {
    const delays: number[] = [];
    let calls = 0;
    const err429 = () => {
      const e = new Error("HTTP 429 Too Many Requests") as Error & { status: number };
      e.status = 429;
      return e;
    };
    const out = await withRetryOn429(
      async () => {
        calls += 1;
        if (calls <= 2) throw err429();
        return "done";
      },
      { maxRetries: 2, baseDelayMs: 1000, sleepFn: async (ms) => { delays.push(ms); } },
    );
    expect(out).toBe("done");
    expect(calls).toBe(3);
    expect(delays).toEqual([1000, 2000]);
  });

  it("does not retry a non-429 error", async () => {
    let calls = 0;
    await expect(
      withRetryOn429(async () => {
        calls += 1;
        throw new Error("HTTP 500 boom");
      }),
    ).rejects.toThrow("HTTP 500");
    expect(calls).toBe(1);
  });

  it("gives up after maxRetries on a persistent 429", async () => {
    let calls = 0;
    await expect(
      withRetryOn429(
        async () => {
          calls += 1;
          const e = new Error("rate limit") as Error & { status: number };
          e.status = 429;
          throw e;
        },
        { maxRetries: 2, sleepFn: async () => {} },
      ),
    ).rejects.toThrow("rate limit");
    expect(calls).toBe(3);
  });

  it("backs off exponentially: 60s, 120s, 240s, capped at 4h", () => {
    expect(retryDelayMs(1)).toBe(60_000);
    expect(retryDelayMs(2)).toBe(120_000);
    expect(retryDelayMs(3)).toBe(240_000);
    expect(retryDelayMs(100)).toBe(4 * 3_600_000);
    const from = new Date("2026-12-03T00:00:00.000Z");
    expect(nextRetryAt(1, from).getTime()).toBe(from.getTime() + 60_000);
  });

  it("daily idempotency keys are one per UTC day", () => {
    expect(dailyIdempotencyKey(new Date("2026-12-03T06:00:00.000Z"))).toBe("daily-2026-12-03");
    expect(dailyIdempotencyKey(new Date("2026-12-03T23:59:00.000Z"))).toBe("daily-2026-12-03");
    expect(dailyIdempotencyKey(new Date("2026-12-04T00:00:00.000Z"))).toBe("daily-2026-12-04");
  });
});

describe("daily job + runner against local DB (skipped when MongoDB is unreachable)", () => {
  let dbOk = false;
  let techCategoryId: string | null = null;
  let originalSettings: { autoPublish?: boolean; manualApproval?: boolean } | null = null;

  async function cleanup() {
    const topicIds = await TrendingTopicModel.find({ dedupeKey: new RegExp(`^${MARKER}`) })
      .select("_id")
      .lean();
    const ids = topicIds.map((t) => t._id);
    await ArticleModel.deleteMany({
      $or: [{ slug: new RegExp(`^${MARKER}`) }, { topic: { $in: ids } }],
    });
    await GenerationLogModel.deleteMany({ topic: { $in: ids } });
    await ResearchSourceModel.deleteMany({ topic: { $in: ids } });
    await TrendingTopicModel.deleteMany({ _id: { $in: ids } });
    await ArticleReferenceModel.deleteMany({ title: new RegExp(MARKER, "i") });
    await PublishingQueueModel.deleteMany({ jobId: new RegExp(MARKER) });
    await ScheduledJobModel.deleteMany({ idempotencyKey: new RegExp("^daily-2099-") });
    await CategoryModel.deleteMany({ slug: `${MARKER}-category` });
  }

  beforeAll(async () => {
    try {
      await Promise.race([
        connectDB(),
        new Promise((_, reject) => setTimeout(() => reject(new Error("connect timeout")), 5000)),
      ]);
      await ScheduledJobModel.syncIndexes();
      await TrendingTopicModel.syncIndexes();
      const tech = await CategoryModel.findOne({ slug: "technology" }).lean();
      techCategoryId = tech ? String(tech._id) : null;
      // The pipeline reads the singleton for autoPublish/manualApproval:
      // pin the safe defaults for these tests and restore afterwards.
      const current = await AutomationSettingsModel.findOne({ key: "singleton" }).lean();
      originalSettings = current
        ? { autoPublish: current.autoPublish, manualApproval: current.manualApproval }
        : null;
      await AutomationSettingsModel.updateOne(
        { key: "singleton" },
        { $set: { autoPublish: false, manualApproval: true } },
        { upsert: true },
      );
      await cleanup();
      dbOk = true;
    } catch {
      dbOk = false;
    }
  }, 20000);

  afterAll(async () => {
    if (!dbOk) return;
    await cleanup();
    if (originalSettings) {
      await AutomationSettingsModel.updateOne({ key: "singleton" }, { $set: originalSettings });
    }
    await mongoose.disconnect();
  });

  it("two triggers for the same day create one job; a different day creates another", async () => {
    if (!dbOk) return;
    const first = await getOrCreateDailyJob(TEST_DATE("02"));
    const second = await getOrCreateDailyJob(TEST_DATE("02"));
    expect(String(first._id)).toBe(String(second._id));
    expect(first.idempotencyKey).toBe("daily-2099-01-02");
    const other = await getOrCreateDailyJob(TEST_DATE("03"));
    expect(String(other._id)).not.toBe(String(first._id));
    expect(other.idempotencyKey).toBe("daily-2099-01-03");
  });

  it("honors isPaused: the runner no-ops and the job finishes with a paused shortfall", async () => {
    if (!dbOk) return;
    const job = await getOrCreateDailyJob(TEST_DATE("04"));
    const result = await runJob(String(job._id), {
      settings: { ...BASE_SETTINGS, isPaused: true },
      discoverFn: async () => {
        throw new Error("discovery must not run while paused");
      },
    });
    expect(result.done).toBe(true);
    expect(result.status).toBe("done");
    const stored = await ScheduledJobModel.findById(job._id).lean();
    const progress = stored?.payload?.progress as { paused?: boolean; result?: { paused?: boolean; published?: number; shortfall?: { missing?: number; reasons?: string[] } } };
    expect(progress?.paused).toBe(true);
    expect(progress?.result?.paused).toBe(true);
    expect(progress?.result?.published).toBe(0);
    expect(progress?.result?.shortfall?.missing).toBe(BASE_SETTINGS.dailyTarget);
    expect(progress?.result?.shortfall?.reasons?.join(" ")).toMatch(/paused/i);
  });

  it("honors manual approval: generation drafts, 0 publish, shortfall recorded", async () => {
    if (!dbOk) return;
    if (!techCategoryId) throw new Error("technology category not seeded");
    const topic = await TrendingTopicModel.create({
      title: `${MARKER}: OpenAI launches GPT-5 for developers`,
      keywords: ["gpt-5", "openai"],
      source: "Example News",
      sourceUrl: "https://example.com/techcrunch-gpt5",
      score: 80,
      status: "approved",
      category: techCategoryId,
      scoreBreakdown: { interest: 80, momentum: 80, freshness: 80, intent: 80, competition: 80, sources: 80 },
      dedupeKey: `${MARKER}-gpt5::technology::a1b2c3d4`,
      notes: MARKER,
    });
    await ResearchSourceModel.insertMany([
      {
        topic: topic._id,
        url: "https://example.com/techcrunch-gpt5",
        title: `${MARKER} GPT-5 launch`,
        publisher: "TechCrunch",
        credibility: "high",
        snippet: "OpenAI announced GPT-5.",
        usableForGeneration: true,
      },
      {
        topic: topic._id,
        url: "https://example.com/verge-gpt5",
        title: `${MARKER} GPT-5 launch`,
        publisher: "The Verge",
        credibility: "high",
        snippet: "GPT-5 is available now through the API.",
        usableForGeneration: true,
      },
    ]);
    const job = await getOrCreateDailyJob(TEST_DATE("05"));
    const result = await runJob(String(job._id), {
      settings: { ...BASE_SETTINGS, dailyTarget: 1 },
      discoverFn: async () => ({
        paused: false,
        locale: "en-US/US",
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
      }),
      fetchFn: stubFetchFactory(),
      imageFetchFn: stubFetchFactory(),
      generateFn: async () => ({
        ok: true,
        article: {
          title: "OpenAI launches GPT-5 for developers",
          excerpt: "OpenAI announced GPT-5 on December 3, 2026, with faster reasoning and lower prices for developers using the API.",
          content: GOOD_CONTENT,
        },
        model: "gpt-4o-mini",
      }),
    });
    expect(result.done).toBe(true);
    expect(result.status).toBe("done");
    const stored = await ScheduledJobModel.findById(job._id).lean();
    const progress = stored?.payload?.progress as {
      outcomes?: { articleStatus?: string | null; status?: string }[];
      result?: { published?: number; drafts?: number; shortfall?: { missing?: number; reasons?: string[] } };
    };
    expect(progress?.outcomes?.[0]?.articleStatus).toBe("draft");
    expect(progress?.result?.published).toBe(0);
    expect(progress?.result?.drafts).toBe(1);
    expect(progress?.result?.shortfall?.missing).toBe(1);
    expect(progress?.result?.shortfall?.reasons?.join(" ")).toMatch(/manual approval/i);
    const article = await ArticleModel.findOne({ topic: topic._id }).lean();
    expect(article).not.toBeNull();
    expect(article?.status).toBe("draft");
    expect(article?.title).toBe("OpenAI launches GPT-5 for developers");
  });

  it("shortfall reporting: fewer eligible topics than the target leaves slots empty", async () => {
    if (!dbOk) return;
    // A category with no topics at all -> selection finds nothing.
    const emptyCategory = await CategoryModel.create({
      slug: `${MARKER}-category`,
      name: "Phase5 Test Category",
      description: "Empty test category.",
      order: 99,
    });
    const selection = await selectDailyTopics(
      { ...BASE_SETTINGS, preferredCategoryIds: [String(emptyCategory._id)] },
      5,
    );
    expect(selection.selected).toHaveLength(0);
    expect(selection.shortfallReason).toMatch(/Only 0 eligible/);

    const job = await getOrCreateDailyJob(TEST_DATE("06"));
    const result = await runJob(String(job._id), {
      settings: { ...BASE_SETTINGS, dailyTarget: 5, preferredCategoryIds: [String(emptyCategory._id)] },
      discoverFn: async () => ({
        paused: false,
        locale: "en-US/US",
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
      }),
    });
    expect(result.done).toBe(true);
    const stored = await ScheduledJobModel.findById(job._id).lean();
    const progress = stored?.payload?.progress as {
      result?: { published?: number; shortfall?: { missing?: number; reasons?: string[] } };
    };
    expect(progress?.result?.published).toBe(0);
    expect(progress?.result?.shortfall?.missing).toBe(5);
    expect(progress?.result?.shortfall?.reasons?.join(" ")).toMatch(/Only 0 eligible/);
  });

  it("queue consumer publishes a due item through the quality gate", async () => {
    if (!dbOk) return;
    if (!techCategoryId) throw new Error("technology category not seeded");
    const article = await ArticleModel.create({
      title: `${MARKER}: OpenAI launches GPT-5 for developers`,
      slug: `${MARKER}-gpt5-queue`,
      excerpt: "OpenAI announced GPT-5 on December 3, 2026, with faster reasoning and lower prices for developers using the API.",
      content: GOOD_CONTENT,
      category: techCategoryId,
      authorName: "NewsPulse AI Desk",
      authorBio: "NewsPulse AI Desk — articles are drafted with AI assistance and reviewed by a human editor before publishing.",
      seoTitle: "OpenAI Launches GPT-5 for Developers",
      seoDescription: "OpenAI announced GPT-5 on December 3, 2026, with faster reasoning and lower prices for developers using the API.",
      seo: {
        title: "OpenAI Launches GPT-5 for Developers",
        description: "OpenAI announced GPT-5 on December 3, 2026, with faster reasoning and lower prices for developers using the API.",
        slug: `${MARKER}-gpt5-queue`,
        keywords: ["GPT-5", "OpenAI"],
        ogImage: "https://images.example.com/chip.jpg",
        canonical: null,
      },
      featuredImageUrl: "https://images.example.com/chip.jpg",
      featuredImageAlt: "AI computer chips on a circuit board",
      sources: [
        { title: `${MARKER} GPT-5 launch`, url: "https://example.com/techcrunch-gpt5" },
        { title: `${MARKER} GPT-5 launch`, url: "https://example.com/verge-gpt5" },
      ],
      status: "draft",
      qualityScore: null,
    });
    await ArticleReferenceModel.insertMany([
      { article: article._id, url: "https://example.com/techcrunch-gpt5", title: `${MARKER} GPT-5 launch`, publisher: "TechCrunch" },
      { article: article._id, url: "https://example.com/verge-gpt5", title: `${MARKER} GPT-5 launch`, publisher: "The Verge" },
    ]);
    await PublishingQueueModel.create({
      article: article._id,
      scheduledFor: new Date(Date.now() - 60_000),
      status: "queued",
      jobId: `${MARKER}-queue`,
    });
    const result = await consumeDueQueue({ fetchFn: stubFetchFactory() });
    expect(result.attempted).toBeGreaterThanOrEqual(1);
    expect(result.published).toContain(String(article._id));
    const fresh = await ArticleModel.findById(article._id).lean();
    expect(fresh?.status).toBe("published");
    expect(fresh?.publishedAt).not.toBeNull();
    expect(fresh?.qualityScore).not.toBeNull();
    expect((fresh?.qualityScore ?? 0)).toBeGreaterThanOrEqual(70);
    const row = await PublishingQueueModel.findOne({ article: article._id }).lean();
    expect(row?.status).toBe("published");
    // Cleanup the published article so it does not leak into the public site.
    await PublishingQueueModel.deleteOne({ article: article._id });
    await ArticleReferenceModel.deleteMany({ article: article._id });
    await ArticleModel.deleteOne({ _id: article._id });
  });

  it("runner retries with backoff, then marks the job failed at maxAttempts", async () => {
    if (!dbOk) return;
    const job = await getOrCreateDailyJob(TEST_DATE("07"));
    const failingDiscover = async () => {
      throw new Error("discovery exploded (test)");
    };
    const first = await runJob(String(job._id), {
      settings: BASE_SETTINGS,
      discoverFn: failingDiscover,
      maxChunks: 1,
    });
    expect(first.status).toBe("pending");
    expect(first.lastError).toMatch(/discovery exploded/);
    let stored = await ScheduledJobModel.findById(job._id).lean();
    expect(stored?.attempts).toBe(1);
    expect(stored?.runAt.getTime()).toBeGreaterThan(Date.now());

    const second = await runJob(String(job._id), {
      settings: BASE_SETTINGS,
      discoverFn: failingDiscover,
      maxChunks: 1,
    });
    expect(second.status).toBe("pending");
    stored = await ScheduledJobModel.findById(job._id).lean();
    expect(stored?.attempts).toBe(2);

    const third = await runJob(String(job._id), {
      settings: BASE_SETTINGS,
      discoverFn: failingDiscover,
      maxChunks: 1,
    });
    expect(third.status).toBe("failed");
    stored = await ScheduledJobModel.findById(job._id).lean();
    expect(stored?.attempts).toBe(3);
    expect(stored?.lastError).toMatch(/discovery exploded/);
    expect(stored?.finishedAt).not.toBeNull();

    // A failed job is never re-run.
    const fourth = await runJob(String(job._id), { settings: BASE_SETTINGS, discoverFn: failingDiscover });
    expect(fourth.status).toBe("failed");
    expect(fourth.skipped).toMatch(/already failed/);
    stored = await ScheduledJobModel.findById(job._id).lean();
    expect(stored?.attempts).toBe(3);
  });

  it("a job already running with a fresh heartbeat is skipped, not double-run", async () => {
    if (!dbOk) return;
    const job = await getOrCreateDailyJob(TEST_DATE("08"));
    await ScheduledJobModel.updateOne(
      { _id: job._id },
      { $set: { status: "running", "payload.progress.heartbeatAt": new Date().toISOString() } },
    );
    const result = await runJob(String(job._id), { settings: BASE_SETTINGS });
    expect(result.skipped).toMatch(/already running/);
    const stored = await ScheduledJobModel.findById(job._id).lean();
    expect(stored?.status).toBe("running");
    expect(stored?.attempts).toBe(0);
  });
});
