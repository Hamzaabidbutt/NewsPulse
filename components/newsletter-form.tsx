"use client";

import { useState } from "react";
import { Mail, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/**
 * Newsletter signup. Posts to /api/newsletter; shows the server's honest
 * answer — no fake subscriber counts, no invented success.
 */
export function NewsletterForm() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "busy" | "done" | "error">("idle");
  const [message, setMessage] = useState<string>("");

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setStatus("busy");
    setMessage("");
    try {
      const res = await fetch("/api/newsletter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = (await res.json()) as { ok?: boolean; message?: string; error?: { message?: string } };
      if (res.ok && data.ok) {
        setStatus("done");
        setMessage(data.message ?? "Subscribed.");
      } else {
        setStatus("error");
        setMessage(data.error?.message ?? data.message ?? "Something went wrong. Please try again.");
      }
    } catch {
      setStatus("error");
      setMessage("Could not reach the server. Please try again.");
    }
  }

  if (status === "done") {
    return (
      <p className="flex items-center gap-2 text-sm font-medium text-emerald-600">
        <CheckCircle2 className="h-4 w-4" /> {message}
      </p>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Your email address"
            aria-label="Email address"
            className="pl-9"
            disabled={status === "busy"}
          />
        </div>
        <Button type="submit" disabled={status === "busy"}>
          {status === "busy" ? "Subscribing…" : "Subscribe"}
        </Button>
      </div>
      {status === "error" && <p className="text-sm text-destructive">{message}</p>}
      <p className="text-xs text-muted-foreground">
        One daily digest. No spam — unsubscribe anytime.
      </p>
    </form>
  );
}
