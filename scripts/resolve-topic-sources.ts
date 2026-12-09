/**
 * Resolve stored Google News redirect links to direct publisher URLs.
 * Usage: npm run topics:resolve-sources [--limit N] [--dry-run]
 *
 * One-off backfill for the 129 topics discovered in Phase 3, whose
 * only source is a news.google.com redirect link. For each stored
 * ResearchSource with a Google News URL:
 *  - resolved   -> url := direct publisher URL, originalUrl := the
 *                  redirect link, usableForGeneration := true,
 *                  credibility recomputed from the resolved host.
 *  - unresolvable -> the redirect link is KEPT and
 *                  usableForGeneration := false, so generation never
 *                  wastes a fetch on it and the generatable-source
 *                  count stays honest.
 *
 * Only URLs actually returned by following the redirect chain are
 * stored — nothing is invented. Prints a summary plus the resolved
 * publisher domains (hostnames only, no tracking params).
 *
 * HONEST EXPECTATION (verified live 2026-12-03): Google News RSS
 * article links do not 302 to the publisher — they return Google's JS
 * interstitial — so most or all of these 129 links will come back
 * unresolvable. That is a finding about Google's endpoint, not a bug
 * in this script; the topics stay ungeneratable until real publisher
 * URLs are attached another way (see docs/DELIVERY.md Phase 5).
 */
import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
import { connectDB } from "@/lib/db";
import { isGoogleNewsUrl, resolveUrls } from "@/lib/trends/resolve";
import { credibilityForPublisher } from "@/lib/trends/research";
import { ResearchSourceModel } from "@/models/ResearchSource";
import { logger } from "@/lib/logger";

function parseArgs(argv: string[]): { limit: number; dryRun: boolean } {
  let limit = Number.POSITIVE_INFINITY;
  let dryRun = false;
  for (const arg of argv) {
    if (arg.startsWith("--limit=")) {
      const n = Number(arg.slice("--limit=".length));
      if (Number.isFinite(n) && n > 0) limit = Math.floor(n);
    } else if (arg === "--dry-run") {
      dryRun = true;
    }
  }
  return { limit, dryRun };
}

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "(invalid url)";
  }
}

async function main(): Promise<void> {
  const { limit, dryRun } = parseArgs(process.argv.slice(2));
  await connectDB();
  const rows = await ResearchSourceModel.find({
    $or: [{ url: /news\.google\.com/i }, { usableForGeneration: false }],
  })
    .sort({ createdAt: 1 })
    .lean();
  const googleRows = rows.filter((r) => isGoogleNewsUrl(r.url));
  const targets = googleRows.slice(0, limit);
  console.log(
    `Found ${rows.length} source row(s) flagged/unresolved, ${googleRows.length} with a Google News URL; resolving ${targets.length}${dryRun ? " (DRY RUN — no writes)" : ""}.`,
  );
  if (targets.length === 0) {
    console.log("Nothing to resolve.");
    return;
  }
  const results = await resolveUrls(
    targets.map((r) => r.url),
    { concurrency: 5 },
  );
  let resolved = 0;
  let failed = 0;
  const domains = new Map<string, number>();
  const failures = new Map<string, number>();
  for (let i = 0; i < targets.length; i++) {
    const row = targets[i];
    const result = results[i].result;
    if (result.ok) {
      resolved += 1;
      const host = hostnameOf(result.url);
      domains.set(host, (domains.get(host) ?? 0) + 1);
      if (!dryRun) {
        await ResearchSourceModel.updateOne(
          { _id: row._id },
          {
            $set: {
              url: result.url,
              originalUrl: row.url,
              usableForGeneration: true,
              credibility: credibilityForPublisher(row.publisher, result.url),
            },
          },
        );
      }
      logger.info("source resolved to publisher URL", { topic: String(row.topic), host, hops: result.hops });
    } else {
      failed += 1;
      failures.set(result.reason, (failures.get(result.reason) ?? 0) + 1);
      if (!dryRun) {
        await ResearchSourceModel.updateOne(
          { _id: row._id },
          { $set: { usableForGeneration: false } },
        );
      }
      logger.info("source unresolvable, kept as unusable", { url: row.url, reason: result.reason });
    }
  }
  console.log(`\nResolved: ${resolved}/${targets.length} (${((resolved / targets.length) * 100).toFixed(1)}%)`);
  console.log(`Unresolvable (kept, marked unusable): ${failed}/${targets.length}`);
  if (domains.size > 0) {
    console.log("\nResolved publisher domains:");
    for (const [host, count] of [...domains.entries()].sort((a, b) => b[1] - a[1])) {
      console.log(`  ${host}: ${count}`);
    }
  }
  if (failures.size > 0) {
    console.log("\nFailure reasons:");
    for (const [reason, count] of [...failures.entries()].sort((a, b) => b[1] - a[1])) {
      console.log(`  (${count}x) ${reason}`);
    }
  }
  if (dryRun) console.log("\nDRY RUN — no database writes were made.");
}

main()
  .then(() => process.exit(0))
  .catch((err: unknown) => {
    console.error("topics:resolve-sources failed:", err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
