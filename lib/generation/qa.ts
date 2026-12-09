/**
 * Automated QA for generated (and manual) articles, following the
 * Professional SEO Content Writer skill's references/seo-qa.md checklist.
 *
 * Each check returns pass/fail + detail. The weighted qualityScore is
 * 0–100. QUALITY GATE: score < AutomationSettings.minQualityScore, or
 * any blocking check failing, means the article MUST NOT be published —
 * enforced in code by qualityGateAllows() and by the publish API routes,
 * not just in the UI.
 *
 * WEIGHTS (sum 100):
 *   factual-consistency 20 · source-credibility 10 · duplicate 10 ·
 *   grammar 10 · broken-links 10 · seo 15 · heading-structure 10 ·
 *   image-availability 5 · references 10
 * Checks with no data to judge (e.g. factual consistency for a manual
 * article with no research notes) are SKIPPED and the remaining weights
 * are renormalised, so a skipped check never silently passes or fails.
 */
import { Types } from "mongoose";
import type { FactNote } from "./research";
import { ArticleModel } from "@/models/Article";
import { ArticleReferenceModel } from "@/models/ArticleReference";

export const QA_WEIGHTS: Record<string, number> = {
  "factual-consistency": 20,
  "source-credibility": 10,
  duplicate: 10,
  grammar: 10,
  "broken-links": 10,
  seo: 15,
  "heading-structure": 10,
  "image-availability": 5,
  references: 10,
};

export interface QaSourceInput {
  url: string;
  title: string;
  publisher: string;
  credibility: "high" | "medium" | "low";
}

export interface QaInput {
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  seoTitle: string;
  seoDescription: string;
  keywords: string[];
  featuredImageUrl: string | null;
  sources: QaSourceInput[];
  references: { url: string; title: string; publisher: string }[];
  /** Research notes — when absent the factual-consistency check is skipped. */
  notes?: FactNote[];
  existingArticles?: { title: string; content: string }[];
  /** Live HEAD checks for links/image. Default true; tests may disable. */
  checkLinks?: boolean;
  fetchFn?: typeof fetch;
}

export interface QaCheckResult {
  id: string;
  name: string;
  /** True when the check is not a failure (skipped checks pass vacuously). */
  pass: boolean;
  /** A blocking failure refuses publication regardless of the score. */
  blocking: boolean;
  /** 0–100 for this check. */
  score: number;
  detail: string;
  issues: string[];
  skipped?: boolean;
}

export interface QaReport {
  score: number;
  passed: boolean;
  blockingFailed: boolean;
  checks: QaCheckResult[];
}

const PLACEHOLDER_RE = /\blorem ipsum\b|\bTODO\b|\bTBD\b|\[insert[^\]]*\]|\[TODO[^\]]*\]|as an AI language model/i;
const BANNED_OPENERS = [
  "in today's digital world",
  "in the ever-evolving landscape",
  "have you ever wondered",
  "let's dive in",
  "in this article, we will explore",
  "whether you're a beginner or an expert",
  "it's important to note",
  "delve",
  "a testament to",
  "game-changer",
];

function normalizeForMatch(text: string): string {
  return text.toLowerCase().replace(/,/g, "").replace(/\s+/g, " ").trim();
}

function tokenSet(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2),
  );
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const t of a) if (b.has(t)) shared += 1;
  return shared / (a.size + b.size - shared);
}

function sentencesOf(content: string): string[] {
  const plain = content
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[#>*`\[\]()!]/g, " ")
    .replace(/\s+/g, " ");
  return plain.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter((s) => s.length > 0);
}

function externalUrls(content: string): string[] {
  const urls = new Set<string>();
  const mdLinks = content.match(/\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/g) ?? [];
  for (const m of mdLinks) {
    const u = m.match(/\((https?:\/\/[^)\s]+)\)/)?.[1];
    if (u) urls.add(u);
  }
  const bare = content.match(/https?:\/\/[^\s)>\]]+/g) ?? [];
  for (const u of bare) urls.add(u.replace(/[.,;]+$/, ""));
  return [...urls];
}

async function headStatus(
  url: string,
  fetchFn: typeof fetch,
  timeoutMs: number,
): Promise<"ok" | "fail" | "warning"> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchFn(url, { method: "HEAD", signal: controller.signal });
    if (res.ok) return "ok";
    if (res.status === 404 || res.status === 410) return "fail";
    return "warning"; // 403/429/5xx: bot protection or transient — warning, not proof of a broken link.
  } catch {
    return "warning"; // Timeout / DNS wobble: tolerated as a warning per spec.
  } finally {
    clearTimeout(timer);
  }
}

function checkFactualConsistency(input: QaInput): QaCheckResult {
  const base = {
    id: "factual-consistency",
    name: "Factual consistency",
    blocking: false,
  };
  if (!input.notes) {
    return { ...base, pass: true, score: 100, detail: "No research notes attached — check skipped.", issues: [], skipped: true };
  }
  const notesText = normalizeForMatch(input.notes.map((n) => n.claim).join(" "));
  const found = new Map<string, "number" | "date" | "quote">();
  for (const m of input.content.matchAll(/\b\d[\d,]*(?:\.\d+)?\s?(?:%|percent|million|billion|thousand)?\b/g)) {
    found.set(m[0], "number");
  }
  for (const m of input.content.matchAll(
    /\b(?:January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\.?\s+\d{1,2}(?:,?\s+\d{4})?\b|\b\d{4}\b/g,
  )) {
    found.set(m[0], "date");
  }
  for (const m of input.content.matchAll(/"([^"]{10,})"/g)) {
    found.set(`"${m[1]}"`, "quote");
  }
  if (found.size === 0) {
    return { ...base, pass: true, score: 100, detail: "No figures, dates or quotes in the article to verify.", issues: [] };
  }
  const unmatched: string[] = [];
  let unmatchedQuote = false;
  for (const [item, kind] of found) {
    const norm = kind === "quote" ? normalizeForMatch(item.slice(1, -1)) : normalizeForMatch(item);
    if (!notesText.includes(norm)) {
      unmatched.push(item);
      if (kind === "quote") unmatchedQuote = true;
    }
  }
  const matched = found.size - unmatched.length;
  const score = Math.round((matched / found.size) * 100);
  return {
    ...base,
    pass: unmatched.length === 0,
    blocking: unmatchedQuote,
    score,
    detail: `${matched}/${found.size} figures, dates and quotes trace to a fetched research note.`,
    issues: unmatched.map((u) => `Not found in research notes (flag for human review): ${u}`),
  };
}

function checkSourceCredibility(input: QaInput): QaCheckResult {
  const cited = [...input.sources, ...input.references.map((r) => ({ ...r, credibility: "medium" as const }))];
  const low = cited.filter((s) => s.credibility === "low");
  if (cited.length === 0) {
    return {
      id: "source-credibility",
      name: "Source credibility",
      pass: false,
      blocking: false,
      score: 50,
      detail: "No sources cited, so credibility cannot be assessed.",
      issues: ["No sources cited."],
    };
  }
  if (low.length > 0) {
    return {
      id: "source-credibility",
      name: "Source credibility",
      pass: false,
      blocking: true,
      score: 0,
      detail: `${low.length} low-credibility source(s) cited.`,
      issues: low.map((s) => `Low-credibility source cited: ${s.publisher} (${s.url})`),
    };
  }
  return {
    id: "source-credibility",
    name: "Source credibility",
    pass: true,
    blocking: false,
    score: 100,
    detail: `All ${cited.length} cited source(s) are high/medium credibility.`,
    issues: [],
  };
}

function checkDuplicate(input: QaInput): QaCheckResult {
  const existing = input.existingArticles ?? [];
  const mine = tokenSet(`${input.title} ${input.content.slice(0, 2000)}`);
  let worst = 0;
  let worstTitle = "";
  for (const other of existing) {
    const sim = jaccard(mine, tokenSet(`${other.title} ${other.content.slice(0, 2000)}`));
    if (sim > worst) {
      worst = sim;
      worstTitle = other.title;
    }
  }
  if (existing.length === 0) {
    return { id: "duplicate", name: "Duplicate check", pass: true, blocking: false, score: 100, detail: "No published articles to compare against.", issues: [] };
  }
  if (worst >= 0.8) {
    return {
      id: "duplicate",
      name: "Duplicate check",
      pass: false,
      blocking: true,
      score: 0,
      detail: `Near-duplicate of published article "${worstTitle}" (similarity ${worst.toFixed(2)}).`,
      issues: [`Near-duplicate of "${worstTitle}" (similarity ${worst.toFixed(2)} >= 0.80).`],
    };
  }
  if (worst >= 0.6) {
    return {
      id: "duplicate",
      name: "Duplicate check",
      pass: false,
      blocking: false,
      score: 50,
      detail: `Similar to published article "${worstTitle}" (similarity ${worst.toFixed(2)}).`,
      issues: [`Similar to "${worstTitle}" (similarity ${worst.toFixed(2)}). Review before publishing.`],
    };
  }
  return {
    id: "duplicate",
    name: "Duplicate check",
    pass: true,
    blocking: false,
    score: 100,
    detail: `Most similar published article scores ${worst.toFixed(2)} — no duplicate.`,
    issues: [],
  };
}

function checkGrammar(input: QaInput): QaCheckResult {
  const issues: string[] = [];
  let score = 100;
  let blocking = false;
  const words = input.content.replace(/[#>*`\[\]()!]/g, " ").split(/\s+/).filter(Boolean);
  if (words.length < 150) {
    score -= 50;
    issues.push(`Thin content: ${words.length} words (news articles should be at least ~150).`);
  }
  if (PLACEHOLDER_RE.test(input.content) || PLACEHOLDER_RE.test(input.title)) {
    score = 0;
    blocking = true;
    issues.push("Placeholder text found (lorem/TODO/[insert]/AI-model disclaimer).");
  }
  const sentences = sentencesOf(input.content);
  if (sentences.length > 0) {
    const avgLen = words.length / sentences.length;
    if (avgLen > 35) {
      score -= 20;
      issues.push(`Average sentence length ${avgLen.toFixed(1)} words (over 35).`);
    }
  }
  if (/\b(\w+)(?:\s+\1){2,}\b/i.test(input.content)) {
    score -= 15;
    issues.push("A word is repeated three or more times in a row.");
  }
  const lower = ` ${input.content.toLowerCase()} `;
  for (const phrase of BANNED_OPENERS) {
    if (lower.includes(phrase)) {
      score -= 10;
      issues.push(`Banned AI/filler phrasing: "${phrase}".`);
    }
  }
  score = Math.max(0, score);
  return {
    id: "grammar",
    name: "Grammar basics",
    pass: score >= 70 && !blocking,
    blocking,
    score,
    detail: issues.length === 0 ? "No grammar or placeholder issues found." : `${issues.length} issue(s) found.`,
    issues,
  };
}

async function checkBrokenLinks(input: QaInput, fetchFn: typeof fetch): Promise<QaCheckResult> {
  const base = { id: "broken-links", name: "Broken links", blocking: false };
  if (input.checkLinks === false) {
    return { ...base, pass: true, score: 100, detail: "Link checking disabled for this run.", issues: [], skipped: true };
  }
  const urls = [...new Set([...externalUrls(input.content), ...input.sources.map((s) => s.url)])];
  if (urls.length === 0) {
    return { ...base, pass: true, score: 50, detail: "No external links to check.", issues: ["No external links in the article."] };
  }
  const failures: string[] = [];
  const warnings: string[] = [];
  for (const url of urls) {
    const status = await headStatus(url, fetchFn, 4000);
    if (status === "fail") failures.push(url);
    else if (status === "warning") warnings.push(url);
  }
  const score = Math.max(0, 100 - 25 * failures.length);
  return {
    ...base,
    pass: failures.length === 0,
    score,
    detail: `${urls.length} link(s) checked: ${failures.length} broken, ${warnings.length} warning(s) (timeouts/403s tolerated).`,
    issues: [
      ...failures.map((u) => `Broken link (404/410): ${u}`),
      ...warnings.map((u) => `Link could not be verified (warning): ${u}`),
    ],
  };
}

function checkSeo(input: QaInput): QaCheckResult {
  const issues: string[] = [];
  let score = 100;
  if (!input.seoTitle) {
    score -= 30;
    issues.push("SEO title is missing.");
  } else if (input.seoTitle.length > 60) {
    score -= 30;
    issues.push(`SEO title is ${input.seoTitle.length} characters (max 60).`);
  }
  if (!input.seoDescription || input.seoDescription.length < 50) {
    score -= 20;
    issues.push("Meta description is missing or very short (under 50 characters).");
  } else if (input.seoDescription.length > 160) {
    score -= 10;
    issues.push(`Meta description is ${input.seoDescription.length} characters (max 160).`);
  }
  if (!input.slug) {
    score -= 20;
    issues.push("Slug is missing.");
  }
  if (!input.keywords || input.keywords.length === 0) {
    score -= 10;
    issues.push("No keywords recorded.");
  }
  if (!input.excerpt || input.excerpt.trim().length < 40) {
    score -= 10;
    issues.push("Excerpt is missing or very short.");
  }
  score = Math.max(0, score);
  return {
    id: "seo",
    name: "SEO metadata completeness",
    pass: score >= 70,
    blocking: false,
    score,
    detail: issues.length === 0 ? "Title, description, slug, keywords and excerpt all present and within limits." : `${issues.length} issue(s).`,
    issues,
  };
}

function checkHeadings(input: QaInput): QaCheckResult {
  const issues: string[] = [];
  let score = 100;
  const lines = input.content.split("\n");
  const levels: number[] = [];
  let empty = 0;
  for (const line of lines) {
    const m = line.match(/^(#{1,6})\s+(.*)$/);
    if (m) {
      levels.push(m[1].length);
      if (!m[2].trim()) empty += 1;
    }
  }
  if (levels.includes(1)) {
    score = 0;
    issues.push("Body contains an H1 heading — the article title is the only H1.");
  }
  const h2Count = levels.filter((l) => l === 2).length;
  if (h2Count === 0) {
    score = Math.min(score, 30);
    issues.push("No H2 headings in the article body.");
  }
  for (let i = 1; i < levels.length; i++) {
    if (levels[i] > levels[i - 1] + 1) {
      score -= 20;
      issues.push(`Skipped heading level: H${levels[i - 1]} followed by H${levels[i]}.`);
      break;
    }
  }
  if (empty > 0) {
    score -= 20;
    issues.push(`${empty} empty heading(s).`);
  }
  score = Math.max(0, score);
  return {
    id: "heading-structure",
    name: "Heading structure",
    pass: score >= 70,
    blocking: false,
    score,
    detail: issues.length === 0 ? `One H1 (the title), ${h2Count} H2(s), no skipped levels.` : `${issues.length} issue(s).`,
    issues,
  };
}

/**
 * Image availability — a featured image is REQUIRED for publication.
 * A missing image is a BLOCKING failure: an article must never publish
 * imageless (verified live 2026-12-03: the Gemini 4 Live article
 * published with QA 97 and no image because this check used to pass
 * vacuously with score 50). A broken image URL (404/410) is blocking
 * too. An unverifiable URL (403/timeout — bot protection or transient)
 * stays a non-blocking warning, per the broken-link tolerance.
 */
async function checkImage(input: QaInput, fetchFn: typeof fetch): Promise<QaCheckResult> {
  const base = { id: "image-availability", name: "Image availability", blocking: false };
  if (!input.featuredImageUrl) {
    return {
      ...base,
      pass: false,
      blocking: true,
      score: 0,
      detail: "No featured image — an article must have a relevant featured image before it can be published.",
      issues: ["No featured image. Add a relevant openly-licensed image before publishing."],
    };
  }
  if (input.checkLinks === false) {
    return { ...base, pass: true, score: 75, detail: "Featured image present; availability not checked in this run.", issues: [] };
  }
  const status = await headStatus(input.featuredImageUrl, fetchFn, 4000);
  if (status === "ok") {
    return { ...base, pass: true, score: 100, detail: "Featured image URL returns 200.", issues: [] };
  }
  if (status === "fail") {
    return {
      ...base,
      pass: false,
      blocking: true,
      score: 0,
      detail: "Featured image URL is broken (404/410).",
      issues: [`Featured image broken: ${input.featuredImageUrl}`],
    };
  }
  return { ...base, pass: true, score: 75, detail: "Featured image could not be verified (warning) — kept, not failed.", issues: [`Featured image unverified: ${input.featuredImageUrl}`] };
}

function checkReferences(input: QaInput): QaCheckResult {
  const count = input.references.length;
  if (count >= 2) {
    return { id: "references", name: "References present", pass: true, blocking: false, score: 100, detail: `${count} references cited (minimum 2).`, issues: [] };
  }
  if (count === 1) {
    return { id: "references", name: "References present", pass: false, blocking: false, score: 50, detail: "Only 1 reference (minimum 2).", issues: ["Only 1 reference cited; at least 2 are required."] };
  }
  return { id: "references", name: "References present", pass: false, blocking: false, score: 0, detail: "No references cited (minimum 2).", issues: ["No references cited; at least 2 are required."] };
}

/** Weighted aggregate over the non-skipped checks (weights renormalised). */
export function computeQualityScore(checks: QaCheckResult[]): number {
  let weighted = 0;
  let totalWeight = 0;
  for (const check of checks) {
    if (check.skipped) continue;
    const w = QA_WEIGHTS[check.id] ?? 0;
    weighted += check.score * w;
    totalWeight += w;
  }
  if (totalWeight === 0) return 0;
  return Math.round(weighted / totalWeight);
}

/** Run every QA check. Async only because link/image checks fetch. */
export async function runQa(input: QaInput): Promise<QaReport> {
  const fetchFn = input.fetchFn ?? fetch;
  const checks: QaCheckResult[] = [
    checkFactualConsistency(input),
    checkSourceCredibility(input),
    checkDuplicate(input),
    checkGrammar(input),
    await checkBrokenLinks(input, fetchFn),
    checkSeo(input),
    checkHeadings(input),
    await checkImage(input, fetchFn),
    checkReferences(input),
  ];
  const score = computeQualityScore(checks);
  const blockingFailed = checks.some((c) => c.blocking && !c.pass);
  return { score, passed: !blockingFailed, blockingFailed, checks };
}

/**
 * The quality gate. Publication is allowed ONLY when no blocking check
 * failed AND the weighted score meets the configured minimum.
 */
export function qualityGateAllows(report: QaReport, minQualityScore: number): { allowed: boolean; reason: string } {
  if (report.blockingFailed) {
    const failed = report.checks.filter((c) => c.blocking && !c.pass);
    return {
      allowed: false,
      reason: `Quality gate failed: blocking check(s) failed — ${failed.map((c) => c.name).join(", ")}.`,
    };
  }
  if (report.score < minQualityScore) {
    return {
      allowed: false,
      reason: `Quality gate failed: quality score ${report.score} is below the minimum ${minQualityScore}.`,
    };
  }
  return { allowed: true, reason: `Quality gate passed: score ${report.score} meets minimum ${minQualityScore}.` };
}

/** Build a QaInput from a stored article + its references (for the publish path). */
export async function buildQaInputForArticle(
  articleId: Types.ObjectId,
  opts: { checkLinks?: boolean; fetchFn?: typeof fetch } = {},
): Promise<QaInput | null> {
  const article = await ArticleModel.findById(articleId).lean();
  if (!article) return null;
  const references = await ArticleReferenceModel.find({ article: articleId }).lean();
  const published = await ArticleModel.find({ status: "published", _id: { $ne: articleId } })
    .select("title content")
    .lean();
  return {
    title: article.title,
    slug: article.slug,
    excerpt: article.excerpt,
    content: article.content,
    seoTitle: article.seoTitle,
    seoDescription: article.seoDescription,
    keywords: article.seo?.keywords ?? [],
    featuredImageUrl: article.featuredImageUrl ?? null,
    sources: (article.sources ?? []).map((s) => ({
      url: s.url,
      title: s.title,
      publisher: s.title,
      credibility: "medium" as const,
    })),
    references: references.map((r) => ({ url: r.url, title: r.title, publisher: r.publisher })),
    existingArticles: published.map((p) => ({ title: p.title, content: p.content })),
    checkLinks: opts.checkLinks,
    fetchFn: opts.fetchFn,
  };
}

/**
 * Run the quality gate for a stored article (the publish path). Returns
 * the report + gate verdict. The caller MUST refuse publication when
 * `gate.allowed` is false.
 */
export async function gateArticleForPublish(
  articleId: Types.ObjectId,
  minQualityScore: number,
  opts: { checkLinks?: boolean; fetchFn?: typeof fetch } = {},
): Promise<{ report: QaReport; gate: { allowed: boolean; reason: string } } | null> {
  const input = await buildQaInputForArticle(articleId, opts);
  if (!input) return null;
  const report = await runQa(input);
  return { report, gate: qualityGateAllows(report, minQualityScore) };
}
