/**
 * The 12 NewsPulse categories. This is the single source of truth: the
 * header nav, the category seed script, and category pages all read from
 * here. Slugs are stable — changing one breaks published URLs.
 */
export interface CategoryDefinition {
  slug: string;
  name: string;
  description: string;
  order: number;
}

export const CATEGORIES: CategoryDefinition[] = [
  { slug: "technology", name: "Technology", description: "Tech news, gadgets, and the companies shaping the digital world.", order: 1 },
  { slug: "artificial-intelligence", name: "Artificial Intelligence", description: "AI research, models, policy, and real-world impact.", order: 2 },
  { slug: "business", name: "Business", description: "Companies, markets, and the economy.", order: 3 },
  { slug: "finance", name: "Finance", description: "Personal finance, banking, and investing.", order: 4 },
  { slug: "cryptocurrency", name: "Cryptocurrency", description: "Crypto markets, blockchain, and digital assets.", order: 5 },
  { slug: "world-news", name: "World News", description: "Global events and international affairs.", order: 6 },
  { slug: "politics", name: "Politics", description: "Elections, policy, and government.", order: 7 },
  { slug: "science", name: "Science", description: "Discoveries and research from labs around the world.", order: 8 },
  { slug: "health", name: "Health", description: "Medicine, wellness, and public health.", order: 9 },
  { slug: "entertainment", name: "Entertainment", description: "Film, TV, music, and celebrity news.", order: 10 },
  { slug: "sports", name: "Sports", description: "Scores, fixtures, and sporting stories.", order: 11 },
  { slug: "lifestyle", name: "Lifestyle", description: "Culture, travel, food, and everyday living.", order: 12 },
];

export function getCategoryBySlug(slug: string): CategoryDefinition | undefined {
  return CATEGORIES.find((c) => c.slug === slug);
}
