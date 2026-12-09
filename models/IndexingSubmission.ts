import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

/**
 * IndexingSubmission — one URL's indexing-submission record (Phase 7).
 *
 * One row per (article, url). The daily runner upserts it; a manual retry
 * updates the same row instead of creating a duplicate.
 *
 * status:
 * - "submitted" — inspect + requestIndexing both accepted by Google.
 *   (Accepted is a request, not a guarantee of indexing.)
 * - "pending" — inspect says the URL is not indexed yet and the
 *   requestIndexing call has not been accepted (e.g. quota hit mid-run).
 * - "indexed" — a later inspect returned verdict "PASS" (Google reports
 *   the URL as indexed). Only ever set from a real inspect response.
 * - "failed" — inspect or requestIndexing errored (non-quota error, or
 *   retries exhausted). `error` carries Google's message; retry is manual.
 * - "skipped" — NO submission was made: Google Search Console is not
 *   connected (or the account is expired). This is the honest record of
 *   a non-submission — it must never be read as "submitted".
 *
 * inspectionResult stores Google's raw inspect verdict (index status,
 * verdict, coverage state) as returned, or null when no inspect ran.
 */
export type IndexingStatus = "submitted" | "pending" | "indexed" | "failed" | "skipped";

export interface IIndexingSubmission extends Document {
  article: Types.ObjectId;
  url: string;
  status: IndexingStatus;
  inspectionResult: Record<string, unknown> | null;
  lastCheckedAt: Date | null;
  attempts: number;
  error: string | null;
  submittedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const IndexingSubmissionSchema = new Schema<IIndexingSubmission>(
  {
    article: { type: Schema.Types.ObjectId, ref: "Article", required: true, index: true },
    url: { type: String, required: true, trim: true, maxlength: 1000 },
    status: {
      type: String,
      enum: ["submitted", "pending", "indexed", "failed", "skipped"],
      default: "skipped",
      index: true,
    },
    inspectionResult: { type: Schema.Types.Mixed, default: null },
    lastCheckedAt: { type: Date, default: null },
    attempts: { type: Number, default: 0, min: 0 },
    error: { type: String, default: null, trim: true, maxlength: 1000 },
    submittedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

IndexingSubmissionSchema.index({ article: 1, url: 1 }, { unique: true });
IndexingSubmissionSchema.index({ status: 1, updatedAt: -1 });

export const IndexingSubmissionModel: Model<IIndexingSubmission> =
  mongoose.models.IndexingSubmission ??
  mongoose.model<IIndexingSubmission>("IndexingSubmission", IndexingSubmissionSchema);
