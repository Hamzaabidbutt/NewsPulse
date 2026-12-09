import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { checkRateLimit, clientKey, RATE_LIMITS } from "@/lib/rate-limit";

/**
 * NextAuth route handler.
 *
 * IMPORTANT: the App Router context ({ params }) MUST be forwarded to the
 * NextAuth handler — it dispatches on `context.params` to choose the App
 * Router handler; calling it with only the request falls through to the
 * Pages Router handler, which crashes on `req.query` (undefined).
 *
 * POST (sign-in attempts) is rate limited: 10 attempts per 15 minutes
 * per IP (Phase 2 — Phase 1 shipped without auth rate limiting).
 */
const nextAuthHandler = NextAuth(authOptions);

type AuthCtx = { params: Promise<{ nextauth: string[] }> };

export async function GET(req: Request, ctx: AuthCtx) {
  return nextAuthHandler(req, ctx);
}

export async function POST(req: Request, ctx: AuthCtx) {
  const rl = checkRateLimit(
    `auth:${clientKey(req)}`,
    RATE_LIMITS.auth.limit,
    RATE_LIMITS.auth.windowMs,
  );
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many sign-in attempts. Please try again later." },
      { status: 429 },
    );
  }
  return nextAuthHandler(req, ctx);
}
