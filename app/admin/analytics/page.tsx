import Link from "next/link";
import { getAnalytics } from "@/lib/analytics";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export const dynamic = "force-dynamic";

export default async function AnalyticsPage() {
  let data;
  try {
    data = await getAnalytics();
  } catch {
    return (
      <div>
        <h1 className="text-2xl font-bold">Analytics</h1>
        <Card className="mt-4">
          <CardContent className="pt-6">
            <p className="text-sm text-destructive">
              Could not load analytics — the database may be unreachable. Check MONGODB_URI and try again.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }
  const maxDaily = Math.max(1, ...data.daily.map((d) => d.count));
  const maxCat = Math.max(1, ...data.byCategory.map((c) => c.count));
  const totalViews = data.topArticles.reduce((s, a) => s + a.viewCount, 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Analytics</h1>
        <p className="text-sm text-muted-foreground">
          Real numbers from the NewsPulse database. {data.totalPublished} published article(s) in total.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Articles by category</CardTitle>
          <CardDescription>Published articles per category.</CardDescription>
        </CardHeader>
        <CardContent>
          {data.byCategory.length === 0 ? (
            <p className="text-sm text-muted-foreground">No published articles yet — nothing to break down by category.</p>
          ) : (
            <ul className="space-y-3">
              {data.byCategory.map((c) => (
                <li key={c.categoryId}>
                  <div className="flex justify-between text-sm">
                    <span>{c.categoryName}</span>
                    <span className="font-medium">{c.count}</span>
                  </div>
                  <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div className="h-full bg-primary" style={{ width: `${(c.count / maxCat) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Daily publishing activity — last 30 days</CardTitle>
          <CardDescription>Articles published per day (real publish dates, zero-filled).</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex h-32 items-end gap-1">
            {data.daily.map((d) => (
              <div
                key={d.date}
                title={`${d.date}: ${d.count} article(s)`}
                className="flex-1 rounded-sm bg-primary"
                style={{ height: `${Math.max(d.count > 0 ? 6 : 2, (d.count / maxDaily) * 100)}%`, opacity: d.count > 0 ? 1 : 0.15 }}
              />
            ))}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            {data.daily[0]?.date} → {data.daily[data.daily.length - 1]?.date} ·{" "}
            {data.daily.reduce((s, d) => s + d.count, 0)} article(s) published in the last 30 days.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Top articles by views</CardTitle>
          <CardDescription>Real view counts — every read increments viewCount; nothing is seeded.</CardDescription>
        </CardHeader>
        <CardContent>
          {data.topArticles.length === 0 ? (
            <p className="text-sm text-muted-foreground">No published articles yet.</p>
          ) : (
            <ol className="space-y-2">
              {data.topArticles.map((a, i) => (
                <li key={a.id} className="flex items-center justify-between gap-4 border-b pb-2 text-sm last:border-0 last:pb-0">
                  <span>
                    <span className="mr-2 font-medium text-muted-foreground">{i + 1}.</span>
                    <Link href={`/news/${a.slug}`} target="_blank" className="hover:underline">{a.title}</Link>
                  </span>
                  <Badge variant="secondary">{a.viewCount} views</Badge>
                </li>
              ))}
            </ol>
          )}
          <p className="mt-3 text-xs text-muted-foreground">Total views across top 10: {totalViews}.</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Google Search Console</CardTitle>
          <CardDescription>Search performance data — not connected yet.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Badge variant="warning">Not connected</Badge>
          <p className="text-sm text-muted-foreground">{data.googleSearchConsole.message}</p>
          <div className="rounded-md bg-muted p-4 text-sm">
            <p className="font-medium">How to connect (Phase 3):</p>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted-foreground">
              <li>Create a Google Cloud project and enable the Search Console API.</li>
              <li>Create OAuth 2.0 credentials and connect the site owner&apos;s Google account.</li>
              <li>Verify ownership of the NewsPulse domain in Google Search Console.</li>
              <li>Store the refresh token securely; the analytics page will then show real impressions, clicks and indexed pages.</li>
            </ol>
            <p className="mt-2 text-muted-foreground">
              Until then, no impressions, clicks or indexing numbers are shown anywhere — they are not estimated or faked.
            </p>
          </div>
          {data.failedGenerations > 0 && (
            <p className="text-sm text-amber-600">{data.failedGenerations} failed generation(s) recorded — see generation logs.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
