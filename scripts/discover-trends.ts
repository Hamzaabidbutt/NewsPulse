/**
 * Discover trending topics. Usage: npm run trends:discover [--categories technology,sports] [--no-enrich]
 *
 * Loads AutomationSettings (preferred categories, geography, minTopicScore,
 * paused flag), runs Google News RSS discovery, and stores scored
 * TrendingTopic + ResearchSource rows. Idempotent — re-running creates
 * zero duplicates. Exits 0 on a completed run (even with per-feed
 * failures, which are reported in the summary); exits 1 only on a
 * fatal error (e.g. DB unreachable).
 */
import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
import { connectDB } from "@/lib/db";
import { getAutomationSettings } from "@/lib/admin";
import { discoverTrends } from "@/lib/trends/discover";

function parseArgs(argv: string[]): { categories?: string[]; enrich: boolean } {
  const out: { categories?: string[]; enrich: boolean } = { enrich: true };
  for (const arg of argv) {
    if (arg.startsWith("--categories=")) {
      out.categories = arg
        .slice("--categories=".length)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (arg === "--no-enrich") {
      out.enrich = false;
    }
  }
  return out;
}

async function main() {
  const { categories, enrich } = parseArgs(process.argv.slice(2));
  await connectDB();
  const settings = await getAutomationSettings();
  console.log(
    `Settings: geography=${settings?.geography} minTopicScore=${settings?.minTopicScore ?? 40} ` +
      `preferredCategories=${(settings?.preferredCategories ?? []).length || "all"} isPaused=${settings?.isPaused}`,
  );
  const summary = await discoverTrends({
    settings: {
      minTopicScore: settings?.minTopicScore ?? 40,
      preferredCategoryIds: (settings?.preferredCategories ?? []).map(String),
      geography: settings?.geography ?? "Global",
      language: settings?.language ?? "en",
      isPaused: settings?.isPaused ?? false,
      dailyTarget: settings?.dailyTarget ?? 5,
    },
    categorySlugs: categories,
    enrich,
  });
  console.log(JSON.stringify(summary, null, 2));
  if (summary.paused) {
    console.log("Discovery skipped: automation is paused.");
  } else {
    console.log(
      `Done: ${summary.created} topics created, ${summary.skippedDuplicate} duplicates, ` +
        `${summary.skippedSimilar} near-duplicates, ${summary.skippedBelowThreshold} below threshold, ` +
        `${summary.sourcesCreated} sources stored (${summary.sourcesResolved} resolved to direct publisher URLs, ${summary.sourcesUnresolvable} unresolvable Google News links marked unusable), ${summary.enriched} enriched, ${summary.enrichmentSkipped} enrichment-skipped (Google News redirect links).`,
    );
  }
  if (summary.errors.length > 0) {
    console.log(`Feed errors (${summary.errors.length}):`);
    for (const error of summary.errors) console.log(`  - ${error}`);
  }
  process.exit(0);
}

void main().catch((err: unknown) => {
  console.error("trends:discover failed:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
