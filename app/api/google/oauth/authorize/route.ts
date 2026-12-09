/**
 * GET /api/google/oauth/authorize — start the Google Search Console
 * OAuth flow (admin only, settings.manage).
 *
 * Builds the Google consent URL with a fresh random `state`, stores the
 * state in an httpOnly cookie (10 min), and redirects to Google.
 * Returns 503 google_not_configured when GOOGLE_CLIENT_ID /
 * GOOGLE_CLIENT_SECRET are missing.
 */
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { handleApiError, requireAdminCapability } from "@/lib/admin";
import {
  STATE_COOKIE_MAX_AGE_SECONDS,
  STATE_COOKIE_NAME,
  buildAuthorizeUrl,
  createStateToken,
} from "@/lib/google/oauth";

export async function GET() {
  try {
    await requireAdminCapability("settings.manage");
    const state = createStateToken();
    const url = buildAuthorizeUrl(state);
    const jar = await cookies();
    jar.set(STATE_COOKIE_NAME, state, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/api/google/oauth/callback",
      maxAge: STATE_COOKIE_MAX_AGE_SECONDS,
    });
    return NextResponse.redirect(url);
  } catch (err) {
    return handleApiError(err);
  }
}
