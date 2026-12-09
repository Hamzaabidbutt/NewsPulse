"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

export interface GenerationStatus {
  status: string;
  qualityScore: number | null;
  articleId: string | null;
  error: string | null;
}

export function TopicActions({
  id,
  status,
  gen,
}: {
  id: string;
  status: string;
  gen?: GenerationStatus | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [generatedArticleId, setGeneratedArticleId] = useState<string | null>(null);

  async function setStatus(next: string) {
    setBusy(next);
    setError(null);
    const res = await fetch(`/api/admin/topics/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: next }),
    });
    const data: { ok?: boolean; error?: { message?: string } } = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok || !data.ok) {
      setError(data.error?.message ?? "Could not update the topic.");
      return;
    }
    router.refresh();
  }

  async function generate() {
    setBusy("generate");
    setError(null);
    setGeneratedArticleId(null);
    const res = await fetch("/api/admin/articles/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topicId: id }),
    });
    const data: {
      ok?: boolean;
      code?: string;
      articleId?: string | null;
      qualityScore?: number | null;
      error?: string | null;
      note?: string;
    } = await res.json().catch(() => ({}));
    setBusy(null);
    if (data.articleId) setGeneratedArticleId(data.articleId);
    if (!res.ok || !data.ok) {
      // Honest configuration states are shown as-is, not as generic errors.
      setError(data.error ?? data.note ?? "Generation failed.");
      return;
    }
    router.refresh();
  }

  const canGenerate = status === "discovered" || status === "approved";

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex gap-2">
        {canGenerate && (
          <Button size="sm" disabled={busy !== null} onClick={generate}>
            {busy === "generate" ? "Generating…" : "Generate"}
          </Button>
        )}
        {status !== "approved" && (
          <Button size="sm" disabled={busy !== null} onClick={() => setStatus("approved")}>
            {busy === "approved" ? "…" : "Approve"}
          </Button>
        )}
        {status !== "rejected" && (
          <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => setStatus("rejected")}>
            {busy === "rejected" ? "…" : "Reject"}
          </Button>
        )}
        {status === "approved" && (
          <Button size="sm" variant="secondary" disabled={busy !== null} onClick={() => setStatus("used")}>
            {busy === "used" ? "…" : "Mark used"}
          </Button>
        )}
      </div>
      {gen && (
        <p className="text-xs text-muted-foreground">
          Generation: {gen.status}
          {gen.qualityScore !== null ? ` · QA ${gen.qualityScore}` : ""}
          {gen.articleId && (
            <>
              {" · "}
              <Link className="underline" href={`/admin/articles/${gen.articleId}`}>
                View draft
              </Link>
            </>
          )}
        </p>
      )}
      {generatedArticleId && (
        <p className="text-xs text-muted-foreground">
          <Link className="underline" href={`/admin/articles/${generatedArticleId}`}>
            View generated draft
          </Link>
        </p>
      )}
      {error && <p className="max-w-64 text-right text-xs text-destructive">{error}</p>}
    </div>
  );
}
