/**
 * Seed Phase 2 defaults. Usage: npm run seed:defaults
 * Idempotent: safe to re-run — existing records are skipped, never duplicated.
 *
 * Creates:
 * - The transparent "NewsPulse AI Desk" author (bio states AI-assisted
 *   editorial; no fake human author, no invented credentials).
 * - The singleton AutomationSettings with safe defaults (autoPublish OFF,
 *   manualApproval ON, isPaused OFF).
 * Creates ONLY these defaults — never articles, topics, or any content.
 */
import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
import { connectDB } from "@/lib/db";
import { AuthorModel } from "@/models/Author";
import { AutomationSettingsModel, DEFAULT_AUTOMATION_SETTINGS } from "@/models/AutomationSettings";

export const AI_DESK_AUTHOR = {
  name: "NewsPulse AI Desk",
  slug: "newspulse-ai-desk",
  role: "AI News Desk",
  bio: "NewsPulse AI Desk — articles are drafted with AI assistance and reviewed by a human editor before publishing. No article is presented as written by a human journalist.",
} as const;

async function main() {
  await connectDB();
  const existingAuthor = await AuthorModel.findOne({ slug: AI_DESK_AUTHOR.slug }).lean();
  if (existingAuthor) {
    console.log(`Author already exists: ${existingAuthor.name} (${existingAuthor.slug})`);
  } else {
    const author = await AuthorModel.create({ ...AI_DESK_AUTHOR, isActive: true });
    console.log(`Created author: ${author.name} (${author.slug})`);
  }
  const settings = await AutomationSettingsModel.findOneAndUpdate(
    { key: "singleton" },
    { $setOnInsert: { ...DEFAULT_AUTOMATION_SETTINGS, preferredCategories: [] } },
    { upsert: true, returnDocument: "after" },
  ).lean();
  console.log(
    `AutomationSettings ready: dailyTarget=${settings?.dailyTarget}, autoPublish=${settings?.autoPublish}, manualApproval=${settings?.manualApproval}, isPaused=${settings?.isPaused}`,
  );
  console.log("Done.");
  process.exit(0);
}

void main();
