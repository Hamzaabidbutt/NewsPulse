import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";
import { DEFAULT_AI_MODEL } from "@/lib/generation/provider";

/**
 * AutomationSettings — singleton document controlling the automation
 * pipeline. Enforced singleton: the `key` field is always "singleton"
 * and unique, so at most one settings row can ever exist.
 *
 * Safe defaults: autoPublish is FALSE and manualApproval is TRUE — the
 * pipeline never publishes without a human approving until Adam
 * explicitly enables auto-publish.
 */
export interface IAutomationSettings extends Document {
  key: string;
  dailyTarget: number;
  researchCron: string;
  publishCron: string;
  preferredCategories: Types.ObjectId[];
  geography: string;
  language: string;
  aiModel: string;
  minQualityScore: number;
  /** Minimum topic score (0–100) for discovery to store a topic. Default 40. */
  minTopicScore: number;
  autoPublish: boolean;
  manualApproval: boolean;
  isPaused: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export const DEFAULT_AUTOMATION_SETTINGS = {
  dailyTarget: 5,
  researchCron: "0 6 * * *",
  publishCron: "0 8,12,16 * * *",
  geography: "Global",
  language: "en",
  aiModel: DEFAULT_AI_MODEL,
  minQualityScore: 70,
  minTopicScore: 40,
  autoPublish: false,
  manualApproval: true,
  isPaused: false,
} as const;

const AutomationSettingsSchema = new Schema<IAutomationSettings>(
  {
    key: { type: String, required: true, unique: true, default: "singleton", index: true },
    dailyTarget: { type: Number, required: true, default: 5, min: 1, max: 50 },
    researchCron: { type: String, required: true, default: "0 6 * * *", trim: true, maxlength: 100 },
    publishCron: { type: String, required: true, default: "0 8,12,16 * * *", trim: true, maxlength: 100 },
    preferredCategories: {
      type: [Schema.Types.ObjectId],
      ref: "Category",
      default: [],
    },
    geography: { type: String, required: true, default: "Global", trim: true, maxlength: 120 },
    language: { type: String, required: true, default: "en", trim: true, maxlength: 10 },
    aiModel: { type: String, required: true, default: DEFAULT_AI_MODEL, trim: true, maxlength: 120 },
    minQualityScore: { type: Number, required: true, default: 70, min: 0, max: 100 },
    minTopicScore: { type: Number, required: true, default: 40, min: 0, max: 100 },
    autoPublish: { type: Boolean, default: false },
    manualApproval: { type: Boolean, default: true },
    isPaused: { type: Boolean, default: false, index: true },
  },
  { timestamps: true },
);

export const AutomationSettingsModel: Model<IAutomationSettings> =
  mongoose.models.AutomationSettings ??
  mongoose.model<IAutomationSettings>("AutomationSettings", AutomationSettingsSchema);
