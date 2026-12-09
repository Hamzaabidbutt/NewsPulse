import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { handleApiError, requireAdminCapability, getAutomationSettings } from "@/lib/admin";
import { checkRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { automationSettingsSchema } from "@/lib/validation";
import { AutomationSettingsModel } from "@/models/AutomationSettings";
import { CategoryModel } from "@/models/Category";
import { requireRole } from "@/lib/auth";

/** GET /api/admin/settings — current automation settings (admin + editor can read). */
export async function GET() {
  try {
    await requireRole("admin", "editor");
    const settings = await getAutomationSettings();
    return NextResponse.json({
      ok: true,
      settings: {
        dailyTarget: settings?.dailyTarget,
        researchCron: settings?.researchCron,
        publishCron: settings?.publishCron,
        preferredCategories: (settings?.preferredCategories ?? []).map(String),
        geography: settings?.geography,
        language: settings?.language,
        aiModel: settings?.aiModel,
        minQualityScore: settings?.minQualityScore,
        minTopicScore: settings?.minTopicScore ?? 40,
        autoPublish: settings?.autoPublish,
        manualApproval: settings?.manualApproval,
        isPaused: settings?.isPaused,
        updatedAt: settings?.updatedAt,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

/** PUT /api/admin/settings — admin only. Validated with zod; persists to the singleton doc. */
export async function PUT(req: Request) {
  try {
    const user = await requireAdminCapability("settings.manage");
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
    const body: unknown = await req.json().catch(() => null);
    const parsed = automationSettingsSchema.parse(body);
    await connectDB();
    // Preferred categories must exist.
    if (parsed.preferredCategories.length > 0) {
      const count = await CategoryModel.countDocuments({ _id: { $in: parsed.preferredCategories } });
      if (count !== parsed.preferredCategories.length) {
        return NextResponse.json(
          { ok: false, error: { code: "invalid_category", message: "One or more preferred categories do not exist." } },
          { status: 400 },
        );
      }
    }
    const settings = await AutomationSettingsModel.findOneAndUpdate(
      { key: "singleton" },
      { $set: { ...parsed } },
      { upsert: true, returnDocument: "after" },
    ).lean();
    return NextResponse.json({
      ok: true,
      settings: {
        dailyTarget: settings?.dailyTarget,
        researchCron: settings?.researchCron,
        publishCron: settings?.publishCron,
        preferredCategories: (settings?.preferredCategories ?? []).map(String),
        geography: settings?.geography,
        language: settings?.language,
        aiModel: settings?.aiModel,
        minQualityScore: settings?.minQualityScore,
        minTopicScore: settings?.minTopicScore ?? 40,
        autoPublish: settings?.autoPublish,
        manualApproval: settings?.manualApproval,
        isPaused: settings?.isPaused,
        updatedAt: settings?.updatedAt,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
