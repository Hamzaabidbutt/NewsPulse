/**
 * Google account lifecycle (Phase 7).
 *
 * - Refresh tokens are encrypted with lib/google/crypto before storage,
 *   never stored or returned in plaintext, and never logged.
 * - connectAccount upserts by (provider, googleAccountId); disconnect
 *   keeps the row and the encrypted token so reconnect is easy, but the
 *   status is unambiguously "disconnected".
 * - A dead/expired refresh token marks the account "expired" and throws
 *   GoogleAuthExpiredError — callers map it to a 502 / a skipped run,
 *   never a 500 and never a fake submission.
 * - Multi-account: every function is per-account; the daily runner uses
 *   the first "active" account (listAccounts shows all of them).
 */
import { connectDB } from "../db";
import { encryptSecret, decryptSecret } from "./crypto";
import {
  GOOGLE_SCOPES,
  GoogleAuthExpiredError,
  fetchGoogleProfile,
  isGoogleAuthExpired,
  refreshAccessToken,
  requireGoogleConfigured,
  type GoogleProfile,
  type GoogleTokens,
} from "./oauth";
import { GoogleAccountModel, type IGoogleAccount } from "@/models/GoogleAccount";
import { ApiError, badRequest, notFound } from "../errors";
import { logger } from "../logger";

/** Public shape of a GoogleAccount — never includes the refresh token. */
export interface SerializedGoogleAccount {
  id: string;
  provider: string;
  googleAccountId: string;
  email: string;
  scopes: string[];
  status: "active" | "expired" | "disconnected";
  propertyUrl: string | null;
  tokenExpiresAt: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export function serializeGoogleAccount(
  account: IGoogleAccount | Record<string, unknown>,
): SerializedGoogleAccount {
  const raw =
    typeof (account as IGoogleAccount).toJSON === "function"
      ? ((account as IGoogleAccount).toJSON() as unknown as Record<string, unknown>)
      : (account as Record<string, unknown>);
  return {
    id: String(raw._id ?? raw.id ?? ""),
    provider: String(raw.provider ?? "google"),
    googleAccountId: String(raw.googleAccountId ?? ""),
    email: String(raw.email ?? ""),
    scopes: Array.isArray(raw.scopes) ? (raw.scopes as string[]) : [],
    status: (raw.status as SerializedGoogleAccount["status"]) ?? "disconnected",
    propertyUrl: (raw.propertyUrl as string | null) ?? null,
    tokenExpiresAt: raw.tokenExpiresAt ? new Date(raw.tokenExpiresAt as string).toISOString() : null,
    createdAt: raw.createdAt as Date,
    updatedAt: raw.updatedAt as Date,
  };
}

/** Default Search Console property: the app's own public URL (trailing slash, as GSC expects). */
export function defaultPropertyUrl(): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL ?? "https://automated-news-platform-two.vercel.app").replace(/\/$/, "");
  return `${base}/`;
}

/** Best-effort: mark an account expired (never throws). */
async function markAccountExpired(accountId: string): Promise<void> {
  try {
    await GoogleAccountModel.updateOne({ _id: accountId }, { $set: { status: "expired" } });
  } catch (err) {
    logger.error("failed to mark google account expired", {
      accountId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/**
 * Creates or updates a GoogleAccount from OAuth tokens + profile.
 * The refresh token is encrypted before storage.
 */
export async function connectAccount(
  tokens: GoogleTokens,
  profile: GoogleProfile,
): Promise<SerializedGoogleAccount> {
  if (!tokens.refreshToken) {
    throw badRequest(
      "Google did not return a refresh token. Please try connecting again.",
      "google_no_refresh_token",
    );
  }
  if (!profile.id || !profile.email) {
    throw badRequest("Google account profile is incomplete.", "validation_error");
  }
  requireGoogleConfigured();
  await connectDB();
  const encryptedRefreshToken = encryptSecret(tokens.refreshToken);
  const scopes = tokens.scope ? tokens.scope.split(" ").filter(Boolean) : [...GOOGLE_SCOPES];
  const tokenExpiresAt = tokens.expiresIn ? new Date(Date.now() + tokens.expiresIn * 1000) : null;
  const account = await GoogleAccountModel.findOneAndUpdate(
    { provider: "google", googleAccountId: profile.id },
    {
      $set: {
        email: profile.email.toLowerCase(),
        encryptedRefreshToken,
        scopes,
        tokenExpiresAt,
        status: "active",
      },
      $setOnInsert: { propertyUrl: defaultPropertyUrl() },
    },
    { returnDocument: "after", upsert: true, runValidators: true, setDefaultsOnInsert: true },
  );
  if (!account) throw new ApiError(500, "Could not save the Google account.", "internal_error");
  logger.info("google account connected", { email: profile.email });
  return serializeGoogleAccount(account);
}

/** All connected Google accounts (newest first), serialized without tokens. */
export async function listGoogleAccounts(): Promise<SerializedGoogleAccount[]> {
  await connectDB();
  const accounts = await GoogleAccountModel.find({ provider: "google" })
    .sort({ createdAt: -1 })
    .lean();
  return accounts.map((a) => serializeGoogleAccount(a as unknown as Record<string, unknown>));
}

/** The first "active" account, or null when none is connected. */
export async function getActiveGoogleAccount(): Promise<IGoogleAccount | null> {
  await connectDB();
  return GoogleAccountModel.findOne({ provider: "google", status: "active" })
    .sort({ createdAt: 1 })
    .exec();
}

/**
 * Disconnects an account. The row and its encrypted token are kept so
 * reconnect is easy, but the status is "disconnected".
 */
export async function disconnectAccount(accountId: string): Promise<SerializedGoogleAccount> {
  await connectDB();
  const account = await GoogleAccountModel.findById(accountId);
  if (!account) throw notFound("Google account not found.");
  account.status = "disconnected";
  await account.save();
  logger.info("google account disconnected", { email: account.email });
  return serializeGoogleAccount(account);
}

/** Updates the Search Console property URL for an account. */
export async function updateAccountProperty(
  accountId: string,
  propertyUrl: string,
): Promise<SerializedGoogleAccount> {
  await connectDB();
  const account = await GoogleAccountModel.findById(accountId);
  if (!account) throw notFound("Google account not found.");
  const normalized = propertyUrl.trim();
  if (!/^https?:\/\/.+/.test(normalized)) {
    throw badRequest("Property URL must start with http:// or https://.", "validation_error");
  }
  account.propertyUrl = normalized.endsWith("/") ? normalized : `${normalized}/`;
  await account.save();
  return serializeGoogleAccount(account);
}

export interface AccessTokenResult {
  accessToken: string;
  account: IGoogleAccount;
}

/**
 * Returns a fresh access token for an account: decrypts the stored
 * refresh token and exchanges it. A rotated refresh token is persisted
 * (encrypted) best-effort. A dead refresh token marks the account
 * "expired" and throws GoogleAuthExpiredError — never a 500.
 */
export async function getAccessTokenForAccount(
  account: IGoogleAccount,
  fetchFn: typeof fetch = fetch,
): Promise<AccessTokenResult> {
  requireGoogleConfigured();
  let refreshToken: string;
  try {
    refreshToken = decryptSecret(account.encryptedRefreshToken);
  } catch (err) {
    logger.error("google refresh token decrypt failed", {
      accountId: String(account._id),
      error: err instanceof Error ? err.message : String(err),
    });
    await markAccountExpired(String(account._id));
    throw new GoogleAuthExpiredError("Stored Google credentials could not be read. Reconnect the account.");
  }
  let tokens: GoogleTokens;
  try {
    tokens = await refreshAccessToken(refreshToken, fetchFn);
  } catch (err) {
    if (isGoogleAuthExpired(err)) {
      await markAccountExpired(String(account._id));
      throw new GoogleAuthExpiredError();
    }
    throw err;
  }
  // Persist a rotated refresh token (Google occasionally rotates them).
  if (tokens.refreshToken && tokens.refreshToken !== refreshToken) {
    try {
      await GoogleAccountModel.updateOne(
        { _id: account._id },
        {
          $set: {
            encryptedRefreshToken: encryptSecret(tokens.refreshToken),
            tokenExpiresAt: tokens.expiresIn ? new Date(Date.now() + tokens.expiresIn * 1000) : null,
          },
        },
      );
    } catch (err) {
      logger.error("failed to persist rotated google refresh token", {
        accountId: String(account._id),
        error: err instanceof Error ? err.message : String(err),
      });
    }
  } else if (tokens.expiresIn) {
    await GoogleAccountModel.updateOne(
      { _id: account._id },
      { $set: { tokenExpiresAt: new Date(Date.now() + tokens.expiresIn * 1000) } },
    ).catch(() => undefined);
  }
  return { accessToken: tokens.accessToken, account };
}

export { fetchGoogleProfile };
