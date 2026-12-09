import { describe, expect, it } from "vitest";
import { CATEGORIES, getCategoryBySlug } from "@/lib/categories";

describe("CATEGORIES", () => {
  it("has exactly the 12 launch categories", () => {
    expect(CATEGORIES).toHaveLength(12);
    expect(CATEGORIES.map((c) => c.slug)).toEqual([
      "technology",
      "artificial-intelligence",
      "business",
      "finance",
      "cryptocurrency",
      "world-news",
      "politics",
      "science",
      "health",
      "entertainment",
      "sports",
      "lifestyle",
    ]);
  });
  it("has unique slugs and a 1–12 order", () => {
    const slugs = CATEGORIES.map((c) => c.slug);
    expect(new Set(slugs).size).toBe(12);
    expect(CATEGORIES.map((c) => c.order)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });
  it("every category has a name and description", () => {
    for (const c of CATEGORIES) {
      expect(c.name.length).toBeGreaterThan(0);
      expect(c.description.length).toBeGreaterThan(0);
    }
  });
});

describe("getCategoryBySlug", () => {
  it("finds a known category", () => {
    expect(getCategoryBySlug("technology")?.name).toBe("Technology");
  });
  it("returns undefined for an unknown slug", () => {
    expect(getCategoryBySlug("does-not-exist")).toBeUndefined();
  });
});
