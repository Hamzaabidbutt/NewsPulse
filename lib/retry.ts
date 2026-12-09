/**
 * Retry helpers — shared by the OpenAI call, the RSS fetches, and the
 * automation runner. No new dependency; sleeps are injectable so tests
 * never wait on a real timer.
 */

/** True when the error looks like a 429 rate-limit (OpenAI SDK errors carry `status: 429`). */
export function isRateLimitError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { status?: unknown; code?: unknown; message?: unknown };
  if (e.status === 429 || e.code === 429) return true;
  const message = typeof e.message === "string" ? e.message : "";
  return /429|rate limit|rate_limit|too many requests/i.test(message);
}

export interface RetryOn429Options {
  /** Retries after the first attempt. Default 2. */
  maxRetries?: number;
  /** Base delay before the first retry; doubled per attempt. Default 1000 ms. */
  baseDelayMs?: number;
  /** Injectable sleep (tests pass a recorder that returns immediately). */
  sleepFn?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Run `fn`, retrying ONLY on 429 rate-limit errors (max `maxRetries`
 * retries, exponential backoff). Any other error is rethrown at once —
 * a 401/404/500 is not a rate limit and retrying it only wastes quota.
 */
export async function withRetryOn429<T>(
  fn: () => Promise<T>,
  opts: RetryOn429Options = {},
): Promise<T> {
  const maxRetries = opts.maxRetries ?? 2;
  const baseDelayMs = opts.baseDelayMs ?? 1000;
  const sleep = opts.sleepFn ?? defaultSleep;
  let attempt = 0;
  for (;;) {
    try {
      return await fn();
    } catch (err) {
      if (!isRateLimitError(err) || attempt >= maxRetries) throw err;
      attempt += 1;
      await sleep(baseDelayMs * 2 ** (attempt - 1));
    }
  }
}

/**
 * Exponential backoff for ScheduledJob retries: attempt 1 -> 60 s,
 * attempt 2 -> 120 s, attempt 3 -> 240 s, capped at 4 hours. Pure, so
 * tests can assert the schedule without waiting.
 */
export function retryDelayMs(attempts: number, baseMs = 60_000, capMs = 4 * 3_600_000): number {
  if (attempts < 1) return baseMs;
  return Math.min(capMs, baseMs * 2 ** (attempts - 1));
}

/** Absolute `runAt` for the next retry after `attempts` attempts. */
export function nextRetryAt(attempts: number, from = new Date()): Date {
  return new Date(from.getTime() + retryDelayMs(attempts));
}
