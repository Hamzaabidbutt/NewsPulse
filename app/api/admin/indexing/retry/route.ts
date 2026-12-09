/**
 * POST /api/admin/indexing/retry — re-run indexing for one failed /
 * pending / skipped submission. Admin/editor (articles.manage).
 * Body: { submissionId }. Returns the run summary; a retry never
 * creates a duplicate submission row (same article+url upsert).
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, requireAdminCapability } from "@/lib/admin";
import { retryIndexingSubmission } from "@/lib/google/indexing";

const BodySchema = z.object({ submissionId: z.string().min(1) });

export async function POST(req: Request) {
  try {
    await requireAdminCapability("articles.manage");
    const body = BodySchema.parse(await req.json());
    const summary = await retryIndexingSubmission(body.submissionId);
    return NextResponse.json({ ok: true, summary });
  } catch (err) {
    return handleApiError(err);
  }
}
