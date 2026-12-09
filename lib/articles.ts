/**
 * Shared read queries for the public frontend. All queries only return
 * published articles, newest first. Every function connects to MongoDB
 * lazily — callers in dynamic pages/routes always run at request time.
 */
import { connectDB } from "./db";
import { ArticleModel, type IArticle } from "@/models/Article";
import { CategoryModel, type ICategory } from "@/models/Category";

export type ArticleListItem = Omit<
  Pick<
    IArticle,
    | "title"
    | "slug"
    | "excerpt"
    | "authorName"
    | "featuredImageUrl"
    | "featuredImageAlt"
    | "viewCount"
    | "publishedAt"
    | "isBreaking"
    | "isFeatured"
  >,
  "_id"
> & { _id: string; category: { slug: string; name: string } | null };

const LIST_FIELDS =
  "title slug excerpt authorName featuredImageUrl featuredImageAlt viewCount publishedAt isBreaking isFeatured category";

type LeanArticle = Omit<IArticle, "_id" | "category"> & {
  _id: unknown;
  category: { slug?: string; name?: string } | null;
};

function toListItem(doc: LeanArticle): ArticleListItem {
  const category = doc.category;
  return {
    _id: String(doc._id),
    title: doc.title,
    slug: doc.slug,
    excerpt: doc.excerpt,
    authorName: doc.authorName,
    featuredImageUrl: doc.featuredImageUrl,
    featuredImageAlt: doc.featuredImageAlt,
    viewCount: doc.viewCount,
    publishedAt: doc.publishedAt,
    isBreaking: doc.isBreaking,
    isFeatured: doc.isFeatured,
    category:
      category && category.slug && category.name
        ? { slug: category.slug, name: category.name }
        : null,
  };
}

export async function getActiveCategories(): Promise<ICategory[]> {
  await connectDB();
  return CategoryModel.find({ isActive: true }).sort({ order: 1 }).lean();
}

export async function getLatestArticles(limit: number): Promise<ArticleListItem[]> {
  await connectDB();
  const docs = await ArticleModel.find({ status: "published" })
    .sort({ publishedAt: -1 })
    .limit(limit)
    .select(LIST_FIELDS)
    .populate("category", "slug name")
    .lean();
  return docs.map((d) => toListItem(d as unknown as LeanArticle));
}

export async function getFeaturedArticle(): Promise<ArticleListItem | null> {
  await connectDB();
  const doc = await ArticleModel.findOne({ status: "published", isFeatured: true })
    .sort({ publishedAt: -1 })
    .select(LIST_FIELDS)
    .populate("category", "slug name")
    .lean();
  if (doc) return toListItem(doc as unknown as LeanArticle);
  const latest = await getLatestArticles(1);
  return latest[0] ?? null;
}

export async function getBreakingArticles(limit = 5): Promise<ArticleListItem[]> {
  await connectDB();
  const docs = await ArticleModel.find({ status: "published", isBreaking: true })
    .sort({ publishedAt: -1 })
    .limit(limit)
    .select(LIST_FIELDS)
    .populate("category", "slug name")
    .lean();
  return docs.map((d) => toListItem(d as unknown as LeanArticle));
}

export async function getTrendingArticles(limit: number): Promise<ArticleListItem[]> {
  await connectDB();
  const docs = await ArticleModel.find({ status: "published" })
    .sort({ viewCount: -1, publishedAt: -1 })
    .limit(limit)
    .select(LIST_FIELDS)
    .populate("category", "slug name")
    .lean();
  return docs.map((d) => toListItem(d as unknown as LeanArticle));
}

export async function getMostReadArticles(limit: number): Promise<ArticleListItem[]> {
  return getTrendingArticles(limit);
}

export async function getArticlesByCategory(
  categoryId: string,
  page: number,
  pageSize: number,
): Promise<{ articles: ArticleListItem[]; total: number; totalPages: number }> {
  await connectDB();
  const filter = { status: "published" as const, category: categoryId };
  const total = await ArticleModel.countDocuments(filter);
  const docs = await ArticleModel.find(filter)
    .sort({ publishedAt: -1 })
    .skip((page - 1) * pageSize)
    .limit(pageSize)
    .select(LIST_FIELDS)
    .populate("category", "slug name")
    .lean();
  return {
    articles: docs.map((d) => toListItem(d as unknown as LeanArticle)),
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function getLatestByCategory(
  categoryId: string,
  limit: number,
): Promise<ArticleListItem[]> {
  await connectDB();
  const docs = await ArticleModel.find({ status: "published", category: categoryId })
    .sort({ publishedAt: -1 })
    .limit(limit)
    .select(LIST_FIELDS)
    .populate("category", "slug name")
    .lean();
  return docs.map((d) => toListItem(d as unknown as LeanArticle));
}

export async function getArticleBySlug(slug: string): Promise<IArticle | null> {
  await connectDB();
  return ArticleModel.findOne({ slug, status: "published" })
    .populate("category", "slug name description")
    .lean();
}

export async function getRelatedArticles(
  articleId: string,
  categoryId: string,
  limit: number,
): Promise<ArticleListItem[]> {
  await connectDB();
  const docs = await ArticleModel.find({
    status: "published",
    category: categoryId,
    _id: { $ne: articleId },
  })
    .sort({ publishedAt: -1 })
    .limit(limit)
    .select(LIST_FIELDS)
    .populate("category", "slug name")
    .lean();
  return docs.map((d) => toListItem(d as unknown as LeanArticle));
}

/** Increment the real view counter for an article (fire-and-forget safe). */
export async function incrementViewCount(articleId: string): Promise<void> {
  await connectDB();
  await ArticleModel.updateOne({ _id: articleId }, { $inc: { viewCount: 1 } });
}
