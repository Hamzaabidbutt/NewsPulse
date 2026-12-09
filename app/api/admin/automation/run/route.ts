/**
 * POST /api/admin/automation/run — run a ScheduledJob now (the "Run
 * now" button in /admin/settings, and the manual trigger for the daily
 * job the Vercel cron creates).
 *
 * Body (all optional): { jobId?: string, date?: "YYYY-MM-DD" }.
 * Without jobId, today's daily job is created/reused by idempotencyKey.
 * The runner processes the job in bounded chunks (up to 10 chunks /
 * 45 s per call) and returns the job's status, progress and result —
 * call again to resume a job that did not finish in one call.
 *
 * Auth: an admin session (settings.manage), OR the CRON_SECRET bearer
 * (so an external scheduler holding the secret can trigger a run
 * without a browser session). Editors get 403.
 */
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import { authOptions, type SessionUser } from "@/lib/auth";
import { handleApiError, canPerform } from "@/lib/admin";
import { checkRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { isCronAuthorized } from "@/lib/automation/cron-auth";
import { getOrCreateDailyJob } from "@/lib/automation/daily";
import { runJob } from "@/lib/automation/runner";
import { ScheduledJobModel } from "@/models/ScheduledJob";
import { ApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

const BodySchema = z.object({
  jobId: z.string().trim().max(100).optional(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD")
    .optional(),
});

export async function POST(req: Request) {
  try {
    // Admin session first; without one, the cron secret is the only
    // other way in (external scheduler). An editor session is a 403,
    // not a fall-through to the secret check.
    const session = await getServerSession(authOptions);
    const sessionUser = session?.user as unknown as SessionUser | undefined;
    if (sessionUser) {
      if (!canPerform(sessionUser.role, "settings.manage")) {
        throw new ApiError(403, "Only admins can run automation jobs.", "forbidden");
      }
      const rl = checkRateLimit(
        `admin-mutation:${sessionUser.id}`,
        RATE_LIMITS.adminMutations.limit,
        RATE_LIMITS.adminMutations.windowMs,
      );
      if (!rl.allowed) {
        return NextResponse.json(
          { ok: false, error: { code: "rate_limited", message: "Too many requests, please try again later." } },
          { status: 429 },
        );
      }
    } else if (!isCronAuthorized(req)) {
      throw new ApiError(401, "Sign in as an admin or provide the cron secret.", "unauthorized");
    }

    const body = BodySchema.parse(await req.json().catch(() => ({})));
    await connectDB();
    let jobId = body.jobId;
    if (!jobId) {
      const date = body.date ? new Date(`${body.date}T00:00:00.000Z`) : new Date();
      const job = await getOrCreateDailyJob(date);
      jobId = String(job._id);
    } else {
      const job = await ScheduledJobModel.findById(jobId).lean();
      if (!job) throw new ApiError(404, "Job not found.", "not_found");
    }
    const result = await runJob(jobId);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    // requireAdminCapability is not used here (dual auth above); keep
    // the shared error mapping for zod/ApiError/duplicate cases.
    if (err instanceof ApiError) {
      return NextResponse.json(
        { ok: false, error: { code: err.code ?? "error", message: err.message } },
        { status: err.status },
      );
    }
    return handleApiError(err);
  }
}
