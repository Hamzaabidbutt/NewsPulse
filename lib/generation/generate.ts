/**
 * Article generation via an OpenAI-compatible LLM, implementing the
 * Professional SEO Content Writer skill's editorial standards (answer
 * first, inverted pyramid, no filler, verified figures only, never
 * fabricate).
 *
 * PROVIDER (see lib/generation/provider.ts): the OpenAI SDK talks to
 * whichever chat-completions endpoint the env points at — Google
 * Gemini's free tier by default (LLM_BASE_URL =
 * https://generativelanguage.googleapis.com/v1beta/openai/, model
 * gemini-3-flash-preview, key from LLM_API_KEY/GEMINI_API_KEY) or
 * plain OpenAI when no base URL is set (key from OPENAI_API_KEY,
 * model gpt-4o-mini). Only the key + base URL + model name change.
 *
 * HONESTY RULE: there is no LLM API key configured for this project
 * yet. When no key is available, generateArticle() returns a typed
 * `ai_not_configured` result and NO article text is produced — never
 * placeholder or fake article text. The pipeline keeps the topic queued
 * and the admin UI shows the honest "awaiting configuration" state.
 * A 429 (free-tier quota hit) is retried with backoff and, if it
 * still fails, returned as typed `rate_limited` — never silently
 * dropped, never presented as a success.
 */
import OpenAI from "openai";
import { logger } from "../logger";
import { withRetryOn429, isRateLimitError } from "../retry";
import { resolveLlmConfig, providerLabel } from "./provider";
import type { ArticleOutline } from "./outline";
import { outlineToPrompt } from "./outline";
import type { FactNote } from "./research";

export interface GenerateInput {
  topicTitle: string;
  keywords: string[];
  categoryName: string;
  outline: ArticleOutline;
  notes: FactNote[];
  model: string;
}

export interface GeneratedArticle {
  title: string;
  excerpt: string;
  /** Markdown body. Starts with the direct answer; no H1 inside (the title is the H1). */
  content: string;
}

export type GenerateResult =
  | { ok: true; article: GeneratedArticle; model: string }
  | { ok: false; code: "ai_not_configured"; message: string }
  | { ok: false; code: "rate_limited"; message: string }
  | { ok: false; code: "ai_error"; message: string };

export const AI_NOT_CONFIGURED_MESSAGE =
  "AI generation awaiting configuration — add LLM_API_KEY (Gemini free tier) or OPENAI_API_KEY to .env.local (see docs/DELIVERY.md Phase 4). No article was generated.";

/**
 * System prompt encoding the skill's editorial standards. The model is
 * told, in its own instructions, that authorship is shown in the byline
 * ("NewsPulse AI Desk") — so the body itself must never claim a human
 * wrote it, never invent first-hand experience ("we tested", "I spoke
 * to"), and never present itself as a human journalist.
 */
export const GENERATION_SYSTEM_PROMPT = `You are the NewsPulse AI Desk, writing a news article from researched facts only.

EDITORIAL RULES (follow all of them):
- Answer first. The first paragraph states the news plainly, then context, then detail (inverted pyramid).
- Use ONLY the facts listed in the user message, each with its source. Never invent statistics, quotes, dates, prices, events, people, or sources. If a fact is not in the list, do not write it. If the sources disagree, say so plainly.
- Cite every important claim inline as a Markdown link to its source, e.g. [TechCrunch](https://example.com/article). Never cite a source that was not in the fact list.
- Short paragraphs (1-4 sentences), one idea each. Descriptive H2 headings that match the outline; no H1 inside the body (the title is the H1).
- No filler and no generic AI openers. Never start with or use: "In today's digital world", "In the ever-evolving landscape", "Have you ever wondered", "Let's dive in", "In this article, we will explore", "Whether you're a beginner or an expert", "It's important to note", "delve", "tapestry", "game-changer", "cutting-edge", "a testament to".
- Specific beats general: name the number, the date, the place, the source. Vary sentence length. Explain jargon the first time it appears.
- Never claim a human wrote this article. Never invent first-hand experience ("we tested", "our lab", "I spoke to", "I've used it"). Authorship is shown in the byline, so the body stays silent on who wrote it.
- Keep the article focused: 400-900 words for a news story. No recap conclusion unless it adds a genuine takeaway or next step.
- Do not mention that the content was written by AI.

OUTPUT: reply with JSON only, no Markdown fences, in this shape:
{"title": "headline, 8-14 words", "excerpt": "one or two sentences, under 200 characters", "content": "full Markdown body, H2 headings, inline source links"}`;

export function buildUserPrompt(input: GenerateInput): string {
  const sources = [...new Map(input.notes.map((n) => [n.sourceUrl, n])).values()];
  const lines = [
    `Category: ${input.categoryName}`,
    `Keywords: ${input.keywords.join(", ") || input.topicTitle}`,
    "",
    outlineToPrompt(input.outline),
    "",
    "Sources (cite these, and only these):",
  ];
  for (const s of sources) lines.push(`- ${s.publisher}: ${s.sourceUrl}`);
  lines.push("", "Write the article now. JSON only.");
  return lines.join("\n");
}

function parseGeneratedJson(text: string): GeneratedArticle | null {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    const parsed = JSON.parse(cleaned) as { title?: unknown; excerpt?: unknown; content?: unknown };
    if (typeof parsed.title !== "string" || typeof parsed.content !== "string") return null;
    return {
      title: parsed.title.trim(),
      excerpt: typeof parsed.excerpt === "string" ? parsed.excerpt.trim() : "",
      content: parsed.content.trim(),
    };
  } catch {
    return null;
  }
}

export interface GenerateOptions {
  /** Overrides the resolved LLM API key (tests pass a fake client instead). */
  apiKey?: string;
  /** Injectable OpenAI-compatible client (tests). Must expose chat.completions.create. */
  client?: Pick<OpenAI, "chat">;
}

/**
 * Generate one article from researched facts. Returns ai_not_configured
 * (never throws, never fabricates) when no API key is available, and
 * rate_limited when the provider's quota is hit even after retries.
 */
export async function generateArticle(
  input: GenerateInput,
  opts: GenerateOptions = {},
): Promise<GenerateResult> {
  const llm = resolveLlmConfig();
  const label = providerLabel(llm.provider);
  const apiKey = opts.apiKey ?? llm.apiKey;
  if (!opts.client && !apiKey) {
    return { ok: false, code: "ai_not_configured", message: AI_NOT_CONFIGURED_MESSAGE };
  }
  // baseURL is passed ONLY when LLM_BASE_URL is set — otherwise the
  // OpenAI SDK uses its default (api.openai.com).
  const client =
    opts.client ?? new OpenAI({ apiKey, ...(llm.baseURL ? { baseURL: llm.baseURL } : {}) });
  let completion;
  try {
    // 429s are retried (max 2 retries, exponential backoff) — a rate
    // limit is transient, not a reason to fail the whole generation.
    // On the Gemini free tier this is the expected shape of a quota
    // hit (per-model RPM/RPD); see lib/generation/provider.ts.
    completion = await withRetryOn429(
      () =>
        client.chat.completions.create({
          model: input.model,
          messages: [
            { role: "system", content: GENERATION_SYSTEM_PROMPT },
            { role: "user", content: buildUserPrompt(input) },
          ],
          temperature: 0.7,
          max_tokens: 3000,
        }),
      { maxRetries: 2, baseDelayMs: 2000 },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error("llm generation failed", { provider: llm.provider, model: input.model, error: message });
    if (isRateLimitError(err)) {
      return {
        ok: false,
        code: "rate_limited",
        message: `${label} rate limit hit (429) after retries with backoff — free-tier quota for model ${input.model}. Topic stays queued; retry later. No article was generated.`,
      };
    }
    return { ok: false, code: "ai_error", message: `${label} request failed: ${message}` };
  }
  const text = completion.choices?.[0]?.message?.content ?? "";
  const article = typeof text === "string" ? parseGeneratedJson(text) : null;
  if (!article || !article.title || !article.content) {
    return {
      ok: false,
      code: "ai_error",
      message: `${label} returned a response that could not be parsed as an article (no title/content).`,
    };
  }
  return { ok: true, article, model: input.model };
}
