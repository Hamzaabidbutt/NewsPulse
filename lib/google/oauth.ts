/**
 * Google OAuth 2.0 flow for Search Console (Phase 7).
 *
 * Pattern follows the Website Operations Center (lib/google/oauth.ts +
 * lib/google/client.ts), re-implemented for NewsPulse with plain fetch —
 * NewsPulse does not install google-auth-library / googleapis, and the
 * OAuth + URL Inspection calls are three small HTTPS endpoints, so direct
 * fetch keeps the dependency surface (and the failure surface) smaller.
 *
 * - Client id/secret come ONLY from GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET,
 *   read from process.env on every call (never captured at module load).
 * - The redirect URI is computed from NEXTAUTH_URL — production is
 *   https://automated-news-platform-two.vercel.app/api/google/oauth/callback
 *   and that exact URI must be registered in the Google Cloud OAuth client.
 * - The `state` token is a fresh random value, stored in an httpOnly
 *   cookie by the authorize route and verified on callback (timing-safe).
 * - No tokens are ever logged. Token exchange failures return a generic
 *   message; the underlying provider error is logged without secrets.
 *
 * SCOPES: https://www.googleapis.com/auth/webmasters is REQUIRED — the
 * URL Inspection API's requestIndexing lives under it. The read-only
 * scopes (webmasters.readonly, analytics.readonly) are NOT enough for
 * requestIndexing. `openid` + `email` are also requested, only so the
 * callback can identify which Google account connected (via userinfo);
 * they grant no data access.
 */
import { randomBytes, timingSafeEqual } from "crypto";
import { ApiError, unavailable } from "../errors";
import { logger } from "../logger";

/** The one scope that matters: URL Inspection inspect + requestIndexing. */
export const GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/webmasters",
  "openid",
  "email",
] as const;

/** The scope the indexing calls actually need. Read-only is NOT enough. */
export const GOOGLE_WEBMASTERS_SCOPE = "https://www.googleapis.com/auth/webmasters";

/** Name of the httpOnly cookie holding the OAuth state token. */
export const STATE_COOKIE_NAME = "google_oauth_state";
/** State cookie lifetime: 10 minutes. */
export const STATE_COOKIE_MAX_AGE_SECONDS = 600;

export const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
export const GOOGLE_USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";

/** True when both Google OAuth credentials are present. */
export function googleConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

/** Throws 503 google_not_configured when the OAuth credentials are missing. */
export function requireGoogleConfigured(): void {
  if (!googleConfigured()) {
    throw unavailable(
      "Google OAuth is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.",
      "google_not_configured",
    );
  }
}

/**
 * Redirect URI for the OAuth callback, derived from NEXTAUTH_URL so the
 * same code works locally and in production. Trailing slashes are
 * stripped so the URI matches exactly what is registered in Google
 * Cloud Console. Production: https://automated-news-platform-two.vercel.app
 */
export function getRedirectUri(): string {
  const base = (process.env.NEXTAUTH_URL ?? "http://localhost:3000").replace(/\/$/, "");
  return `${base}/api/google/oauth/callback`;
}

/** A fresh random state token (32 bytes, base64url). */
export function createStateToken(): string {
  return randomBytes(32).toString("base64url");
}

/**
 * Verifies the callback `state` against the value stored in the cookie.
 * Only the exact value verifies; anything else (missing, truncated,
 * different length) is false. Comparison is timing-safe when the lengths
 * match.
 */
export function verifyStateToken(stored: string | null | undefined, provided: string | null | undefined): boolean {
  if (!stored || !provided) return false;
  const storedBuf = Buffer.from(stored);
  const providedBuf = Buffer.from(provided);
  if (storedBuf.length !== providedBuf.length) return false;
  return timingSafeEqual(storedBuf, providedBuf);
}

/** Builds the Google consent URL. The caller stores `state` in the state cookie first. */
export function buildAuthorizeUrl(state: string): string {
  requireGoogleConfigured();
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID as string,
    redirect_uri: getRedirectUri(),
    response_type: "code",
    scope: [...GOOGLE_SCOPES].join(" "),
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

export interface GoogleTokens {
  accessToken: string;
  refreshToken: string | null;
  expiresIn: number | null;
  scope: string | null;
}

/** Error thrown when Google says the authorization is dead (revoked/expired grant). */
export class GoogleAuthExpiredError extends Error {
  readonly code = "google_auth_expired";
  constructor(message = "Google authorization has expired. Reconnect the account.") {
    super(message);
    this.name = "GoogleAuthExpiredError";
  }
}

/** True when an error from Google means the authorization is dead (revoked/expired). */
export function isGoogleAuthExpired(err: unknown): boolean {
  if (err instanceof GoogleAuthExpiredError) return true;
  if (!err || typeof err !== "object") return false;
  const record = err as Record<string, unknown>;
  const message = err instanceof Error ? err.message : "";
  const errorField =
    typeof record.error === "string"
      ? record.error
      : typeof (record.error as Record<string, unknown> | undefined)?.message === "string"
        ? String((record.error as Record<string, unknown>).message)
        : "";
  return (
    errorField === "invalid_grant" ||
    errorField === "invalid_client" ||
    message.includes("invalid_grant")
  );
}

interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
  error_description?: string;
}

async function postToken(
  body: Record<string, string>,
  fetchFn: typeof fetch = fetch,
): Promise<TokenResponse> {
  let res: Response;
  try {
    res = await fetchFn(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(body).toString(),
    });
  } catch (err) {
    logger.error("google token request failed", { error: err instanceof Error ? err.message : String(err) });
    throw new ApiError(502, "Could not reach Google to exchange the authorization code.", "google_token_exchange_failed");
  }
  const data = (await res.json().catch(() => ({}))) as TokenResponse;
  if (!res.ok) {
    const expired = data.error === "invalid_grant" || data.error === "invalid_client";
    logger.error("google token request rejected", { error: data.error ?? `http_${res.status}` });
    if (expired) throw new GoogleAuthExpiredError();
    throw new ApiError(502, "Could not exchange the Google authorization code.", "google_token_exchange_failed");
  }
  return data;
}

/**
 * Exchanges an authorization code for tokens. Throws a typed ApiError
 * when Google returns no refresh token (offline access was requested, so
 * this should not happen) or when the exchange itself fails — never with
 * provider internals.
 */
export async function exchangeCodeForTokens(code: string, fetchFn: typeof fetch = fetch): Promise<GoogleTokens> {
  requireGoogleConfigured();
  const data = await postToken(
    {
      code,
      client_id: process.env.GOOGLE_CLIENT_ID as string,
      client_secret: process.env.GOOGLE_CLIENT_SECRET as string,
      redirect_uri: getRedirectUri(),
      grant_type: "authorization_code",
    },
    fetchFn,
  );
  if (!data.access_token) {
    throw new ApiError(502, "Google did not return an access token. Please try connecting again.", "google_token_exchange_failed");
  }
  if (!data.refresh_token) {
    logger.error("google token exchange returned no refresh token", {});
    throw new ApiError(
      502,
      "Google did not return a refresh token. Please try connecting again.",
      "google_no_refresh_token",
    );
  }
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresIn: typeof data.expires_in === "number" ? data.expires_in : null,
    scope: data.scope ?? null,
  };
}

/** Exchanges a stored refresh token for a fresh access token. */
export async function refreshAccessToken(
  refreshToken: string,
  fetchFn: typeof fetch = fetch,
): Promise<GoogleTokens> {
  requireGoogleConfigured();
  const data = await postToken(
    {
      refresh_token: refreshToken,
      client_id: process.env.GOOGLE_CLIENT_ID as string,
      client_secret: process.env.GOOGLE_CLIENT_SECRET as string,
      grant_type: "refresh_token",
    },
    fetchFn,
  );
  if (!data.access_token) {
    throw new ApiError(502, "Google did not return an access token.", "google_token_exchange_failed");
  }
  return {
    accessToken: data.access_token,
    // Google usually does NOT rotate the refresh token on refresh; when it
    // does, the new one must be persisted by the caller.
    refreshToken: data.refresh_token ?? null,
    expiresIn: typeof data.expires_in === "number" ? data.expires_in : null,
    scope: data.scope ?? null,
  };
}

export interface GoogleProfile {
  id: string;
  email: string;
}

/** Fetches the Google account id + email for an access token (userinfo). Throws when Google returns no id/email. */
export async function fetchGoogleProfile(accessToken: string, fetchFn: typeof fetch = fetch): Promise<GoogleProfile> {
  let res: Response;
  try {
    res = await fetchFn(GOOGLE_USERINFO_URL, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  } catch (err) {
    logger.error("google userinfo request failed", { error: err instanceof Error ? err.message : String(err) });
    throw new ApiError(502, "Could not read the Google account profile.", "google_profile_failed");
  }
  const data = (await res.json().catch(() => ({}))) as { sub?: string; email?: string };
  const id = data.sub ?? null;
  const email = data.email ?? null;
  if (!res.ok || !id || !email) {
    throw new ApiError(502, "Google did not return an account id and email.", "google_profile_failed");
  }
  return { id, email };
}
