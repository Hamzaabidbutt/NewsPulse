import { describe, expect, it } from "vitest";
import {
  slugify,
  readingTimeMinutes,
  extractToc,
  buildArticleJsonLd,
  buildBreadcrumbJsonLd,
  buildSitemapEntry,
} from "@/lib/seo";

describe("slugify", () => {
  it("lowercases and hyphenates", () => {
    expect(slugify("AI Breakthrough Changes Everything!")).toBe("ai-breakthrough-changes-everything");
  });
  it("strips punctuation and collapses separators", () => {
    expect(slugify("  Hello — World & Friends  ")).toBe("hello-world-friends");
  });
  it("returns an empty string for punctuation-only input", () => {
    expect(slugify("!!!")).toBe("");
  });
});

describe("readingTimeMinutes", () => {
  it("returns 1 for short content", () => {
    expect(readingTimeMinutes("Hello world.")).toBe(1);
  });
  it("estimates 200 words per minute", () => {
    const words = Array.from({ length: 400 }, () => "word").join(" ");
    expect(readingTimeMinutes(words)).toBe(2);
  });
  it("ignores markdown markers when counting", () => {
    const words = Array.from({ length: 200 }, () => "word").join(" ");
    expect(readingTimeMinutes(`## Heading\n\n${words}`)).toBe(2);
  });
});

describe("extractToc", () => {
  it("extracts H2 and H3 from markdown", () => {
    const toc = extractToc("# Title\n\n## First Section\n\n### Sub point\n\n## Second Section\n");
    expect(toc).toEqual([
      { id: "first-section", text: "First Section", level: 2 },
      { id: "sub-point", text: "Sub point", level: 3 },
      { id: "second-section", text: "Second Section", level: 2 },
    ]);
  });
  it("ignores H1 and H4", () => {
    const toc = extractToc("# Top\n\n#### Deep\n\n## Visible\n");
    expect(toc).toEqual([{ id: "visible", text: "Visible", level: 2 }]);
  });
  it("returns an empty list when there are no subheadings", () => {
    expect(extractToc("Just a paragraph.\n\nAnother one.")).toEqual([]);
  });
});

describe("buildArticleJsonLd", () => {
  it("builds a NewsArticle object without an image when none exists", () => {
    const jsonLd = buildArticleJsonLd({
      title: "Test Story",
      description: "A test story.",
      url: "http://localhost:3000/news/test-story",
      slug: "test-story",
      datePublished: "2026-12-03T00:00:00.000Z",
      dateModified: "2026-12-03T00:00:00.000Z",
      authorName: "Test Author",
    });
    expect(jsonLd["@type"]).toBe("NewsArticle");
    expect(jsonLd).not.toHaveProperty("image");
    expect((jsonLd.publisher as Record<string, unknown>).name).toBe("NewsPulse");
  });
  it("includes the image when one exists", () => {
    const jsonLd = buildArticleJsonLd({
      title: "Test Story",
      description: "A test story.",
      url: "http://localhost:3000/news/test-story",
      slug: "test-story",
      datePublished: "2026-12-03T00:00:00.000Z",
      dateModified: "2026-12-03T00:00:00.000Z",
      authorName: "Test Author",
      imageUrl: "https://example.com/photo.jpg",
    });
    expect(jsonLd.image).toEqual(["https://example.com/photo.jpg"]);
  });
});

describe("buildBreadcrumbJsonLd", () => {
  it("numbers positions from 1", () => {
    const jsonLd = buildBreadcrumbJsonLd([
      { name: "Home", path: "/" },
      { name: "Technology", path: "/category/technology" },
    ]);
    const items = jsonLd.itemListElement as { position: number; name: string }[];
    expect(items).toHaveLength(2);
    expect(items[0].position).toBe(1);
    expect(items[1].name).toBe("Technology");
  });
});

describe("buildSitemapEntry", () => {
  it("builds a news URL under /news/", () => {
    const entry = buildSitemapEntry({
      slug: "test-story",
      updatedAt: new Date("2026-12-03T00:00:00.000Z"),
      kind: "news",
    });
    expect(entry.url).toBe("http://localhost:3000/news/test-story");
    expect(entry.priority).toBe(0.8);
  });
  it("builds a page URL at the root", () => {
    const entry = buildSitemapEntry({ slug: "about", updatedAt: "2026-12-03", kind: "page" });
    expect(entry.url).toBe("http://localhost:3000/about");
  });
});
