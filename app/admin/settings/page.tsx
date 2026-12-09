import { getServerSession } from "next-auth";
import { authOptions, type SessionUser } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { getAutomationSettings } from "@/lib/admin";
import { CategoryModel } from "@/models/Category";
import { ScheduledJobModel } from "@/models/ScheduledJob";
import { Card, CardContent } from "@/components/ui/card";
import { SettingsForm } from "../_components/settings-form";
import { RunAutomationButton } from "../_components/run-automation-button";
import { DEFAULT_AI_MODEL } from "@/lib/generation/provider";

export const dynamic = "force-dynamic";

/** /admin/settings — admin only. Editors see an honest access-denied card, not a 500. */
export default async function SettingsPage() {
  const session = await getServerSession(authOptions);
  const user = session?.user as unknown as SessionUser | undefined;
  if (user?.role !== "admin") {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold">Automation settings</h1>
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm">
              Only admins can change automation settings. You are signed in as an editor ({user?.email ?? "unknown"}).
              Ask an admin to change these settings.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }
  await connectDB();
  const [settings, categories, lastJob] = await Promise.all([
    getAutomationSettings(),
    CategoryModel.find({ isActive: true }).sort({ order: 1 }).lean(),
    ScheduledJobModel.findOne({ kind: "daily-publish" }).sort({ updatedAt: -1 }).lean(),
  ]);
  const lastJobView = lastJob
    ? {
        id: String(lastJob._id),
        status: lastJob.status,
        attempts: lastJob.attempts,
        result: ((lastJob.payload?.progress as { result?: unknown } | undefined)?.result ?? null) as {
          published?: number;
          target?: number;
          drafts?: number;
          queuePublished?: number;
          shortfall?: { missing?: number; reasons?: string[] };
        } | null,
      }
    : null;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Automation settings</h1>
        <p className="text-sm text-muted-foreground">
          Controls the research → generation → publish pipeline. Auto-publish stays off until Adam enables it.
        </p>
      </div>
      <RunAutomationButton lastJob={lastJobView} />
      <SettingsForm
        initial={{
          dailyTarget: settings?.dailyTarget ?? 5,
          researchCron: settings?.researchCron ?? "0 6 * * *",
          publishCron: settings?.publishCron ?? "0 8,12,16 * * *",
          preferredCategories: (settings?.preferredCategories ?? []).map(String),
          geography: settings?.geography ?? "Global",
          language: settings?.language ?? "en",
          aiModel: settings?.aiModel ?? DEFAULT_AI_MODEL,
          minQualityScore: settings?.minQualityScore ?? 70,
          autoPublish: settings?.autoPublish ?? false,
          manualApproval: settings?.manualApproval ?? true,
          isPaused: settings?.isPaused ?? false,
        }}
        categories={categories.map((c) => ({ id: String(c._id), name: c.name }))}
      />
    </div>
  );
}
