import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export type ArticleStatus = "draft" | "scheduled" | "published";

export interface IArticleSource {
  title: string;
  url: string;
}

export interface IArticleSeo {
  title: string;
  description: string;
  slug: string;
  keywords: string[];
  ogImage: string | null;
  canonical: string | null;
}

export interface IArticle extends Document {
  title: string;
  slug: string;
  excerpt: string;
  /** Article body in Markdown. Rendered with lib/markdown.ts. */
  content: string;
  category: Types.ObjectId;
  /** Author display name + bio, as recorded when the article was written. */
  authorName: string;
  authorBio: string;
  /** Optional link to the Author record (transparent AI desk by default). */
  author: Types.ObjectId | null;
  /** SEO title/meta, following the SEO skill: title ≤ 60 chars, meta 150–160. */
  seoTitle: string;
  seoDescription: string;
  /** Extended SEO block (Phase 2). Title/description/slug mirror the
   *  top-level fields when set; keywords/ogImage/canonical are new. */
  seo: IArticleSeo;
  featuredImageUrl: string | null;
  featuredImageAlt: string;
  /** Credit line for the featured image (e.g. "Photo: Openverse / CC BY"). */
  featuredImageCredit: string;
  /** Tag references (Phase 2 — was string[] in Phase 1; the public
   *  frontend never rendered tags, so no public page changes). */
  tags: Types.ObjectId[];
  sources: IArticleSource[];
  /** Cited external sources (ArticleReference docs). */
  references: Types.ObjectId[];
  status: ArticleStatus;
  isFeatured: boolean;
  isBreaking: boolean;
  /** Real view count, incremented on article reads. Starts at 0 — never seeded. */
  viewCount: number;
  publishedAt: Date | null;
  /** When a scheduled article should go live (status "scheduled"). */
  scheduledFor: Date | null;
  /** 0–100 quality score from the generation pipeline; null = not scored. */
  qualityScore: number | null;
  /** Topic this article was generated from (nullable for manual articles). */
  topic: Types.ObjectId | null;
  /** Generation run that produced this article (nullable for manual articles). */
  generationLog: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const SourceSchema = new Schema<IArticleSource>(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    url: { type: String, required: true, trim: true, maxlength: 1000 },
  },
  { _id: false },
);

const SeoSchema = new Schema<IArticleSeo>(
  {
    title: { type: String, default: "", trim: true, maxlength: 70 },
    description: { type: String, default: "", trim: true, maxlength: 170 },
    slug: { type: String, default: "", trim: true, maxlength: 150 },
    keywords: { type: [String], default: [] },
    ogImage: { type: String, default: null, trim: true, maxlength: 1000 },
    canonical: { type: String, default: null, trim: true, maxlength: 1000 },
  },
  { _id: false },
);

const ArticleSchema = new Schema<IArticle>(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    excerpt: { type: String, required: true, trim: true, maxlength: 400 },
    content: { type: String, required: true },
    category: { type: Schema.Types.ObjectId, ref: "Category", required: true, index: true },
    authorName: { type: String, required: true, trim: true, maxlength: 120 },
    authorBio: { type: String, required: true, trim: true, maxlength: 600 },
    author: { type: Schema.Types.ObjectId, ref: "Author", default: null, index: true },
    seoTitle: { type: String, required: true, trim: true, maxlength: 70 },
    seoDescription: { type: String, required: true, trim: true, maxlength: 170 },
    seo: { type: SeoSchema, default: () => ({}) },
    featuredImageUrl: { type: String, default: null, trim: true, maxlength: 1000 },
    featuredImageAlt: { type: String, default: "", trim: true, maxlength: 200 },
    featuredImageCredit: { type: String, default: "", trim: true, maxlength: 200 },
    tags: { type: [Schema.Types.ObjectId], ref: "Tag", default: [] },
    sources: { type: [SourceSchema], default: [] },
    references: { type: [Schema.Types.ObjectId], ref: "ArticleReference", default: [] },
    status: {
      type: String,
      enum: ["draft", "scheduled", "published"],
      default: "draft",
      index: true,
    },
    isFeatured: { type: Boolean, default: false, index: true },
    isBreaking: { type: Boolean, default: false, index: true },
    viewCount: { type: Number, default: 0, min: 0, index: true },
    publishedAt: { type: Date, default: null, index: true },
    scheduledFor: { type: Date, default: null, index: true },
    qualityScore: { type: Number, default: null, min: 0, max: 100 },
    topic: { type: Schema.Types.ObjectId, ref: "TrendingTopic", default: null, index: true },
    generationLog: { type: Schema.Types.ObjectId, ref: "GenerationLog", default: null },
  },
  { timestamps: true },
);

ArticleSchema.index({ status: 1, publishedAt: -1 });
ArticleSchema.index({ status: 1, category: 1, publishedAt: -1 });
/**
 * Idempotency for the generation pipeline (Phase 4): at most one DRAFT
 * per topic. A second generation run for the same topic updates the
 * existing draft instead of creating a duplicate article. Published
 * articles are not covered — a topic with a published article is never
 * re-generated into a second article.
 */
ArticleSchema.index(
  { topic: 1, status: 1 },
  {
    unique: true,
    partialFilterExpression: { topic: { $ne: null }, status: "draft" },
  },
);

export const ArticleModel: Model<IArticle> =
  mongoose.models.Article ?? mongoose.model<IArticle>("Article", ArticleSchema);
