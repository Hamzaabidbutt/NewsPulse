"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export interface SettingsFormValues {
  dailyTarget: number;
  researchCron: string;
  publishCron: string;
  preferredCategories: string[];
  geography: string;
  language: string;
  aiModel: string;
  minQualityScore: number;
  autoPublish: boolean;
  manualApproval: boolean;
  isPaused: boolean;
}

export function SettingsForm({
  initial,
  categories,
}: {
  initial: SettingsFormValues;
  categories: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [form, setForm] = useState<SettingsFormValues>(initial);
  const [error, setError] = useState<string | null>(null);
  const [details, setDetails] = useState<Record<string, string[]> | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  function set<K extends keyof SettingsFormValues>(key: K, value: SettingsFormValues[K]) {
    setForm((f) => ({ ...f, [key]: value }));
    setSaved(false);
  }

  function toggleCategory(id: string) {
    set(
      "preferredCategories",
      form.preferredCategories.includes(id)
        ? form.preferredCategories.filter((c) => c !== id)
        : [...form.preferredCategories, id],
    );
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setDetails(null);
    setSaved(false);
    setBusy(true);
    const res = await fetch("/api/admin/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const data: { ok?: boolean; error?: { message?: string; details?: Record<string, string[]> } } =
      await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok || !data.ok) {
      setError(data.error?.message ?? "Could not save settings.");
      if (data.error?.details) setDetails(data.error.details);
      return;
    }
    setSaved(true);
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      {/* Pause switch — prominent, first. */}
      <Card className={form.isPaused ? "border-amber-500" : ""}>
        <CardHeader>
          <CardTitle>Automation</CardTitle>
          <CardDescription>
            Pausing stops all automated research and publishing. Manual article management keeps working.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <label className="flex items-center gap-3 text-sm font-medium">
            <input
              type="checkbox"
              className="h-5 w-5 accent-amber-500"
              checked={form.isPaused}
              onChange={(e) => set("isPaused", e.target.checked)}
            />
            {form.isPaused ? "Automation is PAUSED" : "Pause automation"}
          </label>
          <label className="flex items-center gap-3 text-sm">
            <input
              type="checkbox"
              className="h-5 w-5"
              checked={form.autoPublish}
              onChange={(e) => set("autoPublish", e.target.checked)}
            />
            Auto-publish generated articles (off by default — manual approval until Adam enables it)
          </label>
          <label className="flex items-center gap-3 text-sm">
            <input
              type="checkbox"
              className="h-5 w-5"
              checked={form.manualApproval}
              onChange={(e) => set("manualApproval", e.target.checked)}
            />
            Require manual approval before publishing
          </label>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Publishing targets</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="dailyTarget">Daily target (articles/day, 1–50)</Label>
              <Input id="dailyTarget" type="number" min={1} max={50} value={form.dailyTarget} onChange={(e) => set("dailyTarget", Number(e.target.value))} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="minQualityScore">Minimum quality score (0–100)</Label>
              <Input id="minQualityScore" type="number" min={0} max={100} value={form.minQualityScore} onChange={(e) => set("minQualityScore", Number(e.target.value))} />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="researchCron">Research schedule (cron, 5 fields)</Label>
              <Input id="researchCron" value={form.researchCron} onChange={(e) => set("researchCron", e.target.value)} placeholder="0 6 * * *" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="publishCron">Publish schedule (cron, 5 fields)</Label>
              <Input id="publishCron" value={form.publishCron} onChange={(e) => set("publishCron", e.target.value)} placeholder="0 8,12,16 * * *" />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="geography">Geography</Label>
              <Input id="geography" value={form.geography} onChange={(e) => set("geography", e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="language">Language</Label>
              <Input id="language" value={form.language} onChange={(e) => set("language", e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="aiModel">AI model</Label>
              <Input id="aiModel" value={form.aiModel} onChange={(e) => set("aiModel", e.target.value)} />
              <p className="text-xs text-muted-foreground">
                Default is Google Gemini&apos;s free tier (gemini-3-flash-preview). On the free tier, Google may use
                submitted content to improve its products, and quotas are per model (requests/minute and
                requests/day) — a 429 is retried with backoff and logged as rate_limited, and the topic stays queued.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Preferred categories</CardTitle>
          <CardDescription>The pipeline prioritises these categories when choosing topics.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-4">
            {categories.map((c) => (
              <label key={c.id} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={form.preferredCategories.includes(c.id)} onChange={() => toggleCategory(c.id)} />
                {c.name}
              </label>
            ))}
          </div>
        </CardContent>
      </Card>

      {error && (
        <div>
          <p className="text-sm text-destructive">{error}</p>
          {details && (
            <ul className="mt-1 text-xs text-destructive">
              {Object.entries(details).map(([field, msgs]) => (
                <li key={field}>{field}: {msgs.join(", ")}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      {saved && <p className="text-sm text-emerald-600">Settings saved.</p>}
      <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save settings"}</Button>
    </form>
  );
}
