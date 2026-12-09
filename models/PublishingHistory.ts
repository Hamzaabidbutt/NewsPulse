import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export type PublishingAction = "published" | "scheduled" | "unpublished" | "edited" | "deleted" | "indexed";

/**
 * PublishingHistory — append-only audit log for article mutations.
 * Every mutating admin action writes one row. `actor` is either a User
 * ObjectId (as a string) or the literal "system" for automated actions;
 * `actorName` is the human-readable name shown in the dashboard.
 */
export interface IPublishingHistory extends Document {
  article: Types.ObjectId;
  action: PublishingAction;
  actor: string;
  actorName: string;
  at: Date;
  note: string;
  createdAt: Date;
  updatedAt: Date;
}

const PublishingHistorySchema = new Schema<IPublishingHistory>(
  {
    article: { type: Schema.Types.ObjectId, ref: "Article", required: true, index: true },
    action: {
      type: String,
      enum: ["published", "scheduled", "unpublished", "edited", "deleted", "indexed"],
      required: true,
      index: true,
    },
    actor: { type: String, required: true, trim: true, maxlength: 120, default: "system" },
    actorName: { type: String, required: true, trim: true, maxlength: 120, default: "System" },
    at: { type: Date, default: () => new Date(), index: true },
    note: { type: String, default: "", trim: true, maxlength: 1000 },
  },
  { timestamps: true },
);

PublishingHistorySchema.index({ at: -1 });
PublishingHistorySchema.index({ article: 1, at: -1 });

export const PublishingHistoryModel: Model<IPublishingHistory> =
  mongoose.models.PublishingHistory ??
  mongoose.model<IPublishingHistory>("PublishingHistory", PublishingHistorySchema);
