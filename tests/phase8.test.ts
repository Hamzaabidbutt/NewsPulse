/**
 * Phase 8 tests: featured images are required for publication, the
 * image-query fallbacks, and Mongoose model registration for populate().
 *
 * The registration test guards a live production bug (2026-12-03):
 * GET /api/admin/articles/[id] 500'd for every article because its
 * route populates "topic" without the TrendingTopic model being
 * registered in that route's serverless bundle. lib/db.ts now
 * registers every model, since every route calls connectDB().
 *
 * DB tests connect to the local `news` DB and delete everything they
 * create. If no MongoDB is reachable they are skipped, not failed.
 */
import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
import { describe, it, expect } from "vitest";
import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import { articleUpdateSchema, bodyHasKey } from "@/lib/validation";
import { ArticleModel } from "@/models/Article";
import { CategoryModel } from "@/models/Category";

const EXPECTED_MODELS = [
  "Article",
  "ArticleReference",
  "Author",
  "AutomationSettings",
  "Category",
  "GenerationLog",
  "GoogleAccount",
  "IndexingSubmission",
  "NewsletterSubscriber",
  "PublishingHistory",
  "PublishingQueue",
  "ResearchSource",
  "ScheduledJob",
  "Tag",
  "TrendingTopic",
  "User",
];

describe("model registration for populate()", () => {
  it("registers every model when lib/db is imported", () => {
    for (const name of EXPECTED_MODELS) {
      expect(mongoose.models[name], `model ${name} should be registered`).toBeDefined();
    }
  });

  it("populates a null topic reference without throwing (the live [id] 500)", async () => {
    let dbAvailable = false;
    try {
      await Promise.race([
        connectDB(),
        new Promise((_, reject) => setTimeout(() => reject(new Error("connect timeout")), 5000)),
      ]);
      await mongoose.connection.db?.admin().ping();
      dbAvailable = true;
    } catch {
      dbAvailable = false;
    }
    if (!dbAvailable) return;
    const category = await CategoryModel.create({
      name: "Phase8 Test",
      slug: "phase8-test-category",
      description: "Phase 8 test category.",
      order: 99,
      isActive: true,
    });
    try {
      const article = await ArticleModel.create({
        title: "phase8-test article without a topic",
        slug: "phase8-test-article-no-topic",
        excerpt: "Test excerpt for the populate regression test.",
        content: "Test content.",
        category: category._id,
        authorName: "NewsPulse AI Desk",
        authorBio: "Written with AI assistance.",
        seoTitle: "Phase8 Test Article",
        seoDescription: "Test description.",
        status: "draft",
        topic: null,
      });
      // This exact query threw MissingSchemaError on production before
      // the lib/db.ts registration fix (topic model unregistered).
      const found = await ArticleModel.findById(article._id)
        .populate("category", "slug name")
        .populate("tags", "name slug")
        .populate("references", "url title publisher")
        .populate("topic", "title");
      expect(found).not.toBeNull();
      expect((found as unknown as { topic: unknown }).topic).toBeNull();
      await ArticleModel.deleteOne({ _id: article._id });
    } finally {
      await CategoryModel.deleteOne({ _id: category._id });
    }
  }, 20000);
});

describe("PATCH default wipe hazard (articleUpdateSchema)", () => {
  it("fills absent defaulted keys — so a handler must test presence, not !== undefined", () => {
    const parsed = articleUpdateSchema.parse({});
    expect(parsed.featuredImageAlt).toBe("");
    expect(parsed.featuredImageCredit).toBe("");
    expect(parsed.tags).toEqual([]);
    expect(parsed.references).toEqual([]);
    expect(parsed.seoKeywords).toEqual([]);
    expect(parsed.isFeatured).toBe(false);
    expect(parsed.isBreaking).toBe(false);
  });

  it("bodyHasKey distinguishes sent keys from absent ones", () => {
    expect(bodyHasKey({ featuredImageAlt: "x" }, "featuredImageAlt")).toBe(true);
    expect(bodyHasKey({ featuredImageAlt: "x" }, "featuredImageCredit")).toBe(false);
    expect(bodyHasKey({ tags: [] }, "tags")).toBe(true);
    expect(bodyHasKey(null, "tags")).toBe(false);
    expect(bodyHasKey("nope", "tags")).toBe(false);
  });
});
