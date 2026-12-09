import Link from "next/link";
import { getOverviewStats } from "@/lib/overview";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";

function StatCard({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-3xl">{value}</CardTitle>
      </CardHeader>
      {hint && (
        <CardContent className="pt-0">
          <p className="text-xs text-muted-foreground">{hint}</p>
        </CardContent>
      )}
    </Card>
  );
}

export default async function AdminOverviewPage() {
  let stats;
  try {
    stats = await getOverviewStats();
  } catch {
    return (
      <div>
        <h1 className="text-2xl font-bold">Overview</h1>
        <Card className="mt-4">
          <CardContent className="pt-6">
            <p className="text-sm text-destructive">
              Could not load dashboard stats — the database may be unreachable. Check MONGODB_URI and try again.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }
  const pct = Math.min(100, Math.round((stats.dailyProgress.publishedToday / Math.max(1, stats.dailyProgress.target)) * 100));
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Overview</h1>
          <p className="text-sm text-muted-foreground">What NewsPulse published, queued and discovered today.</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={stats.automation.isPaused ? "warning" : "success"}>
            {stats.automation.isPaused ? "Automation paused" : "Automation running"}
          </Badge>
          <Badge variant={stats.automation.autoPublish ? "warning" : "secondary"}>
            {stats.automation.autoPublish ? "Auto-publish ON" : "Manual approval"}
          </Badge>
          <Button asChild variant="outline" size="sm">
            <Link href="/admin/settings">Automation settings</Link>
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total published" value={stats.totalPublished} />
        <StatCard
          label="Published today"
          value={stats.publishedToday}
          hint={`Daily target: ${stats.dailyProgress.target}`}
        />
        <StatCard label="Scheduled" value={stats.scheduled} hint={`${stats.publishingQueueSize} in publishing queue`} />
        <StatCard label="Drafts" value={stats.drafts} />
        <StatCard label="Topics discovered" value={stats.topicsDiscovered} hint="Awaiting review" />
        <StatCard label="Research queue" value={stats.researchQueueSize} hint="Topics to research" />
        <StatCard
          label="Failed generations"
          value={stats.failedGenerations}
          hint={stats.failedGenerations > 0 ? "Check generation logs" : "No failures recorded"}
        />
        <StatCard label="Daily progress" value={pct} hint={`${stats.dailyProgress.publishedToday} of ${stats.dailyProgress.target} articles`} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Today&apos;s progress</CardTitle>
          <CardDescription>
            {stats.dailyProgress.publishedToday} of {stats.dailyProgress.target} articles published today.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="h-3 w-full overflow-hidden rounded-full bg-muted">
            <div className="h-full bg-primary" style={{ width: `${pct}%` }} />
          </div>
          {stats.lastDailyShortfall && (
            <div className="mt-4 space-y-1">
              <p className="text-sm font-medium">
                Last daily run ({stats.lastDailyShortfall.date}): published {stats.lastDailyShortfall.published}/
                {stats.lastDailyShortfall.target}
                {stats.lastDailyShortfall.missing > 0
                  ? ` — ${stats.lastDailyShortfall.missing} slot(s) left empty`
                  : " — target met"}
              </p>
              {stats.lastDailyShortfall.reasons.length > 0 && (
                <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
                  {stats.lastDailyShortfall.reasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Recent publishing activity</CardTitle>
          <CardDescription>Latest audit-log entries (who did what, when).</CardDescription>
        </CardHeader>
        <CardContent>
          {stats.recentActivity.length === 0 ? (
            <p className="text-sm text-muted-foreground">No publishing activity yet.</p>
          ) : (
            <ul className="space-y-3">
              {stats.recentActivity.map((h) => (
                <li key={h.id} className="flex items-start justify-between gap-4 border-b pb-3 last:border-0 last:pb-0">
                  <div>
                    <p className="text-sm">
                      <span className="font-medium capitalize">{h.action}</span>{" "}
                      {h.article ? (
                        <Link href={`/admin/articles/${h.article.id}`} className="font-medium hover:underline">
                          {h.article.title}
                        </Link>
                      ) : (
                        <span className="text-muted-foreground">(article deleted)</span>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      by {h.actorName}
                      {h.note ? ` — ${h.note}` : ""}
                    </p>
                  </div>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {new Date(h.at).toLocaleString()}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
