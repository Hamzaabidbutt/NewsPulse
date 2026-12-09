import Link from "next/link";
import { Newspaper, Menu } from "lucide-react";
import { CATEGORIES } from "@/lib/categories";
import type { ArticleListItem } from "@/lib/articles";

export function SiteHeader() {
  const today = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  return (
    <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        {/* Top bar */}
        <div className="flex items-center justify-between border-b py-2 text-xs text-muted-foreground">
          <span>{today}</span>
          <Link href="/login" className="font-medium text-foreground hover:text-primary">
            Sign in
          </Link>
        </div>
        {/* Masthead */}
        <div className="flex items-center justify-between py-4">
          <Link href="/" className="flex items-center gap-2">
            <span className="flex h-10 w-10 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <Newspaper className="h-5 w-5" />
            </span>
            <span className="font-serif text-3xl font-black tracking-tight sm:text-4xl">
              News<span className="text-primary">Pulse</span>
            </span>
          </Link>
          <span className="hidden items-center gap-2 text-sm text-muted-foreground md:flex">
            <Menu className="hidden h-4 w-4" />
            Latest news, verified stories
          </span>
        </div>
        {/* Category nav */}
        <nav aria-label="Categories" className="overflow-x-auto pb-3">
          <ul className="flex gap-1 whitespace-nowrap">
            {CATEGORIES.map((c) => (
              <li key={c.slug}>
                <Link
                  href={`/category/${c.slug}`}
                  className="rounded-full px-3 py-1.5 text-sm font-medium text-foreground/80 transition-colors hover:bg-accent hover:text-primary"
                >
                  {c.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </header>
  );
}

export function BreakingTicker({ articles }: { articles: ArticleListItem[] }) {
  if (articles.length === 0) return null;
  const items = [...articles, ...articles];
  return (
    <div className="flex items-stretch overflow-hidden border-b bg-primary text-primary-foreground">
      <span className="z-10 flex shrink-0 items-center gap-1.5 bg-black/20 px-3 py-2 text-xs font-bold uppercase tracking-wider sm:px-4">
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-75" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-white" />
        </span>
        Breaking
      </span>
      <div className="relative flex flex-1 items-center overflow-hidden">
        <div className="ticker-track flex whitespace-nowrap">
          {items.map((a, i) => (
            <Link
              key={`${a.slug}-${i}`}
              href={`/news/${a.slug}`}
              className="mx-6 text-sm font-medium hover:underline"
            >
              {a.title}
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
