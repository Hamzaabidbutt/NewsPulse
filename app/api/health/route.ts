import { NextResponse } from "next/server";
import { connection } from "next/server";
import { dbConfigured } from "@/lib/db";

/**
 * GET /api/health — unauthenticated liveness/config check for deploys.
 * Reports whether the database is configured; it does NOT connect to
 * Mongo (that would make the endpoint slow) and never exposes secrets.
 *
 * `connection()` forces request-time execution: without it Next.js
 * prerenders this route at build time, baking in the build-time
 * environment (where the env vars are usually unset) instead of the
 * runtime environment.
 */
export async function GET() {
  await connection();
  return NextResponse.json({
    ok: true,
    version: "0.2.0-phase2",
    db: { configured: dbConfigured() },
  });
}
