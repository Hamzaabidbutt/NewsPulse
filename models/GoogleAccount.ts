import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

/**
 * GoogleAccount — one connected Google account (Phase 7).
 *
 * - provider is always "google" (the field exists so a second provider
 *   could be added later without a schema change).
 * - The refresh token is stored ENCRYPTED (AES-256-GCM, lib/google/crypto)
 *   in encryptedRefreshToken and is never returned by any API route.
 * - status: "active" (usable), "expired" (Google rejected the refresh
 *   token — reconnect), "disconnected" (admin disconnected it; the row
 *   and encrypted token are kept so reconnect is easy).
 * - propertyUrl is the Search Console property this account submits for,
 *   e.g. "https://automated-news-platform-two.vercel.app/". Defaults to
 *   the app's public URL; an admin can change it on /admin/google.
 * - tokenExpiresAt is the access-token expiry from the last exchange /
 *   refresh (informational; refresh happens on use when needed).
 */
export type GoogleAccountStatus = "active" | "expired" | "disconnected";

export interface IGoogleAccount extends Document {
  provider: string;
  googleAccountId: string;
  email: string;
  encryptedRefreshToken: string;
  scopes: string[];
  tokenExpiresAt: Date | null;
  status: GoogleAccountStatus;
  propertyUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const GoogleAccountSchema = new Schema<IGoogleAccount>(
  {
    provider: { type: String, required: true, default: "google", trim: true, maxlength: 50 },
    googleAccountId: { type: String, required: true, trim: true, maxlength: 200, index: true },
    email: { type: String, required: true, lowercase: true, trim: true, maxlength: 200 },
    encryptedRefreshToken: { type: String, required: true },
    scopes: { type: [String], default: [] },
    tokenExpiresAt: { type: Date, default: null },
    status: {
      type: String,
      enum: ["active", "expired", "disconnected"],
      default: "active",
      index: true,
    },
    propertyUrl: { type: String, default: null, trim: true, maxlength: 500 },
  },
  { timestamps: true },
);

GoogleAccountSchema.index({ provider: 1, googleAccountId: 1 }, { unique: true });

export const GoogleAccountModel: Model<IGoogleAccount> =
  mongoose.models.GoogleAccount ??
  mongoose.model<IGoogleAccount>("GoogleAccount", GoogleAccountSchema);

/** Lean type helper for callers that only need the id. */
export type GoogleAccountId = Types.ObjectId;
