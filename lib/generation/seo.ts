/**
 * SEO metadata for a generated article, following the Professional SEO
 * Content Writer skill's references/seo-qa.md: SEO title <= 60 chars,
 * meta description 120–160 chars, short lowercase slug, primary +
 * secondary keywords, related entities, OG/Twitter metadata, and
 * Article/NewsArticle + BreadcrumbList JSON-LD that only states what the
 * article actually has (no image field when there is no image).
 */
import { slugify, siteUrl, buildArticleJsonLd, buildBreadcrumbJsonLd } from "../seo";

export interface GenerationSeoInput {
  title: string;
  excerpt: string;
  content: string;
  topicTitle: string;
  keywords: string[];
  imageUrl?: string | null;
}

export interface GenerationSeo {
  seoTitle: string;
  metaDescription: string;
  slug: string;
  primaryKeyword: string;
  secondaryKeywords: string[];
  relatedEntities: string[];
  og: { title: string; description: string; image: string | null; type: string };
  twitter: { card: string; title: string; description: string; image: string | null };
  jsonLd: Record<string, unknown>;
  breadcrumbJsonLd: Record<string, unknown>;
}

function truncateAtWord(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > max * 0.5 ? cut.slice(0, lastSpace) : cut).trim();
}

/** Capitalised multi-word phrases in the content = related entities (max 8). */
export function extractEntities(content: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const re = /\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)+)\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(content)) !== null && out.length < 8) {
    const entity = m[1].trim();
    const key = entity.toLowerCase();
    if (!seen.has(key) && entity.split(" ").length <= 4) {
      seen.add(key);
      out.push(entity);
    }
  }
  return out;
}

export function buildGenerationSeo(input: GenerationSeoInput): GenerationSeo {
  const primaryKeyword =
    input.keywords[0]?.trim() || input.topicTitle.trim() || input.title.trim();
  const secondaryKeywords = input.keywords.slice(1, 6).map((k) => k.trim()).filter(Boolean);
  const seoTitle = truncateAtWord(input.title, 60);
  const descriptionSource =
    input.excerpt.trim().length >= 60
      ? input.excerpt
      : `${input.title} — ${input.excerpt}`.trim();
  const metaDescription = truncateAtWord(descriptionSource, 160);
  const slug = slugify(input.title) || slugify(input.topicTitle);
  const imageUrl = input.imageUrl ?? null;
  const base = siteUrl();
  return {
    seoTitle,
    metaDescription,
    slug,
    primaryKeyword,
    secondaryKeywords,
    relatedEntities: extractEntities(input.content),
    og: { title: seoTitle, description: metaDescription, image: imageUrl, type: "article" },
    twitter: {
      card: imageUrl ? "summary_large_image" : "summary",
      title: seoTitle,
      description: metaDescription,
      image: imageUrl,
    },
    jsonLd: buildArticleJsonLd({
      title: input.title,
      description: metaDescription,
      url: `${base}/news/${slug}`,
      slug,
      datePublished: new Date().toISOString(),
      dateModified: new Date().toISOString(),
      authorName: "NewsPulse AI Desk",
      imageUrl,
    }),
    breadcrumbJsonLd: buildBreadcrumbJsonLd([
      { name: "Home", path: "/" },
      { name: "News", path: "/news" },
      { name: input.title, path: `/news/${slug}` },
    ]),
  };
}

export interface SeoValidation {
  ok: boolean;
  issues: string[];
}

/** Validate generated SEO metadata against the skill's limits. */
export function validateGenerationSeo(meta: GenerationSeo): SeoValidation {
  const issues: string[] = [];
  if (!meta.seoTitle) issues.push("SEO title is missing.");
  if (meta.seoTitle.length > 60) issues.push(`SEO title is ${meta.seoTitle.length} characters (max 60).`);
  if (!meta.metaDescription) issues.push("Meta description is missing.");
  if (meta.metaDescription.length > 160)
    issues.push(`Meta description is ${meta.metaDescription.length} characters (max 160).`);
  if (meta.metaDescription.length > 0 && meta.metaDescription.length < 50)
    issues.push("Meta description is very short (under 50 characters).");
  if (!meta.slug) issues.push("Slug is missing.");
  if (/[^a-z0-9-]/.test(meta.slug)) issues.push("Slug contains characters outside a-z, 0-9 and hyphens.");
  if (!meta.primaryKeyword) issues.push("Primary keyword is missing.");
  if (meta.secondaryKeywords.length === 0) issues.push("No secondary keywords.");
  return { ok: issues.length === 0, issues };
}
