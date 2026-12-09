/**
 * SEO helpers for NewsPulse, following the Professional SEO Content Writer
 * skill's rules: honest metadata, no fabricated data, slugs derived from
 * the real title, JSON-LD that only states what the article actually has.
 */

export const SITE_NAME = "NewsPulse";

/** Public base URL of the site. Falls back to localhost for local dev. */
export function siteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  return raw.replace(/\/$/, "");
}

/** URL-safe slug from a title: lowercase, spaces to hyphens, no punctuation. */
export function slugify(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
}

/** Estimated reading time in whole minutes (200 wpm), minimum 1. */
export function readingTimeMinutes(content: string): number {
  const words = content
    .replace(/[#>*`\[\]()!]/g, " ")
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}

export interface TocEntry {
  id: string;
  text: string;
  level: 2 | 3;
}

/**
 * Extract a table of contents from markdown or HTML content (H2/H3 only).
 * IDs match the anchors the markdown renderer generates (slugified text).
 */
export function extractToc(content: string): TocEntry[] {
  const entries: TocEntry[] = [];
  const mdHeading = /^(#{2,3})\s+(.+?)\s*$/gm;
  let m: RegExpExecArray | null;
  while ((m = mdHeading.exec(content)) !== null) {
    const level = m[1].length === 2 ? 2 : 3;
    const text = m[2].replace(/[*`\[\]()]/g, "").trim();
    if (text) entries.push({ id: slugify(text), text, level: level as 2 | 3 });
  }
  // HTML headings (for content stored as HTML rather than markdown).
  const htmlHeading = /<h([23])[^>]*>(.*?)<\/h\1>/gi;
  while ((m = htmlHeading.exec(content)) !== null) {
    const text = m[2].replace(/<[^>]+>/g, "").trim();
    if (text) {
      entries.push({
        id: slugify(text),
        text,
        level: (Number(m[1]) === 2 ? 2 : 3) as 2 | 3,
      });
    }
  }
  return entries;
}

export interface ArticleJsonLdInput {
  title: string;
  description: string;
  url: string;
  slug: string;
  datePublished: string;
  dateModified: string;
  authorName: string;
  imageUrl?: string | null;
  categoryName?: string;
}

/** NewsArticle JSON-LD. Only includes an image when one actually exists. */
export function buildArticleJsonLd(input: ArticleJsonLdInput): Record<string, unknown> {
  const base = siteUrl();
  const jsonLd: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: input.title,
    description: input.description,
    mainEntityOfPage: { "@type": "WebPage", "@id": input.url },
    datePublished: input.datePublished,
    dateModified: input.dateModified,
    author: { "@type": "Person", name: input.authorName },
    publisher: {
      "@type": "Organization",
      name: SITE_NAME,
      url: base,
      logo: { "@type": "ImageObject", url: `${base}/logo.png` },
    },
  };
  if (input.imageUrl) jsonLd.image = [input.imageUrl];
  if (input.categoryName) jsonLd.articleSection = input.categoryName;
  return jsonLd;
}

/** BreadcrumbList JSON-LD for an article page. */
export function buildBreadcrumbJsonLd(
  items: { name: string; path: string }[],
): Record<string, unknown> {
  const base = siteUrl();
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      item: `${base}${item.path}`,
    })),
  };
}

export interface SitemapEntryInput {
  slug: string;
  updatedAt: Date | string;
  /** "news" pages live under /news/<slug>; anything else under /<slug>. */
  kind?: "news" | "page";
}

/** One sitemap entry for an article or a static page. */
export function buildSitemapEntry(input: SitemapEntryInput): {
  url: string;
  lastModified: Date;
  changeFrequency: "daily" | "weekly";
  priority: number;
} {
  const base = siteUrl();
  const path = input.kind === "news" ? `/news/${input.slug}` : `/${input.slug}`;
  return {
    url: `${base}${path}`,
    lastModified: input.updatedAt instanceof Date ? input.updatedAt : new Date(input.updatedAt),
    changeFrequency: input.kind === "news" ? "daily" : "weekly",
    priority: input.kind === "news" ? 0.8 : 0.5,
  };
}
