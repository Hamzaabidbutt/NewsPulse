import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Clock, Eye, CalendarDays, Share2, Link2, User } from "lucide-react";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { ArticleCard } from "@/components/article-card";
import { Badge } from "@/components/ui/badge";
import {
  getArticleBySlug,
  getRelatedArticles,
  incrementViewCount,
} from "@/lib/articles";
import {
  buildArticleJsonLd,
  buildBreadcrumbJsonLd,
  extractToc,
  readingTimeMinutes,
  siteUrl,
} from "@/lib/seo";
import { markdownToHtml } from "@/lib/markdown";

export const dynamic = "force-dynamic";

type ArticlePageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({ params }: ArticlePageProps): Promise<Metadata> {
  const { slug } = await params;
  const article = await getArticleBySlug(slug);
  if (!article) return { title: "Article not found" };
  const url = `${siteUrl()}/news/${article.slug}`;
  const category = article.category as { slug?: string; name?: string } | null;
  return {
    title: article.seoTitle,
    description: article.seoDescription,
    alternates: { canonical: url },
    openGraph: {
      type: "article",
      title: article.seoTitle,
      description: article.seoDescription,
      url,
      siteName: "NewsPulse",
      publishedTime: article.publishedAt?.toISOString(),
      modifiedTime: article.updatedAt.toISOString(),
      authors: [article.authorName],
      section: category?.name,
      images: article.featuredImageUrl
        ? [{ url: article.featuredImageUrl, alt: article.featuredImageAlt || article.title }]
        : undefined,
    },
    twitter: {
      card: article.featuredImageUrl ? "summary_large_image" : "summary",
      title: article.seoTitle,
      description: article.seoDescription,
      images: article.featuredImageUrl ? [article.featuredImageUrl] : undefined,
    },
  };
}

function formatDate(date: Date | string | null | undefined): string {
  if (!date) return "Not yet published";
  return new Date(date).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export default async function ArticlePage({ params }: ArticlePageProps) {
  const { slug } = await params;
  const article = await getArticleBySlug(slug);
  if (!article) notFound();

  const category = article.category as { slug?: string; name?: string; description?: string } | null;
  const toc = extractToc(article.content);
  const minutes = readingTimeMinutes(article.content);
  const html = markdownToHtml(article.content);
  const url = `${siteUrl()}/news/${article.slug}`;
  const shareText = encodeURIComponent(article.title);
  const shareUrl = encodeURIComponent(url);

  const relatedCategoryId = (article.category as unknown as { _id?: unknown } | null)?._id;
  const related =
    category?.slug && relatedCategoryId
      ? await getRelatedArticles(String(article._id), String(relatedCategoryId), 3)
      : [];

  // Record the read (real view count; never faked). Failures must not break the page.
  incrementViewCount(String(article._id)).catch(() => undefined);

  const articleJsonLd = buildArticleJsonLd({
    title: article.title,
    description: article.seoDescription,
    url,
    slug: article.slug,
    datePublished: (article.publishedAt ?? article.createdAt).toISOString(),
    dateModified: article.updatedAt.toISOString(),
    authorName: article.authorName,
    imageUrl: article.featuredImageUrl,
    categoryName: category?.name,
  });
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: "Home", path: "/" },
    ...(category ? [{ name: category.name ?? "Category", path: `/category/${category.slug}` }] : []),
    { name: article.title, path: `/news/${article.slug}` },
  ]);

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <SiteHeader />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(articleJsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
        {/* Breadcrumbs */}
        <nav aria-label="Breadcrumb" className="mb-6 text-sm text-muted-foreground">
          <Link href="/" className="hover:text-primary">
            Home
          </Link>
          {category && (
            <>
              <span aria-hidden> / </span>
              <Link href={`/category/${category.slug}`} className="hover:text-primary">
                {category.name}
              </Link>
            </>
          )}
          <span aria-hidden> / </span>
          <span className="text-foreground">{article.title}</span>
        </nav>

        <div className="grid gap-10 lg:grid-cols-[1fr_280px]">
          <article>
            <header>
              <div className="flex flex-wrap items-center gap-2">
                {category && (
                  <Link href={`/category/${category.slug}`}>
                    <Badge variant="default">{category.name}</Badge>
                  </Link>
                )}
                {article.isBreaking && <Badge variant="destructive">Breaking</Badge>}
              </div>
              <h1 className="mt-4 font-serif text-3xl font-black leading-tight tracking-tight sm:text-4xl lg:text-5xl">
                {article.title}
              </h1>
              <p className="mt-4 text-lg leading-8 text-muted-foreground">{article.excerpt}</p>
              <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 border-y py-4 text-sm text-muted-foreground">
                <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                  <User className="h-4 w-4" /> {article.authorName}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays className="h-4 w-4" /> Published {formatDate(article.publishedAt)}
                </span>
                {article.updatedAt.getTime() !== article.publishedAt?.getTime() && (
                  <span className="inline-flex items-center gap-1.5">
                    Updated {formatDate(article.updatedAt)}
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-4 w-4" /> {minutes} min read
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Eye className="h-4 w-4" /> {article.viewCount} views
                </span>
              </div>
            </header>

            {/* Featured image — graceful when absent (Openverse images land in Phase 2+). */}
            {article.featuredImageUrl ? (
              <figure className="mt-8">
                <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-muted">
                  <Image
                    src={article.featuredImageUrl}
                    alt={article.featuredImageAlt || article.title}
                    fill
                    priority
                    // Featured images are external CC photos from arbitrary
                    // Openverse hosts (Flickr, Wikimedia, ...). The image
                    // optimizer has no allowlist for them (it 400s), so
                    // serve the verified URL directly instead.
                    unoptimized
                    className="object-cover"
                    sizes="(max-width: 1024px) 100vw, 70vw"
                  />
                </div>
                {(article.featuredImageAlt || article.featuredImageCredit) && (
                  <figcaption className="mt-2 text-xs text-muted-foreground">
                    {article.featuredImageAlt}
                    {article.featuredImageCredit ? ` — ${article.featuredImageCredit}` : ""}
                  </figcaption>
                )}
              </figure>
            ) : (
              <p className="mt-8 rounded-lg border border-dashed bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
                No featured image available for this story yet.
              </p>
            )}

            {/* Table of contents */}
            {toc.length > 0 && (
              <nav aria-label="Table of contents" className="mt-8 rounded-lg border bg-muted/40 p-5">
                <h2 className="text-sm font-bold uppercase tracking-wider">In this article</h2>
                <ul className="mt-3 space-y-2 text-sm">
                  {toc.map((entry) => (
                    <li key={entry.id} className={entry.level === 3 ? "pl-4" : ""}>
                      <a href={`#${entry.id}`} className="text-primary hover:underline">
                        {entry.text}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            )}

            <div className="article-body mt-8" dangerouslySetInnerHTML={{ __html: html }} />

            {/* Share */}
            <div className="mt-10 flex flex-wrap items-center gap-2 border-t pt-6">
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
                <Share2 className="h-4 w-4" /> Share this story
              </span>
              <a
                href={`https://twitter.com/intent/tweet?text=${shareText}&url=${shareUrl}`}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-md border px-3 py-1.5 text-sm font-medium hover:bg-accent"
              >
                X (Twitter)
              </a>
              <a
                href={`https://www.facebook.com/sharer/sharer.php?u=${shareUrl}`}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-md border px-3 py-1.5 text-sm font-medium hover:bg-accent"
              >
                Facebook
              </a>
              <a
                href={`https://www.linkedin.com/sharing/share-offsite/?url=${shareUrl}`}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-md border px-3 py-1.5 text-sm font-medium hover:bg-accent"
              >
                LinkedIn
              </a>
              <a
                href={`https://wa.me/?text=${shareText}%20${shareUrl}`}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-md border px-3 py-1.5 text-sm font-medium hover:bg-accent"
              >
                WhatsApp
              </a>
              <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                <Link2 className="h-3 w-3" /> {url}
              </span>
            </div>

            {/* Author bio */}
            <section aria-label="About the author" className="mt-10 rounded-lg border bg-muted/40 p-6">
              <h2 className="text-sm font-bold uppercase tracking-wider">About the author</h2>
              <p className="mt-2 font-serif text-lg font-bold">{article.authorName}</p>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">{article.authorBio}</p>
            </section>

            {/* Sources / references */}
            {article.sources.length > 0 && (
              <section aria-label="Sources" className="mt-10">
                <h2 className="text-sm font-bold uppercase tracking-wider">Sources &amp; references</h2>
                <ul className="mt-3 space-y-2 text-sm">
                  {article.sources.map((s) => (
                    <li key={s.url}>
                      <a
                        href={s.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary hover:underline"
                      >
                        {s.title}
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </article>

          {/* Sidebar: related articles */}
          <aside className="lg:sticky lg:top-32 lg:self-start">
            <h2 className="border-b-2 border-primary pb-2 font-serif text-xl font-black tracking-tight">
              Related Stories
            </h2>
            {related.length > 0 ? (
              <div className="mt-6 space-y-6">
                {related.map((a) => (
                  <ArticleCard key={a.slug} article={a} size="small" />
                ))}
              </div>
            ) : (
              <p className="mt-6 text-sm text-muted-foreground">
                No related stories published yet.
              </p>
            )}
          </aside>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
