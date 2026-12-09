import Link from "next/link";
import { Newspaper } from "lucide-react";
import { CATEGORIES } from "@/lib/categories";

export function SiteFooter() {
  const year = new Date().getFullYear();
  return (
    <footer className="border-t bg-muted/40">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="grid gap-10 md:grid-cols-3">
          <div>
            <Link href="/" className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-md bg-primary text-primary-foreground">
                <Newspaper className="h-5 w-5" />
              </span>
              <span className="font-serif text-2xl font-black tracking-tight">
                News<span className="text-primary">Pulse</span>
              </span>
            </Link>
            <p className="mt-4 max-w-sm text-sm leading-6 text-muted-foreground">
              Latest news, breaking stories and in-depth analysis — reported
              with verified sources and clear sourcing.
            </p>
          </div>
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider">Categories</h3>
            <ul className="mt-4 grid grid-cols-2 gap-2 text-sm">
              {CATEGORIES.map((c) => (
                <li key={c.slug}>
                  <Link href={`/category/${c.slug}`} className="text-muted-foreground hover:text-primary">
                    {c.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider">About</h3>
            <ul className="mt-4 space-y-2 text-sm">
              <li>
                <Link href="/rss.xml" className="text-muted-foreground hover:text-primary">
                  RSS feed
                </Link>
              </li>
              <li>
                <Link href="/sitemap.xml" className="text-muted-foreground hover:text-primary">
                  Sitemap
                </Link>
              </li>
              <li>
                <Link href="/login" className="text-muted-foreground hover:text-primary">
                  Staff sign in
                </Link>
              </li>
            </ul>
          </div>
        </div>
        <div className="mt-10 border-t pt-6 text-xs text-muted-foreground">
          © {year} NewsPulse. All rights reserved.
        </div>
      </div>
    </footer>
  );
}
