"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

/** Retry one failed/pending/skipped indexing submission. */
export function RetryIndexingButton({ submissionId }: { submissionId: string }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onRetry() {
    setBusy(true);
    setError(null);
    setResult(null);
    const res = await fetch("/api/admin/indexing/retry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ submissionId }),
    });
    const data: {
      ok?: boolean;
      summary?: { submitted?: number; indexed?: number; failed?: number; skipped?: number; pending?: number };
      error?: { message?: string };
    } = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok || !data.ok) {
      setError(data.error?.message ?? "Retry failed.");
      return;
    }
    const s = data.summary ?? {};
    setResult(
      `Retry done: ${s.submitted ?? 0} submitted, ${s.indexed ?? 0} already indexed, ${s.failed ?? 0} failed, ${s.skipped ?? 0} skipped, ${s.pending ?? 0} pending. Refresh the page to see the updated status.`,
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <Button variant="outline" size="sm" onClick={onRetry} disabled={busy}>
        {busy ? "Retrying…" : "Retry"}
      </Button>
      {result && <span className="text-xs text-muted-foreground">{result}</span>}
      {error && <span className="text-xs text-destructive">{error}</span>}
    </div>
  );
}
