import { notFound } from "next/navigation";
import { connectDB } from "@/lib/db";
import { ArticleModel } from "@/models/Article";
import { CategoryModel } from "@/models/Category";
import { ArticleForm, type ArticleFormData } from "../../_components/article-form";
import { Types } from "mongoose";

export const dynamic = "force-dynamic";

export default async function EditArticlePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!Types.ObjectId.isValid(id)) notFound();
  await connectDB();
  const [article, categories] = await Promise.all([
    ArticleModel.findById(id).populate("tags", "name slug").populate("references", "url title publisher").lean(),
    CategoryModel.find({ isActive: true }).sort({ order: 1 }).lean(),
  ]);
  if (!article) notFound();
  const initial: ArticleFormData = {
    id: String(article._id),
    title: article.title,
    excerpt: article.excerpt,
    content: article.content,
    categoryId: String(article.category),
    authorName: article.authorName,
    authorBio: article.authorBio,
    seoTitle: article.seoTitle,
    seoDescription: article.seoDescription,
    seoKeywords: (article.seo?.keywords ?? []).join(", "),
    featuredImageUrl: article.featuredImageUrl ?? "",
    featuredImageAlt: article.featuredImageAlt,
    featuredImageCredit: article.featuredImageCredit,
    tags: ((article.tags as { name?: string }[] | undefined) ?? []).map((t) => t.name ?? "").filter(Boolean).join(", "),
    sources: (article.sources ?? []).map((s) => `${s.title} | ${s.url}`).join("\n"),
    references: ((article.references as { title?: string; publisher?: string; url?: string }[] | undefined) ?? [])
      .map((r) => `${r.title} | ${r.publisher} | ${r.url}`)
      .join("\n"),
    isFeatured: article.isFeatured,
    isBreaking: article.isBreaking,
    status: article.status,
  };
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Edit article</h1>
        <p className="text-sm text-muted-foreground">
          Status: <span className="font-medium capitalize">{article.status}</span> · /news/{article.slug}
        </p>
      </div>
      <ArticleForm
        initial={initial}
        categories={categories.map((c) => ({ id: String(c._id), name: c.name }))}
        mode="edit"
      />
    </div>
  );
}
