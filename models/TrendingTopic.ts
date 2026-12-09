import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export type TrendingTopicStatus = "discovered" | "approved" | "rejected" | "used" | "expired";

export interface IScoreBreakdown {
  interest: number;
  momentum: number;
  freshness: number;
  intent: number;
  competition: number;
  sources: number;
}

export interface ITrendingTopic extends Document {
  title: string;
  keywords: string[];
  source: string;
  sourceUrl: string;
  /** Composite 0–100 score. */
  score: number;
  status: TrendingTopicStatus;
  category: Types.ObjectId | null;
  discoveredAt: Date;
  scoreBreakdown: IScoreBreakdown;
  /**
   * Stable dedupe key (e.g. slugified title + source). Unique — the same
   * story discovered twice must not be processed twice.
   */
  dedupeKey: string;
  notes: string;
  createdAt: Date;
  updatedAt: Date;
}

const ScoreBreakdownSchema = new Schema<IScoreBreakdown>(
  {
    interest: { type: Number, default: 0, min: 0, max: 100 },
    momentum: { type: Number, default: 0, min: 0, max: 100 },
    freshness: { type: Number, default: 0, min: 0, max: 100 },
    intent: { type: Number, default: 0, min: 0, max: 100 },
    competition: { type: Number, default: 0, min: 0, max: 100 },
    sources: { type: Number, default: 0, min: 0, max: 100 },
  },
  { _id: false },
);

const TrendingTopicSchema = new Schema<ITrendingTopic>(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    keywords: { type: [String], default: [] },
    source: { type: String, required: true, trim: true, maxlength: 120 },
    sourceUrl: { type: String, required: true, trim: true, maxlength: 1000 },
    score: { type: Number, required: true, min: 0, max: 100, index: true },
    status: {
      type: String,
      enum: ["discovered", "approved", "rejected", "used", "expired"],
      default: "discovered",
      index: true,
    },
    category: { type: Schema.Types.ObjectId, ref: "Category", default: null, index: true },
    discoveredAt: { type: Date, default: () => new Date(), index: true },
    scoreBreakdown: { type: ScoreBreakdownSchema, default: () => ({}) },
    dedupeKey: { type: String, required: true, unique: true, trim: true, index: true },
    notes: { type: String, default: "", trim: true, maxlength: 1000 },
  },
  { timestamps: true },
);

TrendingTopicSchema.index({ status: 1, score: -1 });
TrendingTopicSchema.index({ status: 1, discoveredAt: -1 });

export const TrendingTopicModel: Model<ITrendingTopic> =
  mongoose.models.TrendingTopic ??
  mongoose.model<ITrendingTopic>("TrendingTopic", TrendingTopicSchema);
