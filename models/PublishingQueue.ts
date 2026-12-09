import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export type PublishingQueueStatus = "queued" | "publishing" | "published" | "failed";

/**
 * PublishingQueue — one row per article awaiting (or having gone through)
 * a scheduled publish. One queue entry per article (unique article ref):
 * scheduling the same article twice updates the existing entry instead
 * of creating a duplicate.
 */
export interface IPublishingQueue extends Document {
  article: Types.ObjectId;
  scheduledFor: Date;
  status: PublishingQueueStatus;
  attempts: number;
  lastError: string | null;
  jobId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const PublishingQueueSchema = new Schema<IPublishingQueue>(
  {
    article: { type: Schema.Types.ObjectId, ref: "Article", required: true, unique: true, index: true },
    scheduledFor: { type: Date, required: true, index: true },
    status: {
      type: String,
      enum: ["queued", "publishing", "published", "failed"],
      default: "queued",
      index: true,
    },
    attempts: { type: Number, default: 0, min: 0 },
    lastError: { type: String, default: null, maxlength: 1000 },
    jobId: { type: String, default: null, trim: true, maxlength: 120 },
  },
  { timestamps: true },
);

PublishingQueueSchema.index({ status: 1, scheduledFor: 1 });

export const PublishingQueueModel: Model<IPublishingQueue> =
  mongoose.models.PublishingQueue ??
  mongoose.model<IPublishingQueue>("PublishingQueue", PublishingQueueSchema);
