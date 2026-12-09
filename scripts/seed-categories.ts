/**
 * Seed the 12 NewsPulse categories from lib/categories.ts.
 * Usage: npm run seed:categories
 * Idempotent: existing slugs are skipped, so it is safe to re-run.
 * Creates ONLY categories — never articles, authors, or any content.
 */
import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
import { connectDB } from "@/lib/db";
import { CategoryModel } from "@/models/Category";
import { CATEGORIES } from "@/lib/categories";

async function main() {
  await connectDB();
  let created = 0;
  let skipped = 0;
  for (const def of CATEGORIES) {
    const existing = await CategoryModel.findOne({ slug: def.slug }).lean();
    if (existing) {
      skipped++;
      continue;
    }
    await CategoryModel.create({
      slug: def.slug,
      name: def.name,
      description: def.description,
      order: def.order,
      isActive: true,
    });
    created++;
    console.log(`Created category: ${def.name} (${def.slug})`);
  }
  console.log(`Done. Created ${created}, already existed ${skipped}. Total categories: ${CATEGORIES.length}.`);
  process.exit(0);
}

void main();
