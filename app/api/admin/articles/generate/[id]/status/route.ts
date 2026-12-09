/**
 * GET /api/admin/articles/generate/[id]/status — generation-run status.
 * `id` is a GenerationLog id; returns the log plus the article it
 * produced (if any). Lets the admin UI show "Generate" results and the
 * honest ai_not_configured / research_insufficient states.
 */
import { NextResponse } from "next/server";
import { Types } from "mongoose";
import { connectDB } from "@/lib/db";
import { handleApiError, requireAdminCapability } from "@/lib/admin";
import { GenerationLogModel } from "@/models/GenerationLog";
import { notFound } from "@/lib/errors";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  try {
    await requireAdminCapability("articles.manage");
    await connectDB();
    const { id } = await ctx.params;
    if (!Types.ObjectId.isValid(id)) throw notFound("Generation log not found.");
    const log = await GenerationLogModel.findById(id)
      .populate("topic", "title")
      .populate("article", "title slug status qualityScore")
      .lean();
    if (!log) throw notFound("Generation log not found.");
    const article = log.article as unknown as {
      _id?: unknown;
      title?: string;
      slug?: string;
      status?: string;
      qualityScore?: number | null;
    } | null;
    return NextResponse.json({
      ok: true,
      generationLog: {
        id: String(log._id),
        topic: log.topic
          ? { id: String((log.topic as { _id: unknown })._id), title: (log.topic as { title?: string }).title }
          : null,
        article: article
          ? {
              id: String(article._id),
              title: article.title,
              slug: article.slug,
              status: article.status,
              qualityScore: article.qualityScore ?? null,
            }
          : null,
        model: log.model,
        status: log.status,
        qualityScore: log.qualityScore,
        checks: log.checks ?? {},
        durationMs: log.durationMs,
        error: log.error,
        createdAt: log.createdAt,
        updatedAt: log.updatedAt,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
