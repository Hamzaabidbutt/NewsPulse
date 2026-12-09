import { connectDB } from "@/lib/db";
import { CategoryModel } from "@/models/Category";
import { ArticleForm, EMPTY_ARTICLE } from "../../_components/article-form";

export const dynamic = "force-dynamic";

export default async function NewArticlePage() {
  await connectDB();
  const categories = await CategoryModel.find({ isActive: true }).sort({ order: 1 }).lean();
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">New article</h1>
        <p className="text-sm text-muted-foreground">Saved as a draft. Nothing goes live until you publish it.</p>
      </div>
      <ArticleForm
        initial={EMPTY_ARTICLE}
        categories={categories.map((c) => ({ id: String(c._id), name: c.name }))}
        mode="create"
      />
    </div>
  );
}
