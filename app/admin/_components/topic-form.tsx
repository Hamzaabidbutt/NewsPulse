"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function TopicForm({ categories }: { categories: { id: string; name: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [source, setSource] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [score, setScore] = useState(50);
  const [keywords, setKeywords] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setWarning(null);
    setBusy(true);
    const res = await fetch("/api/admin/topics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title,
        source,
        sourceUrl,
        score,
        keywords: keywords.split(",").map((k) => k.trim()).filter(Boolean),
        categoryId: categoryId || null,
      }),
    });
    const data: {
      ok?: boolean;
      error?: { message?: string; dedupeWarning?: { title?: string; status?: string } };
      dedupeWarning?: { title?: string; status?: string };
    } = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok || !data.ok) {
      const w = data.error?.dedupeWarning;
      setError(data.error?.message ?? "Could not add the topic.");
      if (w) setWarning(`Similar topic already exists: "${w.title}" (${w.status}).`);
      return;
    }
    if (data.dedupeWarning) {
      setWarning(`Note: a similar topic already exists: "${data.dedupeWarning.title}" (${data.dedupeWarning.status}).`);
    }
    setTitle("");
    setSource("");
    setSourceUrl("");
    setKeywords("");
    setCategoryId("");
    setScore(50);
    router.refresh();
  }

  if (!open) {
    return (
      <Button onClick={() => setOpen(true)}>Add topic manually</Button>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Add a topic manually</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="topic-title">Title</Label>
            <Input id="topic-title" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. OpenAI announces GPT-5" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="topic-source">Source</Label>
              <Input id="topic-source" required value={source} onChange={(e) => setSource(e.target.value)} placeholder="e.g. TechCrunch" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="topic-url">Source URL</Label>
              <Input id="topic-url" required type="url" value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder="https://…" />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="topic-score">Score (0–100)</Label>
              <Input id="topic-score" type="number" min={0} max={100} value={score} onChange={(e) => setScore(Number(e.target.value))} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="topic-category">Category</Label>
              <select
                id="topic-category"
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
              >
                <option value="">None</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="topic-keywords">Keywords (comma-separated)</Label>
            <Input id="topic-keywords" value={keywords} onChange={(e) => setKeywords(e.target.value)} placeholder="openai, gpt-5, ai" />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          {warning && <p className="text-sm text-amber-600">{warning}</p>}
          <div className="flex gap-2">
            <Button type="submit" disabled={busy}>{busy ? "Adding…" : "Add topic"}</Button>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
