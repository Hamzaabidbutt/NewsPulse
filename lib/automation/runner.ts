/**
 * Runner — claim and execute ScheduledJobs in resumable, bounded
 * chunks.
 *
 * - Idempotency: a job is found by idempotencyKey; the same key never
 *   creates a second job (see getOrCreateDailyJob) and a finished job
 *   is never re-run.
 * - Already-running: a job with status `running` and a recent
 *   heartbeat (payload.progress.heartbeatAt within 10 minutes) is
 *   skipped — a second trigger cannot run the same work twice. A
 *   stale heartbeat (crashed run) may be claimed again.
 * - Bounded chunks: one invocation advances the job through up to
 *   `maxChunks` steps (default 10) or `maxMs` (default 45 s), then
 *   returns. The next invocation resumes from the stored step — a
 *   slow discovery or a 5-topic generation day does not need one
 *   giant function execution.
 * - Retries: a step failure increments attempts; below maxAttempts
 *   the job goes back to `pending` with runAt = now + exponential
 *   backoff (60 s, 120 s, 240 s…); at maxAttempts it is `failed`
 *   with lastError set. The failure is also logged — per-topic
 *   generation failures already write GenerationLog rows inside the
 *   pipeline; a job-level failure is recorded on the job itself.
 * - A single topic's failure never crashes the job: runGeneration
 *   returns a typed outcome (ai_not_configured / research_insufficient
 *   / failed) and the daily step records it and moves on.
 */
import { Types } from "mongoose";
import { connectDB } from "../db";
import { logger } from "../logger";
import { nextRetryAt } from "../retry";
import { advanceDailyJob, DAILY_JOB_KIND, type AdvanceDailyJobOptions } from "./daily";
import { ScheduledJobModel, type IScheduledJob } from "@/models/ScheduledJob";

/** A running job whose heartbeat is younger than this is still alive — do not claim it. */
export const HEARTBEAT_STALE_MS = 10 * 60 * 1000;

export interface RunJobResult {
  jobId: string;
  kind: string;
  status: string;
  attempts: number;
  skipped?: string;
  chunks: string[];
  done: boolean;
  lastError: string | null;
}

export interface RunJobOptions extends AdvanceDailyJobOptions {
  maxChunks?: number;
  maxMs?: number;
}

/**
 * Atomically claim a pending job (or a stale running one): status ->
 * running, attempts +1, heartbeat refreshed. Returns null when the
 * job is already running with a fresh heartbeat, done, or failed.
 */
export async function claimJob(jobId: string): Promise<IScheduledJob | null> {
  await connectDB();
  if (!Types.ObjectId.isValid(jobId)) return null;
  const staleBefore = new Date(Date.now() - HEARTBEAT_STALE_MS).toISOString();
  const job = await ScheduledJobModel.findOneAndUpdate(
    {
      _id: new Types.ObjectId(jobId),
      $or: [
        { status: "pending" },
        { status: "running", "payload.progress.heartbeatAt": { $lt: staleBefore } },
        { status: "running", "payload.progress.heartbeatAt": null },
      ],
    },
    {
      $set: {
        status: "running",
        startedAt: new Date(),
        "payload.progress.heartbeatAt": new Date().toISOString(),
      },
      $inc: { attempts: 1 },
    },
    { returnDocument: "after" },
  );
  return job;
}

function publicJob(job: IScheduledJob): { id: string; kind: string; status: string; attempts: number; idempotencyKey: string; progress: unknown; result: unknown; lastError: string | null } {
  const progress = (job.payload?.progress ?? {}) as Record<string, unknown>;
  return {
    id: String(job._id),
    kind: job.kind,
    status: job.status,
    attempts: job.attempts,
    idempotencyKey: job.idempotencyKey,
    progress,
    result: (progress as { result?: unknown }).result ?? null,
    lastError: job.lastError,
  };
}

/**
 * Run one job for up to `maxChunks` chunks / `maxMs`. Returns the
 * public job shape for the API. A job that is already done/failed is
 * returned untouched; a job already running is skipped, not queued.
 */
export async function runJob(jobId: string, opts: RunJobOptions = {}): Promise<RunJobResult & { job: ReturnType<typeof publicJob> | null }> {
  await connectDB();
  const existing = await ScheduledJobModel.findById(jobId);
  if (!existing) throw new Error("Job not found.");
  if (existing.status === "done" || existing.status === "failed") {
    return {
      jobId: String(existing._id),
      kind: existing.kind,
      status: existing.status,
      attempts: existing.attempts,
      skipped: `job already ${existing.status}`,
      chunks: [],
      done: existing.status === "done",
      lastError: existing.lastError,
      job: publicJob(existing),
    };
  }
  const job = await claimJob(jobId);
  if (!job) {
    const fresh = await ScheduledJobModel.findById(jobId);
    return {
      jobId: String(existing._id),
      kind: existing.kind,
      status: fresh?.status ?? existing.status,
      attempts: fresh?.attempts ?? existing.attempts,
      skipped: "job already running (recent heartbeat)",
      chunks: [],
      done: false,
      lastError: fresh?.lastError ?? existing.lastError,
      job: fresh ? publicJob(fresh) : null,
    };
  }

  const maxChunks = opts.maxChunks ?? 10;
  const maxMs = opts.maxMs ?? 45_000;
  const started = Date.now();
  const chunks: string[] = [];
  let done = false;
  try {
    for (let i = 0; i < maxChunks; i++) {
      if (job.kind === DAILY_JOB_KIND) {
        const current = await ScheduledJobModel.findById(job._id);
        if (!current) throw new Error("Job disappeared mid-run.");
        const advanced = await advanceDailyJob(current, opts);
        chunks.push(advanced.chunk);
        done = advanced.done;
        await ScheduledJobModel.updateOne(
          { _id: job._id },
          { $set: { "payload.progress.heartbeatAt": new Date().toISOString() } },
        );
        if (done) break;
      } else {
        throw new Error(`Unknown job kind: ${job.kind}`);
      }
      if (Date.now() - started >= maxMs) break;
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const fresh = await ScheduledJobModel.findById(job._id);
    const attempts = fresh?.attempts ?? job.attempts;
    const maxAttempts = fresh?.maxAttempts ?? 3;
    if (attempts >= maxAttempts) {
      await ScheduledJobModel.updateOne(
        { _id: job._id },
        { $set: { status: "failed", finishedAt: new Date(), lastError: message.slice(0, 1000) } },
      );
      logger.error("job failed permanently", { jobId, kind: job.kind, attempts, error: message });
    } else {
      await ScheduledJobModel.updateOne(
        { _id: job._id },
        { $set: { status: "pending", runAt: nextRetryAt(attempts), lastError: message.slice(0, 1000) } },
      );
      logger.warn("job step failed, will retry with backoff", { jobId, kind: job.kind, attempts, error: message });
    }
    const after = await ScheduledJobModel.findById(job._id);
    return {
      jobId,
      kind: job.kind,
      status: after?.status ?? "failed",
      attempts: after?.attempts ?? attempts,
      chunks,
      done: false,
      lastError: message,
      job: after ? publicJob(after) : null,
    };
  }

  if (done) {
    await ScheduledJobModel.updateOne(
      { _id: job._id },
      { $set: { status: "done", finishedAt: new Date() } },
    );
  } else {
    // Not finished: back to pending so the next trigger resumes it.
    await ScheduledJobModel.updateOne(
      { _id: job._id },
      { $set: { status: "pending", runAt: new Date() } },
    );
  }
  const after = await ScheduledJobModel.findById(job._id);
  return {
    jobId,
    kind: job.kind,
    status: after?.status ?? (done ? "done" : "pending"),
    attempts: after?.attempts ?? job.attempts,
    chunks,
    done,
    lastError: after?.lastError ?? null,
    job: after ? publicJob(after) : null,
  };
}
