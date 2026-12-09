import Link from "next/link";
import { connectDB } from "@/lib/db";
import { TrendingTopicModel } from "@/models/TrendingTopic";
import { CategoryModel } from "@/models/Category";
import { GenerationLogModel } from "@/models/GenerationLog";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TopicActions } from "../_components/topic-actions";
import { TopicForm } from "../_components/topic-form";
import { Types } from "mongoose";

export const dynamic = "force-dynamic";

const STATUS_VARIANT: Record<string, "default" | "secondary" | "success" | "warning" | "destructive" | "muted"> = {
  discovered: "secondary",
  approved: "success",
  rejected: "destructive",
  used: "muted",
  expired: "warning",
};

export default async function TopicsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; category?: string; q?: string }>;
}) {
  await connectDB();
  const params = await searchParams;
  const filter: Record<string, unknown> = {};
  if (params.status) filter.status = params.status;
  if (params.category) filter.category = new Types.ObjectId(params.category);
  if (params.q) filter.title = { $regex: params.q, $options: "i" };
  const [topics, categories] = await Promise.all([
    TrendingTopicModel.find(filter).sort({ score: -1, discoveredAt: -1 }).limit(50).populate("category", "slug name").lean(),
    CategoryModel.find({ isActive: true }).sort({ order: 1 }).lean(),
  ]);
  // Latest generation run per topic (Phase 4), for the Generate button state.
  const latestLogs = await GenerationLogModel.find({
    topic: { $in: topics.map((t) => t._id) },
  })
    .sort({ createdAt: -1 })
    .lean();
  const genByTopic = new Map<string, { status: string; qualityScore: number | null; articleId: string | null; error: string | null }>();
  for (const log of latestLogs) {
    const key = String(log.topic);
    if (!genByTopic.has(key)) {
      genByTopic.set(key, {
        status: log.status,
        qualityScore: log.qualityScore ?? null,
        articleId: log.article ? String(log.article) : null,
        error: log.error,
      });
    }
  }
  const catOptions = categories.map((c) => ({ id: String(c._id), name: c.name }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Trending topics</h1>
          <p className="text-sm text-muted-foreground">
            Discovered stories, scored 0–100. Approve the ones worth writing; duplicates are blocked by dedupe key.
          </p>
        </div>
        <TopicForm categories={catOptions} />
      </div>

      <form method="get" className="flex flex-wrap gap-2">
        <select name="status" defaultValue={params.status ?? ""} className="h-9 rounded-md border border-input bg-transparent px-3 text-sm">
          <option value="">All statuses</option>
          {["discovered", "approved", "rejected", "used", "expired"].map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <select name="category" defaultValue={params.category ?? ""} className="h-9 rounded-md border border-input bg-transparent px-3 text-sm">
          <option value="">All categories</option>
          {catOptions.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <input
          name="q"
          defaultValue={params.q ?? ""}
          placeholder="Search titles…"
          className="h-9 rounded-md border border-input bg-transparent px-3 text-sm"
        />
        <Button type="submit" variant="outline" size="sm">Filter</Button>
        {(params.status || params.category || params.q) && (
          <Button asChild variant="ghost" size="sm"><Link href="/admin/topics">Clear</Link></Button>
        )}
      </form>

      {topics.length === 0 ? (
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">
              No topics found. The research pipeline (Phase 3) will discover topics automatically — or add one manually above.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {topics.map((t) => (
            <Card key={String(t._id)}>
              <CardContent className="flex flex-wrap items-start justify-between gap-4 pt-6">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-semibold">{t.title}</h2>
                    <Badge variant={STATUS_VARIANT[t.status] ?? "secondary"}>{t.status}</Badge>
                    <Badge variant="outline">Score {t.score}</Badge>
                    {t.category && (
                      <Badge variant="outline">{(t.category as { name?: string }).name}</Badge>
                    )}
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Source: <a className="underline" href={t.sourceUrl} target="_blank" rel="noreferrer">{t.source}</a>
                    {" · "}Discovered {new Date(t.discoveredAt).toLocaleString()}
                  </p>
                  {t.keywords.length > 0 && (
                    <p className="mt-1 text-xs text-muted-foreground">Keywords: {t.keywords.join(", ")}</p>
                  )}
                  {t.notes && <p className="mt-1 text-xs text-muted-foreground">Note: {t.notes}</p>}
                </div>
                <TopicActions id={String(t._id)} status={t.status} gen={genByTopic.get(String(t._id)) ?? null} />
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
