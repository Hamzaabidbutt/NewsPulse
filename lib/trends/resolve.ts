/**
 * Redirect resolver — turn a Google News redirect link into the direct
 * publisher URL by following the HTTP redirect chain server-side.
 *
 * HONEST FINDING (verified live 2026-12-03 against real stored links):
 * Google News RSS article links (`news.google.com/rss/articles/CBMi...`)
 * do NOT 302 to the publisher. The first hop 302s to the same URL with
 * locale params appended (`?oc=5&hl=en-US&gl=US&ceid=US:en`), and the
 * second hop returns HTTP 200 with Google's JavaScript app shell — the
 * publisher URL is not in the HTML at all; the app loads the article
 * (and the outbound link) via client-side XHR afterwards. There is no
 * server-side redirect to follow, and the CBMi token itself carries no
 * publisher URL in plain text (base64url-decoded, it is an opaque
 * reference). So for these links resolution FAILS by design of Google's
 * endpoint, and the caller must keep the redirect link and mark the
 * source unusable for generation (see below) — never invent a
 * publisher URL from the headline or the publisher name.
 *
 * The resolver is still correct and useful for any link that DOES
 * redirect server-side (short links, publisher redirects, future
 * Google News formats): it follows up to `maxHops` 3xx responses and
 * only accepts a final URL that leaves news.google.com.
 */
import { logger } from "../logger";

/** Browser user-agent: Google serves the redirect chain to browsers; a bot UA gets the same chain, but the browser UA is the honest client here. */
export const BROWSER_UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

export const MAX_RESOLVE_HOPS = 5;
export const RESOLVE_TIMEOUT_MS = 10_000;

export function isGoogleNewsUrl(url: string): boolean {
  try {
    return new URL(url).hostname.toLowerCase().endsWith("news.google.com");
  } catch {
    return false;
  }
}

export type ResolveResult =
  | { ok: true; url: string; hops: number }
  | { ok: false; reason: string; hops: number };

export interface ResolveOptions {
  fetchFn?: typeof fetch;
  timeoutMs?: number;
  maxHops?: number;
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/**
 * Follow the redirect chain of `url` manually (one fetch per hop, so
 * the chain is observable and bounded). Success = a final non-redirect
 * response whose URL is an http(s) URL NOT on news.google.com.
 * Failure reasons are specific so the caller can log honestly.
 * The response body is never read — the final body is cancelled
 * immediately, so a 600 KB interstitial costs one header round-trip,
 * not a download.
 */
export async function resolveRedirectUrl(url: string, opts: ResolveOptions = {}): Promise<ResolveResult> {
  const fetchFn = opts.fetchFn ?? fetch;
  const timeoutMs = opts.timeoutMs ?? RESOLVE_TIMEOUT_MS;
  const maxHops = opts.maxHops ?? MAX_RESOLVE_HOPS;
  let current = url;
  let hops = 0;
  for (;;) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let res: Response;
    try {
      res = await fetchFn(current, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: { "User-Agent": BROWSER_UA, Accept: "text/html,application/xhtml+xml" },
      });
    } catch (err) {
      clearTimeout(timer);
      const message = err instanceof Error ? err.message : String(err);
      return { ok: false, reason: `fetch failed: ${message}`, hops };
    } finally {
      clearTimeout(timer);
    }
    if (REDIRECT_STATUSES.has(res.status)) {
      const location = res.headers.get("location");
      if (!location) {
        return { ok: false, reason: `redirect (HTTP ${res.status}) without a Location header`, hops };
      }
      let next: string;
      try {
        next = new URL(location, current).toString();
      } catch {
        return { ok: false, reason: `unparsable redirect Location: ${location}`, hops };
      }
      hops += 1;
      if (hops > maxHops) {
        return { ok: false, reason: `too many redirects (>${maxHops} hops)`, hops };
      }
      current = next;
      continue;
    }
    // Final response (any status — a 404/403 publisher page is still a
    // real publisher URL; the research fetch will judge it later).
    try {
      await res.body?.cancel();
    } catch {
      // Ignore — the body may already be consumed/closed in stubs.
    }
    let finalUrl: URL;
    try {
      finalUrl = new URL(current);
    } catch {
      return { ok: false, reason: `final URL is not a valid URL: ${current}`, hops };
    }
    if (finalUrl.protocol !== "http:" && finalUrl.protocol !== "https:") {
      return { ok: false, reason: `final URL is not http(s): ${current}`, hops };
    }
    if (isGoogleNewsUrl(current)) {
      return {
        ok: false,
        reason:
          "Google News returned its JavaScript interstitial instead of redirecting to the publisher (no server-side redirect to the article exists for this link)",
        hops,
      };
    }
    return { ok: true, url: current, hops };
  }
}

/**
 * Resolve many URLs with bounded concurrency (default 5 at a time) so
 * a 129-link backfill does not open 129 simultaneous connections.
 * Results keep input order: `{ input, result }[]`.
 */
export async function resolveUrls(
  urls: string[],
  opts: ResolveOptions & { concurrency?: number } = {},
): Promise<{ input: string; result: ResolveResult }[]> {
  const concurrency = Math.max(1, opts.concurrency ?? 5);
  const out: { input: string; result: ResolveResult }[] = new Array(urls.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(concurrency, urls.length) }, async () => {
    while (next < urls.length) {
      const i = next;
      next += 1;
      const input = urls[i];
      try {
        out[i] = { input, result: await resolveRedirectUrl(input, opts) };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        logger.warn("redirect resolution threw (treated as failure)", { url: input, error: message });
        out[i] = { input, result: { ok: false, reason: message, hops: 0 } };
      }
    }
  });
  await Promise.all(workers);
  return out;
}
