"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

export function ArticleRowActions({ id, status }: { id: string; status: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleAt, setScheduleAt] = useState("");

  async function call(url: string, method: string, body?: unknown) {
    setBusy(url);
    setError(null);
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data: { ok?: boolean; error?: { message?: string } } = await res.json().catch(() => ({}));
    setBusy(null);
    if (!res.ok || !data.ok) {
      setError(data.error?.message ?? "Action failed.");
      return false;
    }
    router.refresh();
    return true;
  }

  async function onDelete() {
    if (!window.confirm("Delete this article? This cannot be undone.")) return;
    await call(`/api/admin/articles/${id}`, "DELETE");
  }

  async function onSchedule(e: React.FormEvent) {
    e.preventDefault();
    const ok = await call(`/api/admin/articles/${id}/schedule`, "POST", {
      scheduledFor: new Date(scheduleAt).toISOString(),
    });
    if (ok) setScheduleOpen(false);
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex flex-wrap justify-end gap-2">
        {status !== "published" && (
          <Button size="sm" disabled={busy !== null} onClick={() => call(`/api/admin/articles/${id}/publish`, "POST")}>
            {busy?.endsWith("/publish") ? "…" : "Publish now"}
          </Button>
        )}
        {status !== "published" && (
          <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => setScheduleOpen((v) => !v)}>
            Schedule
          </Button>
        )}
        <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => router.push(`/admin/articles/${id}/preview`)}>
          Preview
        </Button>
        <Button size="sm" variant="destructive" disabled={busy !== null} onClick={onDelete}>
          Delete
        </Button>
      </div>
      {scheduleOpen && (
        <form onSubmit={onSchedule} className="mt-1 flex gap-2">
          <input
            type="datetime-local"
            required
            value={scheduleAt}
            onChange={(e) => setScheduleAt(e.target.value)}
            className="h-8 rounded-md border border-input bg-transparent px-2 text-xs"
          />
          <Button type="submit" size="sm" disabled={busy !== null}>Set</Button>
        </form>
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
