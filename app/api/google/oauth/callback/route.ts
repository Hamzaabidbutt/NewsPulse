/**
 * GET /api/google/oauth/callback — finish the Google OAuth flow.
 *
 * Verifies the `state` query param against the httpOnly state cookie
 * (mismatch/missing -> 400), exchanges the code for tokens, reads the
 * account profile, encrypts + stores the refresh token, and redirects
 * to /admin/google with a success/error flag. No tokens are ever logged
 * or placed in the redirect URL.
 */
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { connectAccount } from "@/lib/google/accounts";
import {
  STATE_COOKIE_NAME,
  exchangeCodeForTokens,
  fetchGoogleProfile,
  verifyStateToken,
} from "@/lib/google/oauth";
import { ApiError } from "@/lib/errors";
import { logger } from "@/lib/logger";

function redirectToGoogleAdmin(outcome: string, message?: string): NextResponse {
  const base = (process.env.NEXTAUTH_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const url = new URL("/admin/google", base);
  url.searchParams.set("oauth", outcome);
  if (message) url.searchParams.set("message", message);
  return NextResponse.redirect(url);
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const code = searchParams.get("code");
    const state = searchParams.get("state");
    const error = searchParams.get("error");
    if (error) {
      logger.warn("google oauth callback error from provider", { error });
      return redirectToGoogleAdmin("error", "Google refused the connection request.");
    }
    const jar = await cookies();
    const storedState = jar.get(STATE_COOKIE_NAME)?.value;
    if (!verifyStateToken(storedState, state)) {
      return redirectToGoogleAdmin("error", "OAuth state did not match. Please try connecting again.");
    }
    if (!code) {
      return redirectToGoogleAdmin("error", "Google did not return an authorization code.");
    }
    const tokens = await exchangeCodeForTokens(code);
    const profile = await fetchGoogleProfile(tokens.accessToken);
    await connectAccount(tokens, profile);
    const res = redirectToGoogleAdmin("connected");
    res.cookies.set(STATE_COOKIE_NAME, "", { path: "/api/google/oauth/callback", maxAge: 0 });
    return res;
  } catch (err) {
    const message =
      err instanceof ApiError
        ? err.message
        : "Could not complete the Google connection. Please try again.";
    logger.error("google oauth callback failed", { error: err instanceof Error ? err.message : String(err) });
    return redirectToGoogleAdmin("error", message);
  }
}
