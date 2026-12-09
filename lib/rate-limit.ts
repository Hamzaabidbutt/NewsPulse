/**
 * Simple in-memory rate limiter (Phase 2 — the WOC limiter was not
 * carried over in Phase 1).
 *
 * Per-process, per-key fixed windows. Good enough for auth-adjacent and
 * mutating admin routes on a single instance; it is NOT a distributed
 * limiter — on multi-instance deploys this must move to Redis/Upstash.
 * Keys are never secrets: caller-supplied identifiers (IP, user id).
 */

interface WindowEntry {
  count: number;
  resetAt: number;
}

const windows = new Map<string, WindowEntry>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
  limit: number;
}

/** Check (and consume) one hit against `limit` per `windowMs` for `key`. */
export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
  now = Date.now(),
): RateLimitResult {
  const entry = windows.get(key);
  if (!entry || entry.resetAt <= now) {
    const resetAt = now + windowMs;
    windows.set(key, { count: 1, resetAt });
    return { allowed: true, remaining: limit - 1, resetAt, limit };
  }
  if (entry.count >= limit) {
    return { allowed: false, remaining: 0, resetAt: entry.resetAt, limit };
  }
  entry.count += 1;
  return { allowed: true, remaining: limit - entry.count, resetAt: entry.resetAt, limit };
}

/** Test/maintenance helper: clear all windows (and one key). */
export function resetRateLimits(key?: string): void {
  if (key) windows.delete(key);
  else windows.clear();
}

/** Best-effort client key from a request: forwarded-for first hop, else a fallback. */
export function clientKey(req: Request, fallback = "unknown"): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || fallback;
  const realIp = req.headers.get("x-real-ip");
  if (realIp) return realIp.trim();
  return fallback;
}

/** Presets used by the routes. */
export const RATE_LIMITS = {
  /** Login / auth-adjacent: 10 attempts per 15 minutes per IP. */
  auth: { limit: 10, windowMs: 15 * 60 * 1000 },
  /** Mutating admin actions: 60 per minute per user. */
  adminMutations: { limit: 60, windowMs: 60 * 1000 },
} as const;
