/**
 * POST /api/admin/indexing/run — one-time backfill: submit every published
 * article for Google indexing. Admin/editor (articles.manage).
 * Body: {} (empty). Returns the run summary.
 *
 * The daily job only indexes the articles it publishes in that run, so
 * articles published before Search Console was connected have no
 * submission rows. This route closes that gap by reusing
 * runIndexingForArticles (inspect + requestIndexing per URL, one
 * IndexingSubmission row per URL, upsert — safe to re-run). Google's URL
 * Inspection API quota is 200 requests/day per Cloud project; a full
 * backfill of ~30 articles costs ~60 calls.
 */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { handleApiError, requireAdminCapability } from "@/lib/admin";
import { ArticleModel } from "@/models/Article";
import { runIndexingForArticles } from "@/lib/google/indexing";

export async function POST() {
  try {
    await requireAdminCapability("articles.manage");
    await connectDB();
    const articles = await ArticleModel.find({ status: "published" })
      .select("_id")
      .sort({ publishedAt: 1 })
      .lean();
    const ids = articles.map((a) => String(a._id));
    const summary = await runIndexingForArticles(ids);
    return NextResponse.json({ ok: true, attempted: ids.length, summary });
  } catch (err) {
    return handleApiError(err);
  }
}
