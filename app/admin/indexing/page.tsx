import Link from "next/link";
import { connectDB } from "@/lib/db";
import { IndexingSubmissionModel } from "@/models/IndexingSubmission";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { RetryIndexingButton } from "./_components/retry-button";

export const dynamic = "force-dynamic";

const STATUS_VARIANT: Record<string, "default" | "secondary" | "success" | "warning" | "destructive"> = {
  submitted: "default",
  indexed: "success",
  pending: "warning",
  failed: "destructive",
  skipped: "secondary",
};

const STATUS_NOTE: Record<string, string> = {
  submitted: "Google accepted the indexing request (acceptance is not a guarantee of indexing).",
  indexed: "Google's inspect verdict says this URL is already indexed.",
  pending: "Deferred — Google rate limit (429). Retried on the next daily run, or retry now.",
  failed: "The submission errored. See the error below and retry.",
  skipped: "No submission was made — Google Search Console was not connected (or the authorization had expired). This is an honest record of a non-submission.",
};

export default async function IndexingPage() {
  await connectDB();
  const rows = await IndexingSubmissionModel.find({})
    .sort({ updatedAt: -1 })
    .limit(100)
    .populate("article", "title slug status")
    .lean();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Indexing</h1>
        <p className="text-sm text-muted-foreground">
          Every URL the daily job submitted (or skipped) for Google indexing, via the Search Console URL
          Inspection API. &ldquo;Skipped&rdquo; means no submission was made — it is never presented as submitted.
        </p>
      </div>

      {rows.length === 0 ? (
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">
              No indexing submissions yet. The daily job records one row per article it publishes — or per
              article it skips when Search Console is not connected (see{" "}
              <Link href="/admin/google" className="underline">Google Search Console</Link>).
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {rows.map((r) => {
            const article = r.article as { title?: string; slug?: string; status?: string } | null;
            return (
              <Card key={String(r._id)}>
                <CardHeader>
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle className="text-base">
                      {article?.title ?? r.url}
                    </CardTitle>
                    <Badge variant={STATUS_VARIANT[r.status] ?? "secondary"}>{r.status}</Badge>
                  </div>
                  <CardDescription>
                    <a href={r.url} target="_blank" rel="noreferrer" className="break-all hover:underline">
                      {r.url}
                    </a>
                    {article?.slug ? ` · /news/${article.slug}` : ""}
                    {` · attempts: ${r.attempts}`}
                    {r.submittedAt ? ` · submitted ${new Date(r.submittedAt).toLocaleString()}` : ""}
                    {r.lastCheckedAt ? ` · last checked ${new Date(r.lastCheckedAt).toLocaleString()}` : ""}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2">
                  <p className="text-sm text-muted-foreground">{STATUS_NOTE[r.status] ?? ""}</p>
                  {r.error && <p className="text-sm text-destructive">{r.error}</p>}
                  {(r.status === "failed" || r.status === "pending" || r.status === "skipped") && (
                    <RetryIndexingButton submissionId={String(r._id)} />
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
