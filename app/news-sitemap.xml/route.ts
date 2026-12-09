import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { ArticleModel } from "@/models/Article";
import { siteUrl } from "@/lib/seo";

/**
 * Google News sitemap: articles published in the last 2 days only, in the
 * Google News sitemap format. Empty (but valid) when nothing is that fresh
 * — never padded with older or invented stories.
 */
export const dynamic = "force-dynamic";

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export async function GET() {
  const base = siteUrl();
  const cutoff = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
  let urls = "";
  try {
    await connectDB();
    const articles = await ArticleModel.find({
      status: "published",
      publishedAt: { $gte: cutoff },
    })
      .select("title slug publishedAt")
      .sort({ publishedAt: -1 })
      .limit(1000)
      .lean();
    urls = articles
      .map(
        (a) => `  <url>
    <loc>${escapeXml(`${base}/news/${a.slug}`)}</loc>
    <news:news>
      <news:publication>
        <news:name>NewsPulse</news:name>
        <news:language>en</news:language>
      </news:publication>
      <news:publication_date>${(a.publishedAt ?? a.updatedAt).toISOString()}</news:publication_date>
      <news:title>${escapeXml(a.title)}</news:title>
    </news:news>
  </url>`,
      )
      .join("\n");
  } catch {
    // Valid empty sitemap if the DB is briefly down.
  }
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${urls}
</urlset>`;
  return new NextResponse(xml, {
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  });
}
