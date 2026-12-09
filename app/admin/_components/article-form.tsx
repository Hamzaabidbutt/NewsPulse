"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export interface ArticleFormData {
  id?: string;
  title: string;
  excerpt: string;
  content: string;
  categoryId: string;
  authorName: string;
  authorBio: string;
  seoTitle: string;
  seoDescription: string;
  seoKeywords: string;
  featuredImageUrl: string;
  featuredImageAlt: string;
  featuredImageCredit: string;
  tags: string;
  sources: string;
  references: string;
  isFeatured: boolean;
  isBreaking: boolean;
  status?: string;
}

export const EMPTY_ARTICLE: ArticleFormData = {
  title: "",
  excerpt: "",
  content: "",
  categoryId: "",
  authorName: "NewsPulse AI Desk",
  authorBio:
    "NewsPulse AI Desk — articles are drafted with AI assistance and reviewed by a human editor before publishing.",
  seoTitle: "",
  seoDescription: "",
  seoKeywords: "",
  featuredImageUrl: "",
  featuredImageAlt: "",
  featuredImageCredit: "",
  tags: "",
  sources: "",
  references: "",
  isFeatured: false,
  isBreaking: false,
};

function splitLines(v: string): string[] {
  return v.split("\n").map((s) => s.trim()).filter(Boolean);
}

/**
 * Shared create/edit form. References are entered one per line as
 * `title | publisher | url`; sources as `title | url`.
 */
export function ArticleForm({
  initial,
  categories,
  mode,
}: {
  initial: ArticleFormData;
  categories: { id: string; name: string }[];
  mode: "create" | "edit";
}) {
  const router = useRouter();
  const [form, setForm] = useState<ArticleFormData>(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function set<K extends keyof ArticleFormData>(key: K, value: ArticleFormData[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const refs = splitLines(form.references).map((line) => {
      const [title = "", publisher = "", url = ""] = line.split("|").map((s) => s.trim());
      return { title, publisher, url };
    });
    const sources = splitLines(form.sources).map((line) => {
      const [title = "", url = ""] = line.split("|").map((s) => s.trim());
      return { title, url };
    });
    const payload = {
      title: form.title,
      excerpt: form.excerpt,
      content: form.content,
      categoryId: form.categoryId,
      authorName: form.authorName,
      authorBio: form.authorBio,
      seoTitle: form.seoTitle || form.title.slice(0, 70),
      seoDescription: form.seoDescription || form.excerpt.slice(0, 170),
      seoKeywords: form.seoKeywords.split(",").map((s) => s.trim()).filter(Boolean),
      featuredImageUrl: form.featuredImageUrl || null,
      featuredImageAlt: form.featuredImageAlt,
      featuredImageCredit: form.featuredImageCredit,
      tags: form.tags.split(",").map((s) => s.trim()).filter(Boolean),
      sources,
      references: refs,
      isFeatured: form.isFeatured,
      isBreaking: form.isBreaking,
    };
    const url = mode === "create" ? "/api/admin/articles" : `/api/admin/articles/${form.id}`;
    const res = await fetch(url, {
      method: mode === "create" ? "POST" : "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data: { ok?: boolean; error?: { message?: string }; article?: { id?: string } } =
      await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok || !data.ok) {
      setError(data.error?.message ?? "Could not save the article.");
      return;
    }
    router.push(data.article?.id ? `/admin/articles/${data.article.id}` : "/admin/articles");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <Card>
        <CardHeader><CardTitle>Content</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="title">Title</Label>
            <Input id="title" required value={form.title} onChange={(e) => set("title", e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="excerpt">Excerpt (max 400 chars)</Label>
            <Textarea id="excerpt" required value={form.excerpt} onChange={(e) => set("excerpt", e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="content">Content (Markdown)</Label>
            <Textarea id="content" required rows={16} className="font-mono text-sm" value={form.content} onChange={(e) => set("content", e.target.value)} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="category">Category</Label>
              <select id="category" required className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm" value={form.categoryId} onChange={(e) => set("categoryId", e.target.value)}>
                <option value="">Select a category</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="tags">Tags (comma-separated)</Label>
              <Input id="tags" value={form.tags} onChange={(e) => set("tags", e.target.value)} placeholder="ai, openai" />
            </div>
          </div>
          <div className="flex gap-6">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.isFeatured} onChange={(e) => set("isFeatured", e.target.checked)} /> Featured
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.isBreaking} onChange={(e) => set("isBreaking", e.target.checked)} /> Breaking
            </label>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Author (transparent — AI-assisted)</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="authorName">Author name</Label>
            <Input id="authorName" required value={form.authorName} onChange={(e) => set("authorName", e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="authorBio">Author bio (must state AI assistance)</Label>
            <Textarea id="authorBio" required value={form.authorBio} onChange={(e) => set("authorBio", e.target.value)} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>SEO</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="seoTitle">SEO title (≤ 70 chars)</Label>
            <Input id="seoTitle" value={form.seoTitle} onChange={(e) => set("seoTitle", e.target.value)} placeholder="Defaults to the article title" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="seoDescription">Meta description (≤ 170 chars)</Label>
            <Textarea id="seoDescription" value={form.seoDescription} onChange={(e) => set("seoDescription", e.target.value)} placeholder="Defaults to the excerpt" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="seoKeywords">SEO keywords (comma-separated)</Label>
            <Input id="seoKeywords" value={form.seoKeywords} onChange={(e) => set("seoKeywords", e.target.value)} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Featured image &amp; references</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="featuredImageUrl">Featured image URL</Label>
            <Input id="featuredImageUrl" type="url" value={form.featuredImageUrl} onChange={(e) => set("featuredImageUrl", e.target.value)} placeholder="https://…" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="featuredImageAlt">Image alt text</Label>
              <Input id="featuredImageAlt" value={form.featuredImageAlt} onChange={(e) => set("featuredImageAlt", e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="featuredImageCredit">Image credit</Label>
              <Input id="featuredImageCredit" value={form.featuredImageCredit} onChange={(e) => set("featuredImageCredit", e.target.value)} placeholder="Photo: Openverse / CC BY" />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="references">References — one per line: title | publisher | url</Label>
            <Textarea id="references" rows={3} value={form.references} onChange={(e) => set("references", e.target.value)} placeholder="OpenAI announces GPT-5 | TechCrunch | https://…" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="sources">Inline sources — one per line: title | url</Label>
            <Textarea id="sources" rows={3} value={form.sources} onChange={(e) => set("sources", e.target.value)} />
          </div>
        </CardContent>
      </Card>

      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>{busy ? "Saving…" : mode === "create" ? "Save draft" : "Save changes"}</Button>
        {mode === "edit" && (
          <Button type="button" variant="outline" onClick={() => router.push(`/admin/articles/${form.id}/preview`)}>
            Preview
          </Button>
        )}
      </div>
    </form>
  );
}
