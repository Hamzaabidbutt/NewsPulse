import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export type GenerationStatus = "started" | "success" | "failed" | "rejected" | "rate_limited";

/**
 * GenerationLog — audit trail for every AI article-generation attempt:
 * which topic, which model, quality score, which checks passed, how long
 * it took, and the error when it failed. Article is nullable: a failed
 * generation never produces an article.
 */
export interface IGenerationLog extends Omit<Document, "model"> {
  topic: Types.ObjectId | null;
  article: Types.ObjectId | null;
  /** AI model used for the generation run (e.g. "gpt-4o-mini"). Named
   *  `model` per the spec; Omit<Document, "model"> avoids the clash with
   *  Mongoose's Document.model() method. */
  model: string;
  status: GenerationStatus;
  qualityScore: number | null;
  checks: Record<string, unknown>;
  durationMs: number | null;
  error: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const GenerationLogSchema = new Schema<IGenerationLog>(
  {
    topic: { type: Schema.Types.ObjectId, ref: "TrendingTopic", default: null, index: true },
    article: { type: Schema.Types.ObjectId, ref: "Article", default: null, index: true },
    model: { type: String, required: true, trim: true, maxlength: 120 },
    status: {
      type: String,
      enum: ["started", "success", "failed", "rejected", "rate_limited"],
      default: "started",
      index: true,
    },
    qualityScore: { type: Number, default: null, min: 0, max: 100 },
    checks: { type: Schema.Types.Mixed, default: {} },
    durationMs: { type: Number, default: null, min: 0 },
    error: { type: String, default: null, maxlength: 2000 },
  },
  { timestamps: true },
);

GenerationLogSchema.index({ status: 1, createdAt: -1 });

export const GenerationLogModel: Model<IGenerationLog> =
  mongoose.models.GenerationLog ??
  mongoose.model<IGenerationLog>("GenerationLog", GenerationLogSchema);
