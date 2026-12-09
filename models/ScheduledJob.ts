import mongoose, { Schema, type Document, type Model } from "mongoose";

export type ScheduledJobStatus = "pending" | "running" | "done" | "failed";

/**
 * ScheduledJob — a durable unit of background work (research run, publish
 * run, queue sweep). `idempotencyKey` is unique: retrying the same logical
 * job reuses the existing row instead of running the work twice.
 */
export interface IScheduledJob extends Document {
  kind: string;
  payload: Record<string, unknown>;
  status: ScheduledJobStatus;
  runAt: Date;
  startedAt: Date | null;
  finishedAt: Date | null;
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  idempotencyKey: string;
  createdAt: Date;
  updatedAt: Date;
}

const ScheduledJobSchema = new Schema<IScheduledJob>(
  {
    kind: { type: String, required: true, trim: true, maxlength: 120, index: true },
    payload: { type: Schema.Types.Mixed, default: {} },
    status: {
      type: String,
      enum: ["pending", "running", "done", "failed"],
      default: "pending",
      index: true,
    },
    runAt: { type: Date, required: true, index: true },
    startedAt: { type: Date, default: null },
    finishedAt: { type: Date, default: null },
    attempts: { type: Number, default: 0, min: 0 },
    maxAttempts: { type: Number, default: 3, min: 1, max: 10 },
    lastError: { type: String, default: null, maxlength: 1000 },
    idempotencyKey: { type: String, required: true, unique: true, trim: true, index: true },
  },
  { timestamps: true },
);

ScheduledJobSchema.index({ status: 1, runAt: 1 });

export const ScheduledJobModel: Model<IScheduledJob> =
  mongoose.models.ScheduledJob ??
  mongoose.model<IScheduledJob>("ScheduledJob", ScheduledJobSchema);
