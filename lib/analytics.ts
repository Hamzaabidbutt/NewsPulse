/**
 * Analytics aggregates — shared by GET /api/admin/analytics and the
 * /admin/analytics server page. All numbers come from the DB; Google
 * Search Console is not connected, and this module never invents traffic.
 */
import { connectDB } from "./db";
import { ArticleModel } from "@/models/Article";
import { CategoryModel } from "@/models/Category";
import { GenerationLogModel } from "@/models/GenerationLog";

export interface AnalyticsData {
  byCategory: { categoryId: string; categoryName: string; count: number }[];
  daily: { date: string; count: number }[];
  topArticles: { id: string; title: string; slug: string; viewCount: number; publishedAt: Date | null }[];
  failedGenerations: number;
  totalPublished: number;
  googleSearchConsole: { connected: boolean; message: string };
}

export async function getAnalytics(): Promise<AnalyticsData> {
  await connectDB();
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  thirtyDaysAgo.setHours(0, 0, 0, 0);
  const [byCategoryRaw, dailyRaw, topArticles, categories, failedGenerations] = await Promise.all([
    ArticleModel.aggregate([
      { $match: { status: "published" } },
      { $group: { _id: "$category", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]),
    ArticleModel.aggregate([
      { $match: { status: "published", publishedAt: { $gte: thirtyDaysAgo } } },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m-%d", date: "$publishedAt" } },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    ArticleModel.find({ status: "published" })
      .sort({ viewCount: -1 })
      .limit(10)
      .select("title slug viewCount publishedAt")
      .lean(),
    CategoryModel.find({}).sort({ order: 1 }).select("slug name").lean(),
    GenerationLogModel.countDocuments({ status: "failed" }),
  ]);
  const categoryName = new Map(categories.map((c) => [String(c._id), c.name]));
  const byCategory = byCategoryRaw.map((row) => ({
    categoryId: String(row._id),
    categoryName: categoryName.get(String(row._id)) ?? "Unknown",
    count: row.count as number,
  }));
  const dailyMap = new Map<string, number>(dailyRaw.map((r) => [r._id as string, r.count as number]));
  const daily: { date: string; count: number }[] = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    daily.push({ date: key, count: dailyMap.get(key) ?? 0 });
  }
  return {
    byCategory,
    daily,
    topArticles: topArticles.map((a) => ({
      id: String(a._id),
      title: a.title,
      slug: a.slug,
      viewCount: a.viewCount,
      publishedAt: a.publishedAt,
    })),
    failedGenerations,
    totalPublished: byCategory.reduce((sum, c) => sum + c.count, 0),
    googleSearchConsole: {
      connected: false,
      message:
        "Google Search Console is not connected. Connect a Google account in the site settings to see real impressions, clicks and indexing data — no traffic numbers are shown until then.",
    },
  };
}
