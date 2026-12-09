import mongoose, { Schema, type Document, type Model } from "mongoose";

/**
 * Author — who (or what) wrote an article.
 *
 * Transparency rule: NewsPulse never presents AI-assisted writing as a
 * fake human. The default author is the transparent "NewsPulse AI Desk"
 * and every bio MUST state that the content is AI-assisted (enforced by
 * a schema validator requiring the letters "AI" in the bio). No invented
 * human credentials, no stock-photo headshots of people who don't exist.
 */
export interface IAuthor extends Document {
  name: string;
  slug: string;
  /** Display role, e.g. "AI News Desk". Never a fake human job title. */
  role: string;
  /** Must state AI-assisted editorial transparently (validator enforces "AI"). */
  bio: string;
  avatarUrl: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const AuthorSchema = new Schema<IAuthor>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    role: { type: String, required: true, trim: true, maxlength: 120, default: "AI News Desk" },
    bio: {
      type: String,
      required: true,
      trim: true,
      maxlength: 600,
      validate: {
        validator: (v: string) => /\bAI\b/i.test(v),
        message: "Author bio must state transparently that content is AI-assisted (include 'AI').",
      },
    },
    avatarUrl: { type: String, default: null, trim: true, maxlength: 1000 },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true },
);

export const AuthorModel: Model<IAuthor> =
  mongoose.models.Author ?? mongoose.model<IAuthor>("Author", AuthorSchema);
