/**
 * LLM provider config — OpenAI-compatible endpoints, env-driven.
 *
 * NewsPulse generation talks to an OpenAI-compatible chat-completions
 * API through the `openai` SDK. The provider is chosen purely by
 * environment, so the same code runs against OpenAI or against
 * Google Gemini's free tier with no code change:
 *
 *   LLM_BASE_URL   Base URL of the chat-completions API. Unset = the
 *                  OpenAI SDK default (api.openai.com).
 *   LLM_MODEL      Model name. Unset = provider default (below).
 *   LLM_API_KEY    API key for the configured provider. Also honoured:
 *                  GEMINI_API_KEY (alias) and OPENAI_API_KEY (legacy —
 *                  kept so an existing OpenAI setup keeps working).
 *
 * FREE-TIER DEFAULT (verified 2026-12-04 against Google's own docs):
 * the default model is `gemini-3-flash-preview` when the base URL is
 * Gemini's OpenAI-compatible endpoint
 * (https://ai.google.dev/gemini-api/docs/pricing — Free Tier input and
 * output are both "Free of charge" for gemini-3-flash-preview, and the
 * same page lists Gemini 4 Carbon/Neon as "not available on the Free
 * tier", so no paid-only model is ever the default). The current docs
 * no longer list a plain `gemini-2.5-flash` text model — only its
 * Flash-Lite / Audio / Image / TTS variants — so it is NOT used as
 * the default; `gemini-2.5-flash-lite` is free too and can be set
 * explicitly via LLM_MODEL if a lighter model is wanted.
 *
 * FREE-TIER REALITIES (same pricing page + /docs/rate-limits):
 * - Free-tier quotas are per model (requests/minute, tokens/minute,
 *   requests/day, reset at midnight Pacific) and are not guaranteed —
 *   the exact numbers live in AI Studio, not in public docs.
 * - On the free tier, Google may use submitted content to improve its
 *   products (pricing page: "Used to improve our products: Yes" for
 *   the free tier, "No" for paid). The admin settings page says so.
 * - A 429 (quota hit) is retried with backoff and, if it still fails,
 *   surfaced as `rate_limited` in GenerationLogs — never silently
 *   dropped, never faked as a success.
 */
export const GEMINI_OPENAI_COMPAT_BASE_URL =
  "https://generativelanguage.googleapis.com/v1beta/openai/";

/** Free-tier Gemini model — verified free of charge on Google's pricing page (2026-12-04). */
export const GEMINI_FREE_MODEL = "gemini-3-flash-preview";

/** OpenAI default — kept so a plain OpenAI setup keeps working with no env changes. */
export const OPENAI_DEFAULT_MODEL = "gpt-4o-mini";

/** Project default model: the free-tier Gemini model. */
export const DEFAULT_AI_MODEL = GEMINI_FREE_MODEL;

export type LlmProvider = "gemini" | "openai" | "custom";

export interface LlmConfig {
  /** API key for the configured provider ("" when none is set). */
  apiKey: string;
  /** Base URL passed to the OpenAI SDK, or undefined for its default (api.openai.com). */
  baseURL: string | undefined;
  /** Effective model name. */
  model: string;
  /** Which provider the base URL points at. */
  provider: LlmProvider;
}

/** True when the base URL is Gemini's OpenAI-compatible endpoint. */
export function isGeminiBaseUrl(baseURL: string | undefined): boolean {
  if (!baseURL) return false;
  try {
    const url = new URL(baseURL);
    return (
      url.hostname === "generativelanguage.googleapis.com" &&
      url.pathname.startsWith("/v1beta/openai")
    );
  } catch {
    return false;
  }
}

/** Human-readable provider name for logs and error messages. */
export function providerLabel(provider: LlmProvider): string {
  if (provider === "gemini") return "Gemini";
  if (provider === "openai") return "OpenAI";
  return "LLM provider";
}

/**
 * Resolve the LLM config from env. Precedence for the key:
 * LLM_API_KEY > GEMINI_API_KEY > OPENAI_API_KEY. The model defaults
 * to the free Gemini model on Gemini's endpoint and to gpt-4o-mini
 * on OpenAI, so an existing OpenAI setup keeps working untouched.
 */
export function resolveLlmConfig(env: Record<string, string | undefined> = process.env): LlmConfig {
  const baseURL = env.LLM_BASE_URL?.trim() || undefined;
  const apiKey =
    env.LLM_API_KEY?.trim() || env.GEMINI_API_KEY?.trim() || env.OPENAI_API_KEY?.trim() || "";
  const provider: LlmProvider = !baseURL ? "openai" : isGeminiBaseUrl(baseURL) ? "gemini" : "custom";
  const model =
    env.LLM_MODEL?.trim() || (provider === "gemini" ? GEMINI_FREE_MODEL : OPENAI_DEFAULT_MODEL);
  return { apiKey, baseURL, model, provider };
}
