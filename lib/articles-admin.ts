/**
 * Shared helpers for the /api/admin/articles/* routes: tag resolution
 * (names → Tag refs, creating missing tags), reference syncing, and
 * serializing an article doc for API responses.
 */
import { Types } from "mongoose";
import { slugify } from "./seo";
import { TagModel } from "@/models/Tag";
import { ArticleReferenceModel } from "@/models/ArticleReference";
import type { IArticle } from "@/models/Article";

/** Resolve tag names to Tag ObjectIds, creating any missing tags. */
export async function resolveTagNames(names: string[]): Promise<Types.ObjectId[]> {
  const clean = [...new Set(names.map((n) => n.trim()).filter(Boolean))].slice(0, 20);
  const ids: Types.ObjectId[] = [];
  for (const name of clean) {
    const slug = slugify(name);
    if (!slug) continue;
    const tag = await TagModel.findOneAndUpdate(
      { slug },
      { $setOnInsert: { name, slug } },
      { upsert: true, returnDocument: "after" },
    );
    ids.push(tag._id as Types.ObjectId);
  }
  return ids;
}

/** Replace an article's ArticleReference rows with the given list. Returns the new ref ids. */
export async function syncReferences(
  articleId: Types.ObjectId,
  refs: { url: string; title: string; publisher: string }[],
): Promise<Types.ObjectId[]> {
  await ArticleReferenceModel.deleteMany({ article: articleId });
  if (refs.length === 0) return [];
  const created = await ArticleReferenceModel.insertMany(
    refs.map((r) => ({ article: articleId, url: r.url, title: r.title, publisher: r.publisher })),
  );
  return created.map((d) => d._id as Types.ObjectId);
}

/** Serialize a lean article doc (with populated category/tags/references) for JSON. */
export function articleToJson(doc: Record<string, unknown>): Record<string, unknown> {
  const category = doc.category as { _id?: unknown; slug?: string; name?: string } | null;
  const tags = (doc.tags as { _id?: unknown; name?: string; slug?: string }[] | undefined) ?? [];
  const references =
    (doc.references as { _id?: unknown; url?: string; title?: string; publisher?: string }[] | undefined) ?? [];
  const topic = doc.topic as { _id?: unknown; title?: string } | null;
  return {
    id: String(doc._id),
    title: doc.title,
    slug: doc.slug,
    excerpt: doc.excerpt,
    content: doc.content,
    category: category ? { id: String(category._id), slug: category.slug, name: category.name } : null,
    authorName: doc.authorName,
    authorBio: doc.authorBio,
    author: doc.author ? String(doc.author) : null,
    seoTitle: doc.seoTitle,
    seoDescription: doc.seoDescription,
    seo: doc.seo ?? { title: "", description: "", slug: "", keywords: [], ogImage: null, canonical: null },
    featuredImageUrl: doc.featuredImageUrl ?? null,
    featuredImageAlt: doc.featuredImageAlt ?? "",
    featuredImageCredit: doc.featuredImageCredit ?? "",
    tags: tags.map((t) => ({ id: String(t._id), name: t.name, slug: t.slug })),
    sources: doc.sources ?? [],
    references: references.map((r) => ({ id: String(r._id), url: r.url, title: r.title, publisher: r.publisher })),
    status: doc.status,
    isFeatured: doc.isFeatured,
    isBreaking: doc.isBreaking,
    viewCount: doc.viewCount,
    publishedAt: doc.publishedAt,
    scheduledFor: doc.scheduledFor ?? null,
    qualityScore: doc.qualityScore ?? null,
    topic: topic ? { id: String(topic._id), title: topic.title } : null,
    generationLog: doc.generationLog ? String(doc.generationLog) : null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export type LeanArticleDoc = Omit<IArticle, "_id"> & { _id: unknown };
