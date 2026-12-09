/**
 * Phase 2 tests: model validation, role matrix, status transitions,
 * rate limiter, settings/topic zod validation, and (when a local
 * mongod is reachable) uniqueness of dedupeKey / idempotencyKey and
 * the settings singleton.
 *
 * DB tests connect to the local `news` DB and delete everything they
 * create (all test records use a "phase2-test-" marker). If no MongoDB
 * is reachable they are skipped, not failed.
 */
import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { AuthorModel } from "@/models/Author";
import { TrendingTopicModel } from "@/models/TrendingTopic";
import { ScheduledJobModel } from "@/models/ScheduledJob";
import { PublishingQueueModel } from "@/models/PublishingQueue";
import { AutomationSettingsModel, DEFAULT_AUTOMATION_SETTINGS } from "@/models/AutomationSettings";
import { DEFAULT_AI_MODEL } from "@/lib/generation/provider";
import { ArticleModel } from "@/models/Article";
import { canPerform, canTransition } from "@/lib/admin";
import { checkRateLimit, resetRateLimits } from "@/lib/rate-limit";
import { automationSettingsSchema, topicCreateSchema } from "@/lib/validation";
import { connectDB } from "@/lib/db";
import mongoose, { type Schema } from "mongoose";

const VALID_SETTINGS = {
  dailyTarget: 5,
  researchCron: "0 6 * * *",
  publishCron: "0 8,12,16 * * *",
  preferredCategories: [],
  geography: "Global",
  language: "en",
  aiModel: "gpt-4o-mini",
  minQualityScore: 70,
  autoPublish: false,
  manualApproval: true,
  isPaused: false,
};

describe("Author model — transparent AI authorship", () => {
  it("rejects a bio that does not state AI assistance", async () => {
    const author = new AuthorModel({
      name: "John Smith",
      slug: "john-smith",
      role: "Senior Reporter",
      bio: "John has covered tech for 10 years.",
    });
    await expect(author.validate()).rejects.toMatchObject({ errors: { bio: expect.anything() } });
  });

  it("accepts a bio that states AI assistance", async () => {
    const author = new AuthorModel({
      name: "NewsPulse AI Desk",
      slug: "newspulse-ai-desk",
      role: "AI News Desk",
      bio: "Articles are drafted with AI assistance and reviewed by a human editor.",
    });
    await expect(author.validate()).resolves.toBeUndefined();
  });
});

describe("AutomationSettings defaults", () => {
  it("defaults to manual approval, no auto-publish, not paused", () => {
    const s = new AutomationSettingsModel({});
    expect(s.dailyTarget).toBe(5);
    expect(s.minQualityScore).toBe(70);
    expect(s.autoPublish).toBe(false);
    expect(s.manualApproval).toBe(true);
    expect(s.isPaused).toBe(false);
    expect(s.researchCron).toBe("0 6 * * *");
    expect(s.aiModel).toBe("gemini-3-flash-preview");
    expect(s.aiModel).toBe(DEFAULT_AI_MODEL);
  });

  it("exports the same defaults as the model", () => {
    expect(DEFAULT_AUTOMATION_SETTINGS.dailyTarget).toBe(5);
    expect(DEFAULT_AUTOMATION_SETTINGS.autoPublish).toBe(false);
    expect(DEFAULT_AUTOMATION_SETTINGS.manualApproval).toBe(true);
  });

  it("rejects a daily target outside 1–50", async () => {
    await expect(new AutomationSettingsModel({ dailyTarget: 0 }).validate()).rejects.toMatchObject({
      errors: { dailyTarget: expect.anything() },
    });
    await expect(new AutomationSettingsModel({ dailyTarget: 51 }).validate()).rejects.toMatchObject({
      errors: { dailyTarget: expect.anything() },
    });
    await expect(new AutomationSettingsModel({ minQualityScore: 101 }).validate()).rejects.toMatchObject({
      errors: { minQualityScore: expect.anything() },
    });
  });
});

describe("Unique indexes (schema-level)", () => {
  function hasUniqueIndex(model: { schema: Schema }, field: string): boolean {
    return model.schema
      .indexes()
      .some(([key, opts]) => (key as Record<string, unknown>)[field] === 1 && opts.unique === true);
  }

  it("TrendingTopic.dedupeKey is unique", () => {
    expect(hasUniqueIndex(TrendingTopicModel, "dedupeKey")).toBe(true);
  });

  it("ScheduledJob.idempotencyKey is unique", () => {
    expect(hasUniqueIndex(ScheduledJobModel, "idempotencyKey")).toBe(true);
  });

  it("PublishingQueue.article is unique (one queue entry per article)", () => {
    expect(hasUniqueIndex(PublishingQueueModel, "article")).toBe(true);
  });

  it("TrendingTopic score is bounded 0–100", async () => {
    const t = new TrendingTopicModel({
      title: "Test",
      source: "Test",
      sourceUrl: "https://example.com",
      score: 101,
      dedupeKey: "phase2-test-x",
    });
    await expect(t.validate()).rejects.toMatchObject({ errors: { score: expect.anything() } });
  });
});

describe("Role matrix", () => {
  it("admin can do everything; editor cannot manage settings or users", () => {
    expect(canPerform("admin", "settings.manage")).toBe(true);
    expect(canPerform("admin", "users.manage")).toBe(true);
    expect(canPerform("admin", "articles.manage")).toBe(true);
    expect(canPerform("editor", "articles.manage")).toBe(true);
    expect(canPerform("editor", "topics.manage")).toBe(true);
    expect(canPerform("editor", "analytics.view")).toBe(true);
    expect(canPerform("editor", "settings.manage")).toBe(false);
    expect(canPerform("editor", "users.manage")).toBe(false);
  });
});

describe("Article status transitions", () => {
  it("allows draft → scheduled → published and published → draft", () => {
    expect(canTransition("draft", "scheduled")).toBe(true);
    expect(canTransition("draft", "published")).toBe(true);
    expect(canTransition("scheduled", "published")).toBe(true);
    expect(canTransition("scheduled", "draft")).toBe(true);
    expect(canTransition("published", "draft")).toBe(true);
  });

  it("forbids published → scheduled", () => {
    expect(canTransition("published", "scheduled")).toBe(false);
  });

  it("accepts the same status (no-op)", () => {
    expect(canTransition("draft", "draft")).toBe(true);
  });

  it("Article model accepts the scheduled status", async () => {
    const a = new ArticleModel({
      title: "T",
      slug: "phase2-test-t",
      excerpt: "E",
      content: "C",
      category: new mongoose.Types.ObjectId(),
      authorName: "NewsPulse AI Desk",
      authorBio: "AI-assisted.",
      seoTitle: "T",
      seoDescription: "D",
      status: "scheduled",
    });
    await expect(a.validate()).resolves.toBeUndefined();
  });
});

describe("Rate limiter (in-memory)", () => {
  it("allows up to the limit, then blocks, then allows after the window", () => {
    resetRateLimits("phase2-test-key");
    const now = Date.now();
    expect(checkRateLimit("phase2-test-key", 3, 60_000, now).allowed).toBe(true);
    expect(checkRateLimit("phase2-test-key", 3, 60_000, now).allowed).toBe(true);
    const third = checkRateLimit("phase2-test-key", 3, 60_000, now);
    expect(third.allowed).toBe(true);
    expect(third.remaining).toBe(0);
    expect(checkRateLimit("phase2-test-key", 3, 60_000, now).allowed).toBe(false);
    expect(checkRateLimit("phase2-test-key", 3, 60_000, now + 60_001).allowed).toBe(true);
    resetRateLimits("phase2-test-key");
  });
});

describe("Settings form validation (zod)", () => {
  it("accepts valid settings", () => {
    expect(automationSettingsSchema.safeParse(VALID_SETTINGS).success).toBe(true);
  });

  it("rejects dailyTarget 0, bad cron, and minQualityScore > 100", () => {
    expect(automationSettingsSchema.safeParse({ ...VALID_SETTINGS, dailyTarget: 0 }).success).toBe(false);
    expect(automationSettingsSchema.safeParse({ ...VALID_SETTINGS, researchCron: "not a cron" }).success).toBe(false);
    expect(automationSettingsSchema.safeParse({ ...VALID_SETTINGS, minQualityScore: 101 }).success).toBe(false);
    expect(automationSettingsSchema.safeParse({ ...VALID_SETTINGS, dailyTarget: 51 }).success).toBe(false);
  });

  it("rejects an invalid preferred-category id", () => {
    expect(
      automationSettingsSchema.safeParse({ ...VALID_SETTINGS, preferredCategories: ["not-an-id"] }).success,
    ).toBe(false);
  });
});

describe("Topic validation (zod)", () => {
  it("accepts a valid topic and rejects a score above 100", () => {
    const valid = {
      title: "OpenAI announces GPT-5",
      source: "TechCrunch",
      sourceUrl: "https://techcrunch.com/example",
      score: 82,
    };
    expect(topicCreateSchema.safeParse(valid).success).toBe(true);
    expect(topicCreateSchema.safeParse({ ...valid, score: 101 }).success).toBe(false);
    expect(topicCreateSchema.safeParse({ ...valid, sourceUrl: "not-a-url" }).success).toBe(false);
  });
});

describe("Database-backed uniqueness (skipped when MongoDB is unreachable)", () => {
  let dbOk = false;

  beforeAll(async () => {
    try {
      await Promise.race([
        connectDB(),
        new Promise((_, reject) => setTimeout(() => reject(new Error("connect timeout")), 5000)),
      ]);
      // Unique indexes are built asynchronously by Mongoose; the duplicate
      // tests below need them to exist before they run.
      await TrendingTopicModel.syncIndexes();
      await ScheduledJobModel.syncIndexes();
      await AutomationSettingsModel.syncIndexes();
      dbOk = true;
    } catch {
      dbOk = false;
    }
  }, 15000);

  afterAll(async () => {
    if (!dbOk) return;
    await TrendingTopicModel.deleteMany({ dedupeKey: /^phase2-test-/ });
    await ScheduledJobModel.deleteMany({ idempotencyKey: /^phase2-test-/ });
  });

  it("rejects a duplicate dedupeKey", async () => {
    if (!dbOk) return;
    const base = {
      title: "Phase2 Test Topic",
      source: "Phase2 Test",
      sourceUrl: "https://example.com/phase2-test",
      score: 50,
      dedupeKey: "phase2-test-dedupe",
    };
    await TrendingTopicModel.create(base);
    let code: number | undefined;
    try {
      await TrendingTopicModel.create({ ...base, title: "Phase2 Test Topic 2" });
    } catch (err) {
      code = (err as { code?: number }).code;
    }
    expect(code).toBe(11000);
  });

  it("rejects a duplicate idempotencyKey (queue idempotency)", async () => {
    if (!dbOk) return;
    const base = { kind: "publish", runAt: new Date(), idempotencyKey: "phase2-test-job-1" };
    await ScheduledJobModel.create(base);
    let code: number | undefined;
    try {
      await ScheduledJobModel.create({ ...base, kind: "research" });
    } catch (err) {
      code = (err as { code?: number }).code;
    }
    expect(code).toBe(11000);
  });

  it("settings singleton upsert returns one document", async () => {
    if (!dbOk) return;
    const first = await AutomationSettingsModel.findOneAndUpdate(
      { key: "singleton" },
      { $setOnInsert: { ...DEFAULT_AUTOMATION_SETTINGS, preferredCategories: [] } },
      { upsert: true, new: true },
    ).lean();
    const second = await AutomationSettingsModel.findOneAndUpdate(
      { key: "singleton" },
      { $setOnInsert: { ...DEFAULT_AUTOMATION_SETTINGS, preferredCategories: [] } },
      { upsert: true, new: true },
    ).lean();
    expect(String(first?._id)).toBe(String(second?._id));
    const count = await AutomationSettingsModel.countDocuments({ key: "singleton" });
    expect(count).toBe(1);
  });
});
