"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

/** Disconnect one Google account (POST /api/admin/google/[id]/disconnect). */
export function DisconnectGoogleButton({ accountId, email }: { accountId: string; email: string }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onDisconnect() {
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/admin/google/${accountId}/disconnect`, { method: "POST" });
    const data: { ok?: boolean; error?: { message?: string } } = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok || !data.ok) {
      setError(data.error?.message ?? "Could not disconnect the account.");
      return;
    }
    setDone(true);
  }

  if (done) return <p className="text-sm text-muted-foreground">{email} disconnected. Refresh the page to see the updated list.</p>;
  return (
    <div className="flex items-center gap-2">
      <Button variant="outline" size="sm" onClick={onDisconnect} disabled={busy}>
        {busy ? "Disconnecting…" : "Disconnect"}
      </Button>
      {error && <span className="text-sm text-destructive">{error}</span>}
    </div>
  );
}

/** Edit the Search Console property URL for one account (PUT /api/admin/google/[id]). */
export function PropertyUrlForm({ accountId, propertyUrl }: { accountId: string; propertyUrl: string | null }) {
  const [value, setValue] = useState(propertyUrl ?? "");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSave() {
    setBusy(true);
    setError(null);
    setSaved(false);
    const res = await fetch(`/api/admin/google/${accountId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ propertyUrl: value }),
    });
    const data: { ok?: boolean; error?: { message?: string } } = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok || !data.ok) {
      setError(data.error?.message ?? "Could not save the property URL.");
      return;
    }
    setSaved(true);
  }

  return (
    <div className="space-y-1">
      <label className="text-xs font-medium text-muted-foreground" htmlFor={`property-${accountId}`}>
        Search Console property URL
      </label>
      <div className="flex flex-wrap gap-2">
        <input
          id={`property-${accountId}`}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="https://automated-news-platform-two.vercel.app/"
          className="h-9 min-w-64 flex-1 rounded-md border border-input bg-transparent px-3 text-sm"
        />
        <Button variant="outline" size="sm" onClick={onSave} disabled={busy}>
          {busy ? "Saving…" : "Save property"}
        </Button>
      </div>
      {saved && <p className="text-xs text-emerald-600">Saved.</p>}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
