import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { ArticleModel } from "@/models/Article";
import { siteUrl } from "@/lib/seo";

/**
 * RSS 2.0 feed of the latest 50 published articles. Valid (but empty of
 * items) when nothing is published yet — never padded with invented items.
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
  let items = "";
  try {
    await connectDB();
    const articles = await ArticleModel.find({ status: "published" })
      .select("title slug excerpt publishedAt")
      .sort({ publishedAt: -1 })
      .limit(50)
      .lean();
    items = articles
      .map(
        (a) => `    <item>
      <title>${escapeXml(a.title)}</title>
      <link>${escapeXml(`${base}/news/${a.slug}`)}</link>
      <guid isPermaLink="true">${escapeXml(`${base}/news/${a.slug}`)}</guid>
      <description>${escapeXml(a.excerpt)}</description>
      <pubDate>${(a.publishedAt ?? a.updatedAt).toUTCString()}</pubDate>
    </item>`,
      )
      .join("\n");
  } catch {
    // Valid empty feed if the DB is briefly down.
  }
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>NewsPulse — Latest News</title>
    <link>${escapeXml(base)}</link>
    <description>Latest breaking news, in-depth analysis and verified stories from NewsPulse.</description>
    <language>en</language>
${items}
  </channel>
</rss>`;
  return new NextResponse(xml, {
    headers: { "Content-Type": "application/rss+xml; charset=utf-8" },
  });
}
