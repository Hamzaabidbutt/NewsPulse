import Link from "next/link";
import { notFound } from "next/navigation";
import { connectDB } from "@/lib/db";
import { ArticleModel } from "@/models/Article";
import { markdownToHtml } from "@/lib/markdown";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Types } from "mongoose";

export const dynamic = "force-dynamic";

/**
 * Preview — renders the article with the public template's structure
 * (title, meta, body, sources) WITHOUT publishing it. Drafts never
 * appear on the public site; this page is admin-only.
 */
export default async function ArticlePreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!Types.ObjectId.isValid(id)) notFound();
  await connectDB();
  const article = await ArticleModel.findById(id)
    .populate("category", "slug name")
    .populate("references", "url title publisher")
    .lean();
  if (!article) notFound();
  const html = markdownToHtml(article.content);
  const refs = (article.references as { url?: string; title?: string; publisher?: string }[] | undefined) ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-500/50 bg-amber-500/10 px-4 py-3">
        <p className="text-sm">
          <span className="font-semibold">Preview</span> — this is how the article will look when published. It is{" "}
          <span className="font-semibold">not live</span> on the public site.
        </p>
        <div className="flex gap-2">
          <Button asChild size="sm" variant="outline"><Link href={`/admin/articles/${id}`}>Back to edit</Link></Button>
          {article.status === "published" && (
            <Button asChild size="sm" variant="outline"><Link href={`/news/${article.slug}`} target="_blank">View live ↗</Link></Button>
          )}
        </div>
      </div>

      <Card>
        <CardContent className="prose max-w-none pt-6">
          <div className="mb-4 flex flex-wrap gap-2">
            <Badge>{article.status}</Badge>
            {article.category && <Badge variant="outline">{(article.category as { name?: string }).name}</Badge>}
            {article.isBreaking && <Badge variant="destructive">Breaking</Badge>}
          </div>
          <h1 className="text-3xl font-bold">{article.title}</h1>
          <p className="text-lg text-muted-foreground">{article.excerpt}</p>
          <p className="text-sm text-muted-foreground">
            By {article.authorName} · {article.authorBio}
          </p>
          {article.featuredImageUrl && (
            <figure>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={article.featuredImageUrl} alt={article.featuredImageAlt || article.title} className="w-full rounded-lg" />
              {article.featuredImageCredit && <figcaption className="text-xs text-muted-foreground">{article.featuredImageCredit}</figcaption>}
            </figure>
          )}
          <div dangerouslySetInnerHTML={{ __html: html }} />
          {article.sources.length > 0 && (
            <section>
              <h2>Sources</h2>
              <ul>
                {article.sources.map((s, i) => (
                  <li key={i}><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a></li>
                ))}
              </ul>
            </section>
          )}
          {refs.length > 0 && (
            <section>
              <h2>References</h2>
              <ul>
                {refs.map((r, i) => (
                  <li key={i}><a href={r.url} target="_blank" rel="noreferrer">{r.title}</a> ({r.publisher})</li>
                ))}
              </ul>
            </section>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
