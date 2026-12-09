import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { Newspaper } from "lucide-react";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { ArticleCard } from "@/components/article-card";
import { getActiveCategories, getArticlesByCategory } from "@/lib/articles";
import { getCategoryBySlug } from "@/lib/categories";
import { siteUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 12;

type CategoryPageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ page?: string }>;
};

export async function generateMetadata({ params }: CategoryPageProps): Promise<Metadata> {
  const { slug } = await params;
  const def = getCategoryBySlug(slug);
  if (!def) return { title: "Category not found" };
  return {
    title: `${def.name} News — Latest ${def.name} Stories`,
    description: def.description,
    alternates: { canonical: `${siteUrl()}/category/${def.slug}` },
    openGraph: {
      title: `${def.name} News | NewsPulse`,
      description: def.description,
      url: `${siteUrl()}/category/${def.slug}`,
      type: "website",
    },
  };
}

export default async function CategoryPage({ params, searchParams }: CategoryPageProps) {
  const { slug } = await params;
  const { page: pageParam } = await searchParams;
  const def = getCategoryBySlug(slug);
  if (!def) notFound();

  const categories = await getActiveCategories();
  const categoryDoc = categories.find((c) => c.slug === slug);
  // Category exists in the constant list but not yet seeded in the DB:
  // show an honest empty state rather than a 404.
  if (!categoryDoc) {
    return (
      <div className="flex min-h-screen flex-col bg-background">
        <SiteHeader />
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-12 sm:px-6">
          <h1 className="font-serif text-3xl font-black tracking-tight sm:text-4xl">{def.name}</h1>
          <p className="mt-2 text-muted-foreground">{def.description}</p>
          <div className="mt-10 flex flex-col items-center rounded-lg border border-dashed bg-muted/40 px-6 py-12 text-center">
            <Newspaper className="mb-3 h-8 w-8 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              No {def.name} stories published yet.
            </p>
          </div>
        </main>
        <SiteFooter />
      </div>
    );
  }

  const page = Math.max(1, Number.parseInt(pageParam ?? "1", 10) || 1);
  const { articles, total, totalPages } = await getArticlesByCategory(
    String(categoryDoc._id),
    page,
    PAGE_SIZE,
  );

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <SiteHeader />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
        <nav aria-label="Breadcrumb" className="mb-4 text-sm text-muted-foreground">
          <Link href="/" className="hover:text-primary">
            Home
          </Link>
          <span aria-hidden> / </span>
          <span className="text-foreground">{def.name}</span>
        </nav>
        <h1 className="font-serif text-3xl font-black tracking-tight sm:text-4xl">{def.name}</h1>
        <p className="mt-2 max-w-2xl text-muted-foreground">{def.description}</p>
        <p className="mt-2 text-sm text-muted-foreground">
          {total === 0
            ? "No stories published yet."
            : `${total} ${total === 1 ? "story" : "stories"}`}
        </p>

        {articles.length > 0 ? (
          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {articles.map((a) => (
              <ArticleCard key={a.slug} article={a} />
            ))}
          </div>
        ) : (
          <div className="mt-10 flex flex-col items-center rounded-lg border border-dashed bg-muted/40 px-6 py-12 text-center">
            <Newspaper className="mb-3 h-8 w-8 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              No {def.name} stories published yet.
            </p>
          </div>
        )}

        {totalPages > 1 && (
          <nav aria-label="Pagination" className="mt-10 flex items-center justify-center gap-2">
            {page > 1 && (
              <Link
                href={`/category/${slug}?page=${page - 1}`}
                className="rounded-md border px-4 py-2 text-sm font-medium hover:bg-accent"
              >
                ← Previous
              </Link>
            )}
            <span className="text-sm text-muted-foreground">
              Page {page} of {totalPages}
            </span>
            {page < totalPages && (
              <Link
                href={`/category/${slug}?page=${page + 1}`}
                className="rounded-md border px-4 py-2 text-sm font-medium hover:bg-accent"
              >
                Next →
              </Link>
            )}
          </nav>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
