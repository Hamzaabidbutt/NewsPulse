/**
 * Publisher-feeds tests — pure unit tests, no DB, no live network.
 * The live reachability of each feed URL is checked separately by the
 * /tmp feed-check script (see handover); these tests pin the shape of
 * the list so a bad edit fails fast.
 */
import { describe, expect, it } from "vitest";
import { CATEGORIES } from "@/lib/categories";
import { RssFeedProvider } from "@/lib/trends/providers";
import {
  PUBLISHER_FEEDS,
  allPublisherFeedUrls,
  feedsForCategory,
  fetchPublisherFeed,
} from "@/lib/trends/publisher-feeds";

const RSS_FIXTURE = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
<title>BBC News - Technology</title>
<item><title>Test chip breakthrough</title><link>https://www.bbc.com/news/articles/test-chip</link><pubDate>Thu, 03 Dec 2026 10:00:00 GMT</pubDate><description>Researchers announced a chip breakthrough.</description></item>
<item><title>Test phone launch delayed</title><link>https://www.bbc.com/news/articles/test-phone</link><pubDate>Thu, 03 Dec 2026 09:00:00 GMT</pubDate><description>A phone launch was delayed.</description></item>
</channel></rss>`;

function stubFetch(_url: string): Promise<Response> {
  return Promise.resolve(new Response(RSS_FIXTURE, { status: 200 }));
}

describe("publisher feeds list", () => {
  it("covers every NewsPulse category with at least one feed", () => {
    for (const category of CATEGORIES) {
      expect(
        feedsForCategory(category.slug),
        `no publisher feed for category ${category.slug}`,
      ).not.toHaveLength(0);
    }
  });

  it("uses only https URLs, one publisher name each, no duplicate URL inside a category", () => {
    for (const feed of PUBLISHER_FEEDS) {
      expect(feed.url).toMatch(/^https:\/\//);
      expect(feed.publisher.trim().length).toBeGreaterThan(0);
      expect(feed.categorySlug.trim().length).toBeGreaterThan(0);
    }
    for (const category of CATEGORIES) {
      const urls = feedsForCategory(category.slug).map((f) => f.url);
      expect(new Set(urls).size).toBe(urls.length);
    }
  });

  it("feedsForCategory returns only that category's feeds", () => {
    expect(feedsForCategory("technology").every((f) => f.categorySlug === "technology")).toBe(true);
    expect(feedsForCategory("no-such-category")).toHaveLength(0);
  });

  it("allPublisherFeedUrls dedupes a feed shared by two categories", () => {
    const urls = allPublisherFeedUrls();
    expect(new Set(urls).size).toBe(urls.length);
    expect(urls.length).toBeLessThanOrEqual(PUBLISHER_FEEDS.length);
  });
});

describe("fetchPublisherFeed (stub fetch)", () => {
  it("returns direct publisher URLs — never a news.google.com redirect", async () => {
    const feed = PUBLISHER_FEEDS.find((f) => f.categorySlug === "technology")!;
    const items = await fetchPublisherFeed(feed, stubFetch as unknown as typeof fetch);
    expect(items).toHaveLength(2);
    for (const item of items) {
      expect(item.url).toMatch(/^https:\/\/www\.bbc\.com\//);
      expect(item.url).not.toContain("news.google.com");
      expect(item.publisher).toContain("BBC News");
    }
    expect(items[0].title).toBe("Test chip breakthrough");
  });

  it("the shared RssFeedProvider parses the same fixture", async () => {
    const provider = new RssFeedProvider("https://feeds.bbci.co.uk/news/technology/rss.xml", {
      fetchFn: stubFetch as unknown as typeof fetch,
    });
    const items = await provider.discover({ limit: 5 });
    expect(items).toHaveLength(2);
    expect(items[0].url).toBe("https://www.bbc.com/news/articles/test-chip");
  });
});
