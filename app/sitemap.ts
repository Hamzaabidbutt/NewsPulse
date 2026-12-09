import type { MetadataRoute } from "next";
import { connectDB } from "@/lib/db";
import { ArticleModel } from "@/models/Article";
import { buildSitemapEntry, siteUrl } from "@/lib/seo";
import { CATEGORIES } from "@/lib/categories";

/**
 * Dynamic sitemap: homepage, the 12 category pages, and every published
 * article. Reads the DB at request time (dynamic) — never prerendered
 * with a stale article list.
 */
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const entries: MetadataRoute.Sitemap = [
    { url: `${base}/`, lastModified: new Date(), changeFrequency: "always", priority: 1 },
    ...CATEGORIES.map((c) => ({
      url: `${base}/category/${c.slug}`,
      lastModified: new Date(),
      changeFrequency: "daily" as const,
      priority: 0.7,
    })),
  ];
  try {
    await connectDB();
    const articles = await ArticleModel.find({ status: "published" })
      .select("slug updatedAt")
      .sort({ publishedAt: -1 })
      .limit(5000)
      .lean();
    for (const a of articles) {
      entries.push(buildSitemapEntry({ slug: a.slug, updatedAt: a.updatedAt, kind: "news" }));
    }
  } catch {
    // Sitemap still serves the static pages if the DB is briefly down.
  }
  return entries;
}
