/**
 * GET /api/cron/daily — Vercel Cron entry point (see vercel.json: one
 * daily trigger, 06:00 UTC).
 *
 * LIGHTWEIGHT BY DESIGN: this handler only creates (or reuses, by
 * idempotencyKey `daily-<YYYY-MM-DD>`) the day's ScheduledJob and
 * returns 200 immediately. It NEVER runs discovery/generation — that
 * work happens in the runner (POST /api/admin/automation/run), which
 * processes the job in resumable chunks. A cron handler that ran the
 * whole pipeline would blow Vercel's Hobby function limits.
 *
 * Auth: Vercel sends `Authorization: Bearer <CRON_SECRET>`; a matching
 * `x-cron-secret` header is also accepted for manual curl testing.
 * Missing/wrong secret -> 401. CRON_SECRET unset -> 401 (misconfigured).
 */
import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { isCronAuthorized } from "@/lib/automation/cron-auth";
import { getOrCreateDailyJob } from "@/lib/automation/daily";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!isCronAuthorized(req)) {
    return NextResponse.json(
      { ok: false, error: { code: "unauthorized", message: "Missing or invalid cron secret." } },
      { status: 401 },
    );
  }
  try {
    await connectDB();
    const { ScheduledJobModel } = await import("@/models/ScheduledJob");
    const existing = await ScheduledJobModel.findOne({ idempotencyKey: `daily-${new Date().toISOString().slice(0, 10)}` }).select("_id").lean();
    const job = await getOrCreateDailyJob(new Date());
    const created = !existing;
    logger.info("cron daily: job ready", { jobId: String(job._id), idempotencyKey: job.idempotencyKey, status: job.status });
    return NextResponse.json({
      ok: true,
      jobId: String(job._id),
      idempotencyKey: job.idempotencyKey,
      kind: job.kind,
      status: job.status,
      created,
      note: "Job created (or reused). Run it via POST /api/admin/automation/run — this endpoint does not execute the pipeline.",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error("cron daily failed", { error: message });
    return NextResponse.json(
      { ok: false, error: { code: "internal_error", message: "Could not create the daily job." } },
      { status: 500 },
    );
  }
}
