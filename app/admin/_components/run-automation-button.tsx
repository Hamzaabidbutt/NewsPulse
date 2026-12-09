"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface LastJob {
  id: string;
  status: string;
  attempts: number;
  result: {
    published?: number;
    target?: number;
    drafts?: number;
    queuePublished?: number;
    shortfall?: { missing?: number; reasons?: string[] };
  } | null;
}

/** "Run now" — trigger today's daily job through the runner and show what happened. */
export function RunAutomationButton({ lastJob }: { lastJob: LastJob | null }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<LastJob | null>(lastJob);
  const [chunks, setChunks] = useState<string[]>([]);

  async function onRun() {
    setBusy(true);
    setError(null);
    setChunks([]);
    const res = await fetch("/api/admin/automation/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const data: {
      ok?: boolean;
      status?: string;
      attempts?: number;
      chunks?: string[];
      done?: boolean;
      skipped?: string;
      job?: { id: string; status: string; attempts: number; result: LastJob["result"] };
      error?: { message?: string };
    } = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok || !data.ok) {
      setError(data.error?.message ?? "Could not run the automation job.");
      return;
    }
    setChunks(data.chunks ?? []);
    if (data.job) {
      setResult({ id: data.job.id, status: data.job.status, attempts: data.job.attempts, result: data.job.result });
    }
  }

  const shortfall = result?.result?.shortfall;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Run the daily job now</CardTitle>
        <CardDescription>
          Runs today&apos;s scheduled job (discover → select → generate → publish queue → index in Search
          Console → report) in bounded chunks. A job that does not finish in one run resumes where it stopped — press Run again.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Button onClick={onRun} disabled={busy}>
          {busy ? "Running…" : "Run now"}
        </Button>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {chunks.length > 0 && (
          <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
            {chunks.map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ul>
        )}
        {result && (
          <div className="space-y-1 text-sm">
            <p>
              Last job: <span className="font-medium">{result.status}</span> (attempts: {result.attempts})
            </p>
            {result.result && (
              <>
                <p>
                  Published {result.result.published ?? 0}/{result.result.target ?? 0}
                  {typeof result.result.drafts === "number" ? `, ${result.result.drafts} draft(s)` : ""}
                  {typeof result.result.queuePublished === "number" && result.result.queuePublished > 0
                    ? `, ${result.result.queuePublished} from the queue`
                    : ""}
                </p>
                {shortfall && shortfall.missing !== undefined && shortfall.missing > 0 && (
                  <div>
                    <p className="font-medium">Shortfall: {shortfall.missing} slot(s) left empty.</p>
                    <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
                      {(shortfall.reasons ?? []).map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
