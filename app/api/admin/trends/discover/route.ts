import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { handleApiError, requireAdminCapability, getAutomationSettings } from "@/lib/admin";
import { checkRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { discoverTrends } from "@/lib/trends/discover";
import type { SessionUser } from "@/lib/auth";

/**
 * POST /api/admin/trends/discover — admin/editor (topics.manage).
 * Runs the same discovery as `npm run trends:discover` (Google News RSS
 * -> scored topics + research sources) and returns the run summary.
 * Discovery is idempotent: re-running creates zero duplicates.
 */
export async function POST() {
  try {
    const user: SessionUser = await requireAdminCapability("topics.manage");
    const rl = checkRateLimit(
      `admin-mutation:${user.id}`,
      RATE_LIMITS.adminMutations.limit,
      RATE_LIMITS.adminMutations.windowMs,
    );
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false, error: { code: "rate_limited", message: "Too many requests, please try again later." } },
        { status: 429 },
      );
    }
    await connectDB();
    const settings = await getAutomationSettings();
    const summary = await discoverTrends({
      settings: {
        minTopicScore: settings?.minTopicScore ?? 40,
        preferredCategoryIds: (settings?.preferredCategories ?? []).map(String),
        geography: settings?.geography ?? "Global",
        language: settings?.language ?? "en",
        isPaused: settings?.isPaused ?? false,
        dailyTarget: settings?.dailyTarget ?? 5,
      },
    });
    return NextResponse.json({ ok: true, summary });
  } catch (err) {
    return handleApiError(err);
  }
}
