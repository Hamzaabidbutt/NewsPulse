import { connectDB } from "@/lib/db";
import { requireAdminCapability } from "@/lib/admin";
import { googleConfigured } from "@/lib/google/oauth";
import { defaultPropertyUrl, listGoogleAccounts } from "@/lib/google/accounts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DisconnectGoogleButton, PropertyUrlForm } from "./_components/google-actions";

export const dynamic = "force-dynamic";

const STATUS_VARIANT: Record<string, "success" | "warning" | "secondary"> = {
  active: "success",
  expired: "warning",
  disconnected: "secondary",
};

export default async function GoogleAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ oauth?: string; message?: string }>;
}) {
  const params = await searchParams;
  let canManage = true;
  try {
    await requireAdminCapability("settings.manage");
  } catch {
    canManage = false;
  }
  if (!canManage) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold">Google Search Console</h1>
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">
              Only admins can connect Google accounts. Ask an admin to connect Search Console.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  await connectDB();
  const configured = googleConfigured();
  const accounts = await listGoogleAccounts();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Google Search Console</h1>
        <p className="text-sm text-muted-foreground">
          Connect the Google account that owns this site&apos;s Search Console property. New articles are then
          submitted for indexing every day by the daily job.
        </p>
      </div>

      {params.oauth === "connected" && (
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm font-medium text-emerald-600">Google account connected.</p>
          </CardContent>
        </Card>
      )}
      {params.oauth === "error" && (
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-destructive">
              Google connection failed: {params.message ?? "Please try again."}
            </p>
          </CardContent>
        </Card>
      )}

      {!configured && (
        <Card>
          <CardHeader>
            <CardTitle>Google OAuth is not configured</CardTitle>
            <CardDescription>
              Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET as environment variables (Vercel, production) and
              restart/redeploy. Until then the Connect button cannot work and every indexing attempt is honestly
              recorded as &ldquo;skipped: GSC not connected&rdquo; — nothing is ever faked as submitted.
            </CardDescription>
          </CardHeader>
        </Card>
      )}

      {accounts.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Google Search Console not connected</CardTitle>
            <CardDescription>
              No Google account is connected yet. New articles are submitted to the Google News sitemap only;
              no URL Inspection submissions have been made. Connect the account that owns the Search Console
              property for this site.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {configured ? (
              <Button asChild>
                <a href="/api/google/oauth/authorize">Connect Google account</a>
              </Button>
            ) : (
              <p className="text-sm text-muted-foreground">
                Configure the OAuth client first (see setup steps below), then come back here to connect.
              </p>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {accounts.map((a) => (
            <Card key={a.id}>
              <CardContent className="space-y-3 pt-6">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{a.email}</span>
                  <Badge variant={STATUS_VARIANT[a.status] ?? "secondary"}>{a.status}</Badge>
                  {a.status === "expired" && (
                    <span className="text-sm text-muted-foreground">
                      Authorization expired — reconnect below to restore indexing.
                    </span>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  Scopes: {a.scopes.length > 0 ? a.scopes.join(", ") : "—"} · Connected{" "}
                  {new Date(a.createdAt).toLocaleString()}
                </p>
                <PropertyUrlForm accountId={a.id} propertyUrl={a.propertyUrl} />
                <div className="flex flex-wrap items-center gap-2">
                  {configured && (
                    <Button asChild variant="outline" size="sm">
                      <a href="/api/google/oauth/authorize">
                        {a.status === "active" ? "Reconnect" : "Connect again"}
                      </a>
                    </Button>
                  )}
                  {a.status !== "disconnected" && (
                    <DisconnectGoogleButton accountId={a.id} email={a.email} />
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
          {configured && (
            <Button asChild variant="outline">
              <a href="/api/google/oauth/authorize">Connect another Google account</a>
            </Button>
          )}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Setup steps (one-time, manual)</CardTitle>
          <CardDescription>Docs: docs/DELIVERY.md, Phase 7 section.</CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
            <li>Create a Google Cloud project and enable the Search Console API.</li>
            <li>
              Create an OAuth client (Web application) with redirect URI{" "}
              <code className="text-foreground">https://automated-news-platform-two.vercel.app/api/google/oauth/callback</code>
            </li>
            <li>Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET as Vercel env vars (production) and redeploy.</li>
            <li>Connect the Google account that owns the Search Console property, using the button above.</li>
            <li>
              Verify the site in Search Console (property{" "}
              <code className="text-foreground">{defaultPropertyUrl()}</code>) — meta-tag verification is
              built in; set GOOGLE_SITE_VERIFICATION to the token from Search Console.
            </li>
          </ol>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Honest limits</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            <li>
              NewsPulse does <strong className="text-foreground">not</strong> use the Google Indexing API — it
              is officially only for JobPosting and BroadcastEvent (livestream) pages, not news articles. News
              articles are submitted through the Search Console URL Inspection API (inspect + requestIndexing),
              alongside the Google News sitemap.
            </li>
            <li>
              requestIndexing is a <em>request</em>, not a guarantee: Google decides whether and when to index
              a URL. A 200 from Google means the request was accepted.
            </li>
            <li>
              Google documents a default quota of 200 URL Inspection API requests per day per Cloud project.
              NewsPulse submits at most 5 articles/day (2 calls each = 10/day), far under the limit. A 429 is
              retried twice with backoff; if it still fails the URL is recorded &ldquo;pending&rdquo; and retried
              on the next run.
            </li>
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
