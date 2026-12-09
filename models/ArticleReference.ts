import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

/**
 * ArticleReference — an external source cited by a published article.
 * Shown on the article page as its sources list. Only real sources the
 * article actually used are stored.
 */
export interface IArticleReference extends Document {
  article: Types.ObjectId;
  url: string;
  title: string;
  publisher: string;
  createdAt: Date;
  updatedAt: Date;
}

const ArticleReferenceSchema = new Schema<IArticleReference>(
  {
    article: { type: Schema.Types.ObjectId, ref: "Article", required: true, index: true },
    url: { type: String, required: true, trim: true, maxlength: 1000 },
    title: { type: String, required: true, trim: true, maxlength: 300 },
    publisher: { type: String, required: true, trim: true, maxlength: 120 },
  },
  { timestamps: true },
);

ArticleReferenceSchema.index({ article: 1, url: 1 }, { unique: true });

export const ArticleReferenceModel: Model<IArticleReference> =
  mongoose.models.ArticleReference ??
  mongoose.model<IArticleReference>("ArticleReference", ArticleReferenceSchema);
