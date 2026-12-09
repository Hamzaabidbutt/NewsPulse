/**
 * Phase 7 tests: Google Search Console OAuth (state-cookie verification),
 * token encryption round-trip, URL Inspection inspect + requestIndexing
 * (stubbed fetch, incl. 429 retry -> pending), indexing skip behaviour
 * when GSC is not connected (no submission faked), IndexingSubmission /
 * GoogleAccount validation, and the daily-runner index step.
 *
 * DB tests connect to the local `news` DB and delete everything they
 * create. If no MongoDB is reachable they are skipped, not failed.
 */
import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { randomBytes } from "crypto";
import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import { CategoryModel } from "@/models/Category";
import { ArticleModel } from "@/models/Article";
import { ScheduledJobModel } from "@/models/ScheduledJob";
import { GoogleAccountModel } from "@/models/GoogleAccount";
import { IndexingSubmissionModel } from "@/models/IndexingSubmission";
import { encryptSecret, decryptSecret, encryptionReady } from "@/lib/google/crypto";
import {
  GOOGLE_WEBMASTERS_SCOPE,
  buildAuthorizeUrl,
  createStateToken,
  exchangeCodeForTokens,
  verifyStateToken,
} from "@/lib/google/oauth";
import { getAccessTokenForAccount } from "@/lib/google/accounts";
import {
  parseVerdict,
  runIndexingForArticles,
  retryIndexingSubmission,
  submitUrlForIndexing,
} from "@/lib/google/indexing";
import {
  advanceDailyJob,
  emptyDailyProgress,
  getOrCreateDailyJob,
  type DailySettings,
} from "@/lib/automation/daily";

const TEST_KEY = randomBytes(32).toString("base64");
const TEST_DATE = new Date("2099-02-01T00:00:00.000Z");

const DAILY_SETTINGS: DailySettings = {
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

let dbAvailable = false;

beforeAll(async () => {
  process.env.ENCRYPTION_KEY = TEST_KEY;
  try {
    await connectDB();
    await mongoose.connection.db?.admin().ping();
    dbAvailable = true;
  } catch {
    dbAvailable = false;
  }
});

afterAll(async () => {
  if (dbAvailable) {
    await ArticleModel.deleteMany({ slug: "phase7-test-article" });
    await CategoryModel.deleteMany({ slug: "phase7-test" });
    await ScheduledJobModel.deleteMany({ idempotencyKey: "daily-2099-02-01" });
    await GoogleAccountModel.deleteMany({ email: /phase7-test/ });
    await IndexingSubmissionModel.deleteMany({ url: /phase7-test-article/ });
  }
  await mongoose.disconnect().catch(() => undefined);
});

/** Stub fetch that answers from a queue of { status, body } responses. */
function queuedFetch(queue: { status: number; body: unknown }[]) {
  const calls: { url: string; body: string | null }[] = [];
  const fn = (async (url: unknown, init?: { body?: unknown }) => {
    calls.push({ url: String(url), body: init?.body ? String(init.body) : null });
    const next = queue.shift() ?? { status: 200, body: {} };
    return new Response(JSON.stringify(next.body), { status: next.status });
  }) as typeof fetch;
  return { fn, calls };
}

describe("OAuth state-cookie verification", () => {
  it("accepts only the exact stored state", () => {
    const state = createStateToken();
    expect(verifyStateToken(state, state)).toBe(true);
    expect(verifyStateToken(state, `${state}x`)).toBe(false);
    expect(verifyStateToken(state, state.slice(0, -2))).toBe(false);
    expect(verifyStateToken(state, null)).toBe(false);
    expect(verifyStateToken(null, state)).toBe(false);
    expect(verifyStateToken(undefined, undefined)).toBe(false);
  });

  it("refuses to build an authorize URL when Google is not configured", () => {
    const savedId = process.env.GOOGLE_CLIENT_ID;
    const savedSecret = process.env.GOOGLE_CLIENT_SECRET;
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    expect(() => buildAuthorizeUrl("state")).toThrow(/not configured/);
    if (savedId !== undefined) process.env.GOOGLE_CLIENT_ID = savedId;
    if (savedSecret !== undefined) process.env.GOOGLE_CLIENT_SECRET = savedSecret;
  });

  it("builds a Google consent URL with the webmasters scope and the registered redirect URI", () => {
    const savedId = process.env.GOOGLE_CLIENT_ID;
    const savedSecret = process.env.GOOGLE_CLIENT_SECRET;
    const savedUrl = process.env.NEXTAUTH_URL;
    process.env.GOOGLE_CLIENT_ID = "test-client-id";
    process.env.GOOGLE_CLIENT_SECRET = "test-client-secret";
    process.env.NEXTAUTH_URL = "https://automated-news-platform-two.vercel.app";
    const url = new URL(buildAuthorizeUrl("state-123"));
    expect(url.origin).toBe("https://accounts.google.com");
    expect(url.searchParams.get("redirect_uri")).toBe(
      "https://automated-news-platform-two.vercel.app/api/google/oauth/callback",
    );
    expect(url.searchParams.get("access_type")).toBe("offline");
    expect(url.searchParams.get("state")).toBe("state-123");
    expect(url.searchParams.get("scope") ?? "").toContain(GOOGLE_WEBMASTERS_SCOPE);
    // The read-only scope alone would NOT be enough for requestIndexing.
    expect(url.searchParams.get("scope") ?? "").not.toContain("webmasters.readonly");
    if (savedId !== undefined) process.env.GOOGLE_CLIENT_ID = savedId; else delete process.env.GOOGLE_CLIENT_ID;
    if (savedSecret !== undefined) process.env.GOOGLE_CLIENT_SECRET = savedSecret; else delete process.env.GOOGLE_CLIENT_SECRET;
    if (savedUrl !== undefined) process.env.NEXTAUTH_URL = savedUrl; else delete process.env.NEXTAUTH_URL;
  });

  it("exchanges a code for tokens (stubbed) and refuses a missing refresh token", async () => {
    const savedId = process.env.GOOGLE_CLIENT_ID;
    const savedSecret = process.env.GOOGLE_CLIENT_SECRET;
    process.env.GOOGLE_CLIENT_ID = "test-client-id";
    process.env.GOOGLE_CLIENT_SECRET = "test-client-secret";
    const { fn } = queuedFetch([
      { status: 200, body: { access_token: "ya29.test", refresh_token: "1//refresh", expires_in: 3600, scope: "https://www.googleapis.com/auth/webmasters" } },
    ]);
    const tokens = await exchangeCodeForTokens("code-123", fn);
    expect(tokens.refreshToken).toBe("1//refresh");
    expect(tokens.accessToken).toBe("ya29.test");

    const { fn: noRefresh } = queuedFetch([
      { status: 200, body: { access_token: "ya29.test", expires_in: 3600 } },
    ]);
    await expect(exchangeCodeForTokens("code-456", noRefresh)).rejects.toThrow(/refresh token/);
    if (savedId !== undefined) process.env.GOOGLE_CLIENT_ID = savedId; else delete process.env.GOOGLE_CLIENT_ID;
    if (savedSecret !== undefined) process.env.GOOGLE_CLIENT_SECRET = savedSecret; else delete process.env.GOOGLE_CLIENT_SECRET;
  });
});

describe("token encryption", () => {
  it("round-trips a refresh token and rejects tampering / a wrong key", () => {
    expect(encryptionReady()).toBe(true);
    const encrypted = encryptSecret("1//my-refresh-token");
    expect(encrypted).not.toContain("my-refresh-token");
    expect(decryptSecret(encrypted)).toBe("1//my-refresh-token");
    // Two encryptions differ (fresh IV) but both decrypt.
    expect(encryptSecret("x")).not.toBe(encryptSecret("x"));
    // Tamper with a character inside the ciphertext (middle segment).
    const parts = encrypted.split(":");
    const tamperedCt = `${parts[1].slice(0, 2)}${parts[1][2] === "A" ? "B" : "A"}${parts[1].slice(3)}`;
    expect(() => decryptSecret(`${parts[0]}:${tamperedCt}:${parts[2]}`)).toThrow();
    expect(() => decryptSecret("not-an-encrypted-value")).toThrow();
    const saved = process.env.ENCRYPTION_KEY;
    process.env.ENCRYPTION_KEY = randomBytes(32).toString("base64");
    expect(() => decryptSecret(encrypted)).toThrow();
    process.env.ENCRYPTION_KEY = saved;
  });

  it("refuses to encrypt when the key is missing", () => {
    const saved = process.env.ENCRYPTION_KEY;
    delete process.env.ENCRYPTION_KEY;
    expect(encryptionReady()).toBe(false);
    expect(() => encryptSecret("x")).toThrow(/ENCRYPTION_KEY/);
    process.env.ENCRYPTION_KEY = saved;
  });
});

describe("URL Inspection API (stubbed fetch)", () => {
  const SITE = "https://automated-news-platform-two.vercel.app/";
  const URL = "https://automated-news-platform-two.vercel.app/news/phase7-test-article";

  it("inspects then requests indexing, and records the verdict", async () => {
    const { fn, calls } = queuedFetch([
      { status: 200, body: { inspectionResult: { indexStatusResult: { verdict: "NEUTRAL", coverageState: "Discovered - currently not indexed" } } } },
      { status: 200, body: {} },
    ]);
    const result = await submitUrlForIndexing("ya29.test", SITE, URL, { fetchFn: fn, sleepFn: async () => {} });
    expect(result.status).toBe("submitted");
    expect(result.verdict?.coverageState).toBe("Discovered - currently not indexed");
    expect(result.error).toBeNull();
    expect(calls).toHaveLength(2);
    expect(calls[0].url).toContain(":inspect");
    expect(calls[1].url).toContain(":requestIndexing");
    expect(JSON.parse(calls[0].body ?? "{}")).toEqual({ inspectionUrl: URL, siteUrl: SITE });
  });

  it("skips requestIndexing when Google already reports the URL indexed (verdict PASS)", async () => {
    const { fn, calls } = queuedFetch([
      { status: 200, body: { inspectionResult: { indexStatusResult: { verdict: "PASS", coverageState: "Indexed" } } } },
    ]);
    const result = await submitUrlForIndexing("ya29.test", SITE, URL, { fetchFn: fn, sleepFn: async () => {} });
    expect(result.status).toBe("indexed");
    expect(calls).toHaveLength(1);
  });

  it("retries 429s with backoff and then succeeds", async () => {
    const { fn, calls } = queuedFetch([
      { status: 429, body: { error: { message: "Quota exceeded" } } },
      { status: 429, body: { error: { message: "Quota exceeded" } } },
      { status: 200, body: { inspectionResult: { indexStatusResult: { verdict: "NEUTRAL" } } } },
      { status: 200, body: {} },
    ]);
    const sleeps: number[] = [];
    const result = await submitUrlForIndexing("ya29.test", SITE, URL, {
      fetchFn: fn,
      sleepFn: async (ms) => { sleeps.push(ms); },
    });
    expect(result.status).toBe("submitted");
    expect(sleeps).toEqual([1000, 2000]);
    expect(calls).toHaveLength(4);
  });

  it("records pending (not failed, not submitted) when 429s persist after retries", async () => {
    const { fn } = queuedFetch([
      { status: 429, body: { error: { message: "Quota exceeded" } } },
      { status: 429, body: { error: { message: "Quota exceeded" } } },
      { status: 429, body: { error: { message: "Quota exceeded" } } },
    ]);
    const result = await submitUrlForIndexing("ya29.test", SITE, URL, { fetchFn: fn, sleepFn: async () => {} });
    expect(result.status).toBe("pending");
    expect(result.error).toMatch(/429/);
  });

  it("records failed on a non-quota Google error and never retries it", async () => {
    const { fn, calls } = queuedFetch([
      { status: 403, body: { error: { message: "The caller does not have permission" } } },
    ]);
    const result = await submitUrlForIndexing("ya29.test", SITE, URL, { fetchFn: fn, sleepFn: async () => {} });
    expect(result.status).toBe("failed");
    expect(result.error).toMatch(/does not have permission/);
    expect(calls).toHaveLength(1);
  });

  it("parses verdicts only from real inspect responses", () => {
    expect(parseVerdict(null)).toBeNull();
    expect(parseVerdict({})).toBeNull();
    expect(parseVerdict({ indexStatusResult: { verdict: "PASS", coverageState: "Indexed" } })?.verdict).toBe("PASS");
  });
});

describe("models", () => {
  it("rejects an IndexingSubmission with an unknown status", async () => {
    const bad = new IndexingSubmissionModel({
      article: new mongoose.Types.ObjectId(),
      url: "https://example.com/x",
      status: "pretend-submitted",
    });
    await expect(bad.validate()).rejects.toThrow();
    const ok = new IndexingSubmissionModel({
      article: new mongoose.Types.ObjectId(),
      url: "https://example.com/x",
      status: "skipped",
      error: "skipped: GSC not connected",
    });
    await expect(ok.validate()).resolves.toBeUndefined();
  });

  it("rejects a GoogleAccount without an encrypted refresh token", async () => {
    const bad = new GoogleAccountModel({ provider: "google", googleAccountId: "123", email: "a@example.com" });
    await expect(bad.validate()).rejects.toThrow();
  });

  it("marks an account expired when Google rejects the refresh token (stubbed)", async () => {
    if (!dbAvailable) return;
    const account = await GoogleAccountModel.create({
      provider: "google",
      googleAccountId: "phase7-test-123",
      email: "phase7-test@example.com",
      encryptedRefreshToken: encryptSecret("1//dead-refresh-token"),
      scopes: ["https://www.googleapis.com/auth/webmasters"],
      status: "active",
    });
    const { fn } = queuedFetch([
      { status: 400, body: { error: "invalid_grant", error_description: "Token has been expired or revoked." } },
    ]);
    const savedId = process.env.GOOGLE_CLIENT_ID;
    const savedSecret = process.env.GOOGLE_CLIENT_SECRET;
    process.env.GOOGLE_CLIENT_ID = "test-client-id";
    process.env.GOOGLE_CLIENT_SECRET = "test-client-secret";
    await expect(getAccessTokenForAccount(account, fn)).rejects.toThrow(/expired/);
    const fresh = await GoogleAccountModel.findById(account._id);
    expect(fresh?.status).toBe("expired");
    if (savedId !== undefined) process.env.GOOGLE_CLIENT_ID = savedId; else delete process.env.GOOGLE_CLIENT_ID;
    if (savedSecret !== undefined) process.env.GOOGLE_CLIENT_SECRET = savedSecret; else delete process.env.GOOGLE_CLIENT_SECRET;
  });
});

describe("indexing skip behaviour when GSC is not connected", () => {
  it("records skipped rows, never a fake submission", async () => {
    if (!dbAvailable) return;
    const category = await CategoryModel.create({ name: "Phase7 Test", slug: "phase7-test", description: "Phase 7 test category." });
    const article = await ArticleModel.create({
      title: "Phase7 Test Article",
      slug: "phase7-test-article",
      excerpt: "Test excerpt.",
      content: "Test content.",
      category: category._id,
      authorName: "NewsPulse AI Desk",
      authorBio: "Written with AI assistance.",
      seoTitle: "Phase7 Test Article",
      seoDescription: "Test description.",
      status: "published",
      publishedAt: new Date(),
    });
    const summary = await runIndexingForArticles([String(article._id)], {
      getAccount: async () => null,
    });
    expect(summary.attempted).toBe(1);
    expect(summary.skipped).toBe(1);
    expect(summary.submitted).toBe(0);
    const row = await IndexingSubmissionModel.findOne({ article: article._id });
    expect(row?.status).toBe("skipped");
    expect(row?.error).toMatch(/GSC not connected/);
    expect(row?.submittedAt).toBeNull();
    // A retry with GSC still unconnected updates the same row — no duplicate.
    const retry = await retryIndexingSubmission(String(row?._id), { getAccount: async () => null });
    expect(retry.skipped).toBe(1);
    expect(await IndexingSubmissionModel.countDocuments({ article: article._id })).toBe(1);
  });

  it("daily-runner index step honours not-connected (via the real indexer)", async () => {
    if (!dbAvailable) return;
    const article = await ArticleModel.findOne({ slug: "phase7-test-article" });
    expect(article).not.toBeNull();
    const job = await getOrCreateDailyJob(TEST_DATE);
    await ScheduledJobModel.updateOne(
      { _id: job._id },
      {
        $set: {
          "payload.progress": {
            ...emptyDailyProgress(),
            step: "index",
            selectedTopicIds: [],
            remainingTopicIds: [],
            outcomes: [
              {
                topicId: new mongoose.Types.ObjectId().toString(),
                topicTitle: "Phase7 Test Article",
                status: "success",
                articleId: String(article?._id),
                articleStatus: "published",
                qualityScore: 90,
                note: "published",
              },
            ],
            queuePublished: [],
            queueFailed: [],
          },
        },
      },
    );
    const fresh = await ScheduledJobModel.findById(job._id);
    const advanced = await advanceDailyJob(fresh!, {
      settings: DAILY_SETTINGS,
      indexFn: (ids, o) => runIndexingForArticles(ids, { ...o, getAccount: async () => null }),
    });
    expect(advanced.progress.step).toBe("report");
    expect(advanced.progress.indexing?.skipped).toBe(1);
    expect(advanced.progress.indexing?.submitted).toBe(0);
    expect(advanced.chunk).toMatch(/indexing:/);
    const reported = await advanceDailyJob(
      (await ScheduledJobModel.findById(job._id))!,
      { settings: DAILY_SETTINGS },
    );
    expect(reported.done).toBe(true);
    expect(reported.progress.result?.indexing?.skipped).toBe(1);
  });
});
