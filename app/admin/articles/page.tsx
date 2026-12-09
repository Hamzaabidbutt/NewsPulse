import Link from "next/link";
import { connectDB } from "@/lib/db";
import { ArticleModel } from "@/models/Article";
import { IndexingSubmissionModel } from "@/models/IndexingSubmission";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ArticleRowActions } from "../_components/article-row-actions";

export const dynamic = "force-dynamic";

const STATUS_VARIANT: Record<string, "default" | "secondary" | "success" | "warning" | "muted"> = {
  draft: "secondary",
  scheduled: "warning",
  published: "success",
};

const INDEXING_VARIANT: Record<string, "default" | "secondary" | "success" | "warning" | "destructive"> = {
  submitted: "default",
  indexed: "success",
  pending: "warning",
  failed: "destructive",
  skipped: "secondary",
};

export default async function ArticlesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string }>;
}) {
  await connectDB();
  const params = await searchParams;
  const filter: Record<string, unknown> = {};
  if (params.status) filter.status = params.status;
  if (params.q) {
    filter.$or = [
      { title: { $regex: params.q, $options: "i" } },
      { excerpt: { $regex: params.q, $options: "i" } },
    ];
  }
  const articles = await ArticleModel.find(filter)
    .sort({ updatedAt: -1 })
    .limit(50)
    .populate("category", "slug name")
    .populate("tags", "name slug")
    .lean();
  const indexingByArticle = new Map<string, string>();
  if (articles.length > 0) {
    const submissions = await IndexingSubmissionModel.find({
      article: { $in: articles.map((a) => a._id) },
    })
      .sort({ updatedAt: -1 })
      .select("article status")
      .lean();
    for (const s of submissions) {
      const key = String(s.article);
      if (!indexingByArticle.has(key)) indexingByArticle.set(key, s.status);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Articles</h1>
          <p className="text-sm text-muted-foreground">Create, edit, publish, schedule and delete articles.</p>
        </div>
        <Button asChild><Link href="/admin/articles/new">New article</Link></Button>
      </div>

      <form method="get" className="flex flex-wrap gap-2">
        <select name="status" defaultValue={params.status ?? ""} className="h-9 rounded-md border border-input bg-transparent px-3 text-sm">
          <option value="">All statuses</option>
          {["draft", "scheduled", "published"].map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <input
          name="q"
          defaultValue={params.q ?? ""}
          placeholder="Search title or excerpt…"
          className="h-9 rounded-md border border-input bg-transparent px-3 text-sm"
        />
        <Button type="submit" variant="outline" size="sm">Filter</Button>
        {(params.status || params.q) && (
          <Button asChild variant="ghost" size="sm"><Link href="/admin/articles">Clear</Link></Button>
        )}
      </form>

      {articles.length === 0 ? (
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">
              No articles yet. Create the first one — drafts are never shown on the public site.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {articles.map((a) => (
            <Card key={String(a._id)}>
              <CardContent className="flex flex-wrap items-start justify-between gap-4 pt-6">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/admin/articles/${String(a._id)}`} className="font-semibold hover:underline">
                      {a.title}
                    </Link>
                    <Badge variant={STATUS_VARIANT[a.status] ?? "secondary"}>{a.status}</Badge>
                    {a.isFeatured && <Badge variant="outline">Featured</Badge>}
                    {a.isBreaking && <Badge variant="destructive">Breaking</Badge>}
                    {a.category && <Badge variant="outline">{(a.category as { name?: string }).name}</Badge>}
                    {indexingByArticle.get(String(a._id)) && (
                      <Badge variant={INDEXING_VARIANT[indexingByArticle.get(String(a._id)) as string] ?? "secondary"}>
                        indexing: {indexingByArticle.get(String(a._id))}
                      </Badge>
                    )}
                  </div>
                  <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{a.excerpt}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    /news/{a.slug} · {a.viewCount} views
                    {a.publishedAt ? ` · Published ${new Date(a.publishedAt).toLocaleString()}` : ""}
                    {a.scheduledFor ? ` · Scheduled for ${new Date(a.scheduledFor).toLocaleString()}` : ""}
                    {a.qualityScore != null ? ` · Quality ${a.qualityScore}` : ""}
                  </p>
                </div>
                <ArticleRowActions id={String(a._id)} status={a.status} />
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
