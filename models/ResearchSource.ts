import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export type Credibility = "high" | "medium" | "low";

/**
 * ResearchSource — a real source fetched while researching a topic.
 * Only real URLs the pipeline actually fetched are stored; nothing is
 * invented here. Credibility is the pipeline's own assessment, not a
 * claim about the publisher.
 */
export interface IResearchSource extends Document {
  topic: Types.ObjectId;
  url: string;
  title: string;
  publisher: string;
  publishedAt: Date | null;
  credibility: Credibility;
  fetchedAt: Date;
  snippet: string;
  /**
   * Whether this source can be used for generation. Google News
   * redirect links that could not be resolved to a direct publisher
   * URL are stored with usableForGeneration=false (the redirect link
   * is kept, never replaced by an invented URL) and are excluded from
   * the generatable-source count. Direct publisher URLs are true.
   * Rows written before Phase 5 have no value — readers must treat
   * "missing" as unknown and also check the URL host.
   */
  usableForGeneration: boolean | null;
  /**
   * The original URL before redirect resolution (the Google News
   * redirect link), kept for audit when `url` was replaced by the
   * resolved direct publisher URL. Null when the stored URL was never
   * resolved/replaced.
   */
  originalUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const ResearchSourceSchema = new Schema<IResearchSource>(
  {
    topic: { type: Schema.Types.ObjectId, ref: "TrendingTopic", required: true, index: true },
    url: { type: String, required: true, trim: true, maxlength: 1000 },
    title: { type: String, required: true, trim: true, maxlength: 300 },
    publisher: { type: String, required: true, trim: true, maxlength: 120 },
    publishedAt: { type: Date, default: null },
    credibility: {
      type: String,
      enum: ["high", "medium", "low"],
      default: "medium",
      index: true,
    },
    fetchedAt: { type: Date, default: () => new Date() },
    snippet: { type: String, default: "", trim: true, maxlength: 1000 },
    usableForGeneration: { type: Boolean, default: true, index: true },
    originalUrl: { type: String, default: null, trim: true, maxlength: 1000 },
  },
  { timestamps: true },
);

ResearchSourceSchema.index({ topic: 1, fetchedAt: -1 });

export const ResearchSourceModel: Model<IResearchSource> =
  mongoose.models.ResearchSource ??
  mongoose.model<IResearchSource>("ResearchSource", ResearchSourceSchema);
