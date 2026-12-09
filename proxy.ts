import { NextResponse, type NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";

/**
 * HTTP-layer auth boundary for the admin area (proxy, formerly middleware).
 *
 * The admin UI itself is Phase 2 — this guard exists now so /admin* is
 * never reachable without a signed-in session. `getToken` fully validates
 * the NextAuth JWT (signature + expiry) with NEXTAUTH_SECRET — this is not
 * a cookie-presence check. If the secret is unset, getToken returns null
 * and everyone is redirected (fail closed).
 *
 * Public pages (/, /news/*, /category/*, SEO files, /api/health,
 * /api/newsletter) are intentionally NOT matched here.
 */
export async function proxy(req: NextRequest) {
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
  if (!token) {
    const loginUrl = new URL("/login", req.url);
    return NextResponse.redirect(loginUrl);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*"],
};
