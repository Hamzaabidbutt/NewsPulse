import Link from "next/link";
import Image from "next/image";
import { Clock, Eye } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { readingTimeMinutes } from "@/lib/seo";
import type { ArticleListItem } from "@/lib/articles";

function formatDate(date: Date | string | null): string {
  if (!date) return "";
  return new Date(date).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function ArticleCard({
  article,
  size = "medium",
}: {
  article: ArticleListItem;
  size?: "large" | "medium" | "small";
}) {
  const minutes = readingTimeMinutes(article.excerpt);
  return (
    <article className="group flex flex-col overflow-hidden rounded-lg border bg-card shadow-sm transition-shadow hover:shadow-md">
      {article.featuredImageUrl ? (
        <Link href={`/news/${article.slug}`} className="relative block aspect-video w-full overflow-hidden bg-muted">
          <Image
            src={article.featuredImageUrl}
            alt={article.featuredImageAlt || article.title}
            fill
            // External CC photo from an arbitrary Openverse host — the
            // image optimizer has no allowlist for these (it 400s), so
            // serve the verified URL directly instead.
            unoptimized
            className="object-cover transition-transform duration-300 group-hover:scale-105"
            sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
          />
        </Link>
      ) : (
        <Link
          href={`/news/${article.slug}`}
          className="flex aspect-video w-full items-center justify-center bg-muted/60 px-6 text-center text-sm text-muted-foreground"
        >
          No image available for this story
        </Link>
      )}
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-center gap-2">
          {article.category && (
            <Link href={`/category/${article.category.slug}`}>
              <Badge variant="default">{article.category.name}</Badge>
            </Link>
          )}
          {article.isBreaking && <Badge variant="destructive">Breaking</Badge>}
        </div>
        <h3
          className={
            size === "large"
              ? "mt-3 font-serif text-2xl font-bold leading-snug tracking-tight"
              : size === "small"
                ? "mt-3 font-serif text-lg font-bold leading-snug tracking-tight"
                : "mt-3 font-serif text-xl font-bold leading-snug tracking-tight"
          }
        >
          <Link href={`/news/${article.slug}`} className="hover:text-primary">
            {article.title}
          </Link>
        </h3>
        <p className="mt-2 line-clamp-3 flex-1 text-sm leading-6 text-muted-foreground">
          {article.excerpt}
        </p>
        <div className="mt-4 flex items-center gap-3 text-xs text-muted-foreground">
          <span>{article.authorName}</span>
          <span aria-hidden>·</span>
          <span>{formatDate(article.publishedAt)}</span>
          <span aria-hidden>·</span>
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3 w-3" /> {minutes} min read
          </span>
          <span className="ml-auto inline-flex items-center gap-1">
            <Eye className="h-3 w-3" /> {article.viewCount}
          </span>
        </div>
      </div>
    </article>
  );
}

export function ArticleListRow({ article, rank }: { article: ArticleListItem; rank?: number }) {
  return (
    <li className="flex gap-4 border-b py-4 last:border-0">
      {typeof rank === "number" && (
        <span className="font-serif text-3xl font-black leading-none text-primary/30">
          {String(rank).padStart(2, "0")}
        </span>
      )}
      <div className="min-w-0">
        <h3 className="font-serif text-base font-bold leading-snug">
          <Link href={`/news/${article.slug}`} className="hover:text-primary">
            {article.title}
          </Link>
        </h3>
        <p className="mt-1 text-xs text-muted-foreground">
          {article.category?.name ?? "News"} · {formatDate(article.publishedAt)} ·{" "}
          {article.viewCount} views
        </p>
      </div>
    </li>
  );
}
