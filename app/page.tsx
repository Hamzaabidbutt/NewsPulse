import Link from "next/link";
import { TrendingUp, Flame, Clock, Newspaper } from "lucide-react";
import { SiteHeader, BreakingTicker } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { ArticleCard, ArticleListRow } from "@/components/article-card";
import { NewsletterForm } from "@/components/newsletter-form";
import {
  getActiveCategories,
  getBreakingArticles,
  getFeaturedArticle,
  getLatestArticles,
  getLatestByCategory,
  getMostReadArticles,
  getTrendingArticles,
} from "@/lib/articles";

/** Homepage reads the DB at request time — never prerendered with stale data. */
export const dynamic = "force-dynamic";

function SectionHeading({ title, href }: { title: string; href?: string }) {
  return (
    <div className="mb-6 flex items-end justify-between border-b-2 border-primary pb-2">
      <h2 className="font-serif text-2xl font-black tracking-tight sm:text-3xl">{title}</h2>
      {href && (
        <Link href={href} className="text-sm font-medium text-primary hover:underline">
          View all →
        </Link>
      )}
    </div>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed bg-muted/40 px-6 py-12 text-center">
      <Newspaper className="mb-3 h-8 w-8 text-muted-foreground" />
      <p className="text-sm text-muted-foreground">{message}</p>
    </div>
  );
}

export default async function HomePage() {
  const [featured, breaking, latest, trending, mostRead, categories] = await Promise.all([
    getFeaturedArticle(),
    getBreakingArticles(5),
    getLatestArticles(12),
    getTrendingArticles(5),
    getMostReadArticles(5),
    getActiveCategories(),
  ]);

  // Category sections: latest 3 stories for the first 4 active categories.
  const categorySections = await Promise.all(
    categories.slice(0, 4).map(async (c) => ({
      category: c,
      articles: await getLatestByCategory(String(c._id), 3),
    })),
  );

  const heroRest = latest.filter((a) => a.slug !== featured?.slug).slice(0, 3);

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <SiteHeader />
      <BreakingTicker articles={breaking} />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
        {/* Hero — featured article + secondary stories */}
        <section aria-label="Featured story" className="mb-12">
          {featured ? (
            <div className="grid gap-6 lg:grid-cols-3">
              <div className="lg:col-span-2">
                <ArticleCard article={featured} size="large" />
              </div>
              <div>
                <h2 className="mb-4 flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-muted-foreground">
                  <Clock className="h-4 w-4" /> More top stories
                </h2>
                {heroRest.length > 0 ? (
                  <ul>
                    {heroRest.map((a) => (
                      <ArticleListRow key={a.slug} article={a} />
                    ))}
                  </ul>
                ) : (
                  <EmptyState message="No more stories yet." />
                )}
              </div>
            </div>
          ) : (
            <EmptyState message="No articles published yet. Check back soon — the first stories are on their way." />
          )}
        </section>

        {/* Trending + Most read */}
        <section aria-label="Trending and most read" className="mb-12 grid gap-10 lg:grid-cols-2">
          <div>
            <SectionHeading title="Trending Now" />
            {trending.length > 0 ? (
              <ol>
                {trending.map((a, i) => (
                  <ArticleListRow key={a.slug} article={a} rank={i + 1} />
                ))}
              </ol>
            ) : (
              <EmptyState message="No trending stories yet." />
            )}
          </div>
          <div>
            <SectionHeading title="Most Read" />
            {mostRead.length > 0 ? (
              <ol>
                {mostRead.map((a, i) => (
                  <ArticleListRow key={a.slug} article={a} rank={i + 1} />
                ))}
              </ol>
            ) : (
              <EmptyState message="No articles have been read yet." />
            )}
          </div>
        </section>

        {/* Latest news grid */}
        <section aria-label="Latest news" className="mb-12">
          <SectionHeading title="Latest News" />
          {latest.length > 0 ? (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {latest.map((a) => (
                <ArticleCard key={a.slug} article={a} />
              ))}
            </div>
          ) : (
            <EmptyState message="No articles published yet." />
          )}
        </section>

        {/* Category sections */}
        {categorySections.map(({ category, articles }) => (
          <section key={category.slug} aria-label={category.name} className="mb-12">
            <SectionHeading title={category.name} href={`/category/${category.slug}`} />
            {articles.length > 0 ? (
              <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {articles.map((a) => (
                  <ArticleCard key={a.slug} article={a} size="small" />
                ))}
              </div>
            ) : (
              <EmptyState message={`No ${category.name} stories published yet.`} />
            )}
          </section>
        ))}

        {/* Popular stories banner */}
        <section aria-label="Popular stories" className="mb-12">
          <div className="rounded-lg border bg-primary/5 p-6">
            <h2 className="flex items-center gap-2 font-serif text-2xl font-black tracking-tight">
              <Flame className="h-6 w-6 text-primary" /> Popular Stories
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              The stories readers are spending the most time with right now.
            </p>
            {trending.length > 0 ? (
              <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {trending.slice(0, 3).map((a) => (
                  <ArticleCard key={a.slug} article={a} size="small" />
                ))}
              </div>
            ) : (
              <div className="mt-6">
                <EmptyState message="No popular stories yet." />
              </div>
            )}
          </div>
        </section>

        {/* Newsletter */}
        <section aria-label="Newsletter" className="mb-4">
          <div className="rounded-lg border bg-muted/40 p-8 text-center">
            <h2 className="flex items-center justify-center gap-2 font-serif text-2xl font-black tracking-tight sm:text-3xl">
              <TrendingUp className="h-6 w-6 text-primary" /> The NewsPulse Daily
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">
              The day&apos;s most important stories, delivered to your inbox every
              morning. Free, no spam.
            </p>
            <div className="mx-auto mt-6 max-w-md">
              <NewsletterForm />
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
