/**
 * Google Search Console URL Inspection API — inspect + requestIndexing
 * (Phase 7).
 *
 * Verified shapes (WOC lib/google/search-console.ts uses the same calls
 * through the googleapis package; this module calls the REST endpoints
 * directly with the stored access token):
 *
 *   POST https://searchconsole.googleapis.com/v1/urlInspection/index:inspect
 *   POST https://searchconsole.googleapis.com/v1/urlInspection/index:requestIndexing
 *
 * Both take JSON `{ inspectionUrl, siteUrl }` under the
 * `https://www.googleapis.com/auth/webmasters` scope. inspect returns
 * `{ inspectionResult: { indexStatusResult: { verdict, coverageState,
 *   ... }, mobileUsabilityResult, ... } }`; requestIndexing returns an
 * (effectively empty) success body. A 200 from requestIndexing means
 * Google ACCEPTED the request — it is not a guarantee the URL will be
 * indexed.
 *
 * DO NOT use the Google Indexing API (indexing.googleapis.com) here: it
 * is officially only for JobPosting and BroadcastEvent (livestream)
 * pages, not news articles. For news the correct routes are the Google
 * News sitemap (already built, /news-sitemap.xml) + this URL Inspection
 * API requestIndexing.
 *
 * QUOTA: Google documents a default quota of 200 URL Inspection API
 * requests per day per Cloud project (inspect + requestIndexing share
 * it). NewsPulse submits at most 5 articles/day (2 calls each = 10/day),
 * far under the limit. A 429 is retried twice with exponential backoff;
 * if it still fails the URL is recorded "pending" (not failed, not
 * submitted) and the run continues with the next URL.
 *
 * If GSC is NOT connected, nothing here is called: the caller records
 * "skipped: GSC not connected" per article and NEVER fakes a submission.
 */
import { connectDB } from "../db";
import { logger } from "../logger";
import { logPublishingHistory } from "../admin";
import { GoogleAuthExpiredError, isGoogleAuthExpired } from "./oauth";
import {
  defaultPropertyUrl,
  getAccessTokenForAccount,
  getActiveGoogleAccount,
} from "./accounts";
import { ArticleModel } from "@/models/Article";
import {
  IndexingSubmissionModel,
  type IndexingStatus,
} from "@/models/IndexingSubmission";

export const URL_INSPECTION_BASE = "https://searchconsole.googleapis.com/v1/urlInspection/index";
export const INSPECT_URL = `${URL_INSPECTION_BASE}:inspect`;
export const REQUEST_INDEXING_URL = `${URL_INSPECTION_BASE}:requestIndexing`;

/** Max retries AFTER the first attempt, for 429s only. */
export const INDEXING_MAX_RETRIES = 2;

export interface InspectionVerdict {
  verdict: string | null;
  coverageState: string | null;
  robotsTxtState: string | null;
  indexingState: string | null;
  lastCrawlTime: string | null;
}

export interface SubmitUrlResult {
  status: IndexingStatus;
  inspectionResult: Record<string, unknown> | null;
  verdict: InspectionVerdict | null;
  /** Attempts spent on Google calls (inspect + requestIndexing combined). */
  attempts: number;
  error: string | null;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export interface IndexingCallOptions {
  fetchFn?: typeof fetch;
  sleepFn?: (ms: number) => Promise<void>;
  maxRetries?: number;
  baseDelayMs?: number;
}

class GoogleHttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "GoogleHttpError";
  }
}

function safeGoogleMessage(data: unknown, fallback: string): string {
  const err = (data as { error?: { message?: string } } | null)?.error;
  if (err && typeof err.message === "string" && err.message.length > 0) {
    return err.message.slice(0, 500);
  }
  return fallback;
}

/**
 * POST once, retrying ONLY 429 responses (maxRetries, exponential
 * backoff). Any other non-2xx status throws GoogleHttpError at once.
 * 401 is mapped to GoogleAuthExpiredError so the caller can mark the
 * account expired instead of recording a generic failure.
 */
async function postWithRetryOn429(
  url: string,
  accessToken: string,
  body: Record<string, string>,
  opts: IndexingCallOptions,
): Promise<{ data: Record<string, unknown>; attempts: number }> {
  const fetchFn = opts.fetchFn ?? fetch;
  const sleep = opts.sleepFn ?? defaultSleep;
  const maxRetries = opts.maxRetries ?? INDEXING_MAX_RETRIES;
  const baseDelayMs = opts.baseDelayMs ?? 1000;
  let attempt = 0;
  for (;;) {
    attempt += 1;
    let res: Response;
    try {
      res = await fetchFn(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
    } catch (err) {
      throw new GoogleHttpError(0, `Could not reach Google (${err instanceof Error ? err.message : String(err)}).`);
    }
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (res.status === 429) {
      if (attempt > maxRetries) {
        throw new GoogleHttpError(429, safeGoogleMessage(data, "Google rate limit exceeded (429)."));
      }
      logger.warn("google url inspection rate limited, backing off", { url, attempt });
      await sleep(baseDelayMs * 2 ** (attempt - 1));
      continue;
    }
    if (res.status === 401) throw new GoogleAuthExpiredError();
    if (!res.ok) {
      throw new GoogleHttpError(res.status, safeGoogleMessage(data, `Google API error (HTTP ${res.status}).`));
    }
    return { data, attempts: attempt };
  }
}

/** Inspect one URL. Returns Google's raw inspectionResult (or null). */
export async function inspectUrl(
  accessToken: string,
  siteUrl: string,
  url: string,
  opts: IndexingCallOptions = {},
): Promise<Record<string, unknown> | null> {
  const { data } = await postWithRetryOn429(INSPECT_URL, accessToken, { inspectionUrl: url, siteUrl }, opts);
  const result = (data as { inspectionResult?: Record<string, unknown> }).inspectionResult;
  return result ?? null;
}

/** Ask Google to (re)crawl one URL. Throws on failure (see postWithRetryOn429). */
export async function requestIndexing(
  accessToken: string,
  siteUrl: string,
  url: string,
  opts: IndexingCallOptions = {},
): Promise<void> {
  await postWithRetryOn429(REQUEST_INDEXING_URL, accessToken, { inspectionUrl: url, siteUrl }, opts);
}

export function parseVerdict(
  inspectionResult: Record<string, unknown> | null,
): InspectionVerdict | null {
  if (!inspectionResult) return null;
  const status = (inspectionResult.indexStatusResult ?? {}) as Record<string, unknown>;
  if (Object.keys(status).length === 0) return null;
  return {
    verdict: typeof status.verdict === "string" ? status.verdict : null,
    coverageState: typeof status.coverageState === "string" ? status.coverageState : null,
    robotsTxtState: typeof status.robotsTxtState === "string" ? status.robotsTxtState : null,
    indexingState: typeof status.indexingState === "string" ? status.indexingState : null,
    lastCrawlTime: typeof status.lastCrawlTime === "string" ? status.lastCrawlTime : null,
  };
}

/**
 * Submit one URL: inspect first, then requestIndexing unless Google
 * already reports it indexed (verdict PASS). Returns the outcome; never
 * throws for a per-URL problem — quota exhaustion becomes "pending",
 * other Google errors become "failed". Auth expiry propagates as
 * GoogleAuthExpiredError so the caller can mark the account expired.
 */
export async function submitUrlForIndexing(
  accessToken: string,
  siteUrl: string,
  url: string,
  opts: IndexingCallOptions = {},
): Promise<SubmitUrlResult> {
  let attempts = 0;
  let inspectionResult: Record<string, unknown> | null = null;
  try {
    const inspected = await inspectUrl(accessToken, siteUrl, url, opts);
    attempts += 1;
    inspectionResult = inspected;
    const verdict = parseVerdict(inspected);
    if (verdict?.verdict === "PASS") {
      return { status: "indexed", inspectionResult, verdict, attempts, error: null };
    }
    await requestIndexing(accessToken, siteUrl, url, opts);
    attempts += 1;
    return { status: "submitted", inspectionResult, verdict, attempts, error: null };
  } catch (err) {
    if (err instanceof GoogleAuthExpiredError || isGoogleAuthExpired(err)) throw err;
    if (err instanceof GoogleHttpError && err.status === 429) {
      return {
        status: "pending",
        inspectionResult,
        verdict: parseVerdict(inspectionResult),
        attempts: attempts + INDEXING_MAX_RETRIES,
        error: "Google rate limit (429) — quota exhausted after retries; will retry on the next run.",
      };
    }
    const message = err instanceof Error ? err.message : String(err);
    logger.error("url indexing submission failed", { url, error: message });
    return {
      status: "failed",
      inspectionResult,
      verdict: parseVerdict(inspectionResult),
      attempts: attempts + 1,
      error: message.slice(0, 500),
    };
  }
}

/** Public URL of a published article. */
export function publicArticleUrl(slug: string): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL ?? "https://automated-news-platform-two.vercel.app").replace(/\/$/, "");
  return `${base}/news/${slug}`;
}

export interface IndexingRunSummary {
  attempted: number;
  submitted: number;
  indexed: number;
  pending: number;
  failed: number;
  skipped: number;
  details: { articleId: string; url: string; status: IndexingStatus; error: string | null }[];
}

export interface RunIndexingOptions extends IndexingCallOptions {
  /** Injectable account/token resolution (tests pass a stub; production reads the DB). */
  getAccount?: () => Promise<{ accessToken: string; siteUrl: string } | null>;
  /** Injectable "not connected" reason (tests). Defaults to "skipped: GSC not connected". */
  notConnectedReason?: string;
}

function emptySummary(): IndexingRunSummary {
  return { attempted: 0, submitted: 0, indexed: 0, pending: 0, failed: 0, skipped: 0, details: [] };
}

async function recordSubmission(
  articleId: string,
  url: string,
  status: IndexingStatus,
  result: Pick<SubmitUrlResult, "inspectionResult" | "attempts" | "error"> | null,
  submittedAt: Date | null,
): Promise<void> {
  await IndexingSubmissionModel.findOneAndUpdate(
    { article: articleId, url },
    {
      $set: {
        status,
        inspectionResult: result?.inspectionResult ?? null,
        lastCheckedAt: new Date(),
        error: result?.error ?? null,
        submittedAt,
      },
      $inc: { attempts: result?.attempts ?? 1 },
    },
    { upsert: true, runValidators: true, setDefaultsOnInsert: true },
  );
}

/**
 * Submit every article URL in `articleIds` for indexing.
 *
 * - No active Google account (or an expired one): every URL is recorded
 *   "skipped: GSC not connected" (or "...authorization expired") in
 *   IndexingSubmission and the run continues — NEVER a fake submission.
 * - Otherwise: inspect + requestIndexing per URL, one row per URL, one
 *   PublishingHistory "indexed" audit row per URL.
 * - A single URL's failure never stops the batch.
 */
export async function runIndexingForArticles(
  articleIds: string[],
  opts: RunIndexingOptions = {},
): Promise<IndexingRunSummary> {
  await connectDB();
  const summary = emptySummary();
  if (articleIds.length === 0) return summary;

  const articles = await ArticleModel.find({ _id: { $in: articleIds } })
    .select("_id slug status")
    .lean();
  const byId = new Map(articles.map((a) => [String(a._id), a]));

  const resolveAccount =
    opts.getAccount ??
    (async (): Promise<{ accessToken: string; siteUrl: string } | null> => {
      const account = await getActiveGoogleAccount();
      if (!account) return null;
      const { accessToken } = await getAccessTokenForAccount(account, opts.fetchFn);
      return { accessToken, siteUrl: account.propertyUrl ?? defaultPropertyUrl() };
    });

  let account: { accessToken: string; siteUrl: string } | null = null;
  let notConnectedReason = opts.notConnectedReason ?? "skipped: GSC not connected";
  try {
    account = await resolveAccount();
  } catch (err) {
    if (err instanceof GoogleAuthExpiredError || isGoogleAuthExpired(err)) {
      notConnectedReason = "skipped: Google authorization expired — reconnect the account in /admin/google";
    } else {
      throw err;
    }
  }

  for (const articleId of articleIds) {
    const article = byId.get(articleId);
    if (!article) continue;
    const url = publicArticleUrl(article.slug);
    summary.attempted += 1;
    if (!account) {
      await recordSubmission(articleId, url, "skipped", { inspectionResult: null, attempts: 0, error: notConnectedReason }, null);
      summary.skipped += 1;
      summary.details.push({ articleId, url, status: "skipped", error: notConnectedReason });
      logger.info("indexing skipped: GSC not connected", { articleId, url });
      continue;
    }
    let result: SubmitUrlResult;
    try {
      result = await submitUrlForIndexing(account.accessToken, account.siteUrl, url, opts);
    } catch (err) {
      if (err instanceof GoogleAuthExpiredError || isGoogleAuthExpired(err)) {
        const reason = "skipped: Google authorization expired — reconnect the account in /admin/google";
        await recordSubmission(articleId, url, "skipped", { inspectionResult: null, attempts: 0, error: reason }, null);
        summary.skipped += 1;
        summary.details.push({ articleId, url, status: "skipped", error: reason });
        // The account is dead for the rest of this run too.
        account = null;
        notConnectedReason = reason;
        continue;
      }
      throw err;
    }
    const submittedAt = result.status === "submitted" || result.status === "indexed" ? new Date() : null;
    await recordSubmission(articleId, url, result.status, result, submittedAt);
    summary[result.status] += 1;
    summary.details.push({ articleId, url, status: result.status, error: result.error });
    await logPublishingHistory(
      articleId,
      "indexed",
      "system",
      result.status === "submitted"
        ? `Submitted to Google Search Console for indexing (${url}).`
        : result.status === "indexed"
          ? `Google Search Console reports this URL as already indexed (${url}).`
          : result.status === "pending"
            ? `Indexing request deferred — Google rate limit (429) (${url}).`
            : `Indexing submission failed: ${result.error ?? "unknown error"} (${url}).`,
    );
  }
  return summary;
}

/** Re-run indexing for one failed/pending/skipped submission (manual retry from /admin/indexing). */
export async function retryIndexingSubmission(
  submissionId: string,
  opts: RunIndexingOptions = {},
): Promise<IndexingRunSummary> {
  await connectDB();
  const submission = await IndexingSubmissionModel.findById(submissionId);
  if (!submission) throw new Error("Indexing submission not found.");
  return runIndexingForArticles([String(submission.article)], opts);
}
