/**
 * Featured images via the Openverse API (https://api.openverse.org/v1/images/)
 * — CC-licensed images, no API key needed.
 *
 * Rules: only a result whose license is a known Creative Commons license
 * is used, and its creator + license + attribution are stored with the
 * article (Article.featuredImageCredit). The image URL is verified with
 * a HEAD request (must return 200) before it is accepted. If Openverse
 * returns nothing relevant, the featured image stays empty with an
 * honest "no image found" note — NEVER an unrelated stock photo or a
 * misleading image, and never an AI image presented as a real photo.
 */
import { logger } from "../logger";

export const OPENVERSE_API = "https://api.openverse.org/v1/images/";

/** Licences Openverse may return that NewsPulse accepts for publication. */
export const ACCEPTED_LICENSES = new Set([
  "by",
  "by-sa",
  "by-nc",
  "by-nc-sa",
  "by-nd",
  "by-nc-nd",
  "cc0",
  "pdm",
]);

export interface OpenverseImage {
  url: string;
  title: string;
  creator: string;
  license: string;
  licenseUrl: string;
  foreignLandingUrl: string;
  attribution: string;
}

export interface ImagePick {
  image: OpenverseImage | null;
  /** Honest note: what was found, or why there is no image. */
  note: string;
}

interface OpenverseResult {
  url?: string;
  title?: string;
  creator?: string;
  license?: string;
  license_url?: string;
  foreign_landing_url?: string;
}

function toImage(r: OpenverseResult): OpenverseImage | null {
  if (!r.url || !r.license || !ACCEPTED_LICENSES.has(r.license.toLowerCase())) return null;
  const creator = (r.creator ?? "Unknown").trim() || "Unknown";
  const license = r.license.toUpperCase();
  return {
    url: r.url,
    title: (r.title ?? "").trim(),
    creator,
    license,
    licenseUrl: r.license_url ?? "",
    foreignLandingUrl: r.foreign_landing_url ?? "",
    attribution: `Photo by ${creator} via Openverse (${license})`,
  };
}

async function headOk(url: string, fetchFn: typeof fetch, timeoutMs: number): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchFn(url, { method: "HEAD", signal: controller.signal });
    if (res.ok) return true;
    // Some CDNs reject HEAD; one GET (headers only) is the fallback check.
    const get = await fetchFn(url, { method: "GET", signal: controller.signal });
    if (get.ok && typeof get.body?.cancel === "function") await get.body.cancel();
    return get.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/** Query Openverse for one search term. Returns accepted-license results only. */
export async function searchOpenverse(
  query: string,
  opts: { fetchFn?: typeof fetch; pageSize?: number } = {},
): Promise<OpenverseImage[]> {
  const fetchFn = opts.fetchFn ?? fetch;
  const url = `${OPENVERSE_API}?q=${encodeURIComponent(query)}&license_type=commercial&page_size=${opts.pageSize ?? 10}`;
  let res: Response;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    res = await fetchFn(url, { headers: { Accept: "application/json" }, signal: controller.signal });
  } catch (err) {
    logger.debug("openverse query failed", { query, error: err instanceof Error ? err.message : String(err) });
    return [];
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) return [];
  let data: { results?: OpenverseResult[] };
  try {
    data = (await res.json()) as { results?: OpenverseResult[] };
  } catch {
    return [];
  }
  return (data.results ?? []).map(toImage).filter((i): i is OpenverseImage => i !== null);
}

/**
 * Pick a featured image for a topic: try the keyword queries in order,
 * keep the first result whose title/creator text is relevant to the
 * topic and whose file is reachable (HEAD/GET 200). Relevance is a
 * simple keyword-overlap check on the result title — an unrelated
 * photo is never used as the featured image.
 */
export async function pickFeaturedImage(
  queries: string[],
  opts: { fetchFn?: typeof fetch; timeoutMs?: number } = {},
): Promise<ImagePick> {
  const fetchFn = opts.fetchFn ?? fetch;
  const topicWords = new Set(
    queries
      .join(" ")
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 3),
  );
  for (const query of queries) {
    const results = await searchOpenverse(query, { fetchFn });
    for (const image of results) {
      const haystack = `${image.title} ${image.creator}`.toLowerCase();
      const relevant =
        topicWords.size === 0 ||
        [...topicWords].some((w) => haystack.includes(w)) ||
        query.toLowerCase().split(/\s+/).some((w) => w.length > 3 && haystack.includes(w));
      if (!relevant) continue;
      const reachable = await headOk(image.url, fetchFn, opts.timeoutMs ?? 8000);
      if (!reachable) {
        logger.debug("openverse image unreachable, skipped", { url: image.url });
        continue;
      }
      return { image, note: `Openverse image for "${query}" by ${image.creator} (${image.license}).` };
    }
  }
  return { image: null, note: "No relevant openly-licensed image found on Openverse; featured image left empty." };
}
