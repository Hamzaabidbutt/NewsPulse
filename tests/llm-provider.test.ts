/**
 * LLM provider tests: env-driven config resolution (Gemini free tier
 * via the OpenAI-compatible endpoint vs plain OpenAI), baseURL passing
 * to the OpenAI SDK client, and the 429 -> rate_limited path.
 *
 * The OpenAI SDK module is mocked so the baseURL wiring can be
 * asserted without a network call; generation itself is exercised
 * through the injected fake clients, exactly like phase4.test.ts.
 */
import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const { openaiCtorArgs } = vi.hoisted(() => ({ openaiCtorArgs: [] as unknown[] }));

vi.mock("openai", () => {
  class MockOpenAI {
    chat = {
      completions: {
        create: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  title: "Gemini test article headline here",
                  excerpt: "Test excerpt.",
                  content: "## What was announced\n\nBody text here.",
                }),
              },
            },
          ],
        }),
      },
    };
    constructor(opts: unknown) {
      openaiCtorArgs.push(opts);
    }
  }
  return { default: MockOpenAI };
});

import {
  resolveLlmConfig,
  isGeminiBaseUrl,
  providerLabel,
  GEMINI_OPENAI_COMPAT_BASE_URL,
  GEMINI_FREE_MODEL,
  OPENAI_DEFAULT_MODEL,
  DEFAULT_AI_MODEL,
} from "@/lib/generation/provider";
import { generateArticle, AI_NOT_CONFIGURED_MESSAGE } from "@/lib/generation/generate";
import type { GenerateInput } from "@/lib/generation/generate";
import { buildOutline } from "@/lib/generation/outline";
import type { FactNote } from "@/lib/generation/research";

const NOTES: FactNote[] = [
  {
    claim: "Example announced a test product on December 4, 2026, saying it is available now for developers.",
    sourceUrl: "https://example.com/test-product",
    publisher: "Example",
  },
];

function makeInput(model: string): GenerateInput {
  return {
    topicTitle: "Example announces a test product",
    keywords: ["Example", "test"],
    categoryName: "Technology",
    outline: buildOutline("product-launch", "Example announces a test product", NOTES),
    notes: NOTES,
    model,
  };
}

describe("resolveLlmConfig", () => {
  it("defaults to OpenAI with gpt-4o-mini when no LLM env is set", () => {
    const cfg = resolveLlmConfig({});
    expect(cfg.provider).toBe("openai");
    expect(cfg.baseURL).toBeUndefined();
    expect(cfg.model).toBe("gpt-4o-mini");
    expect(cfg.model).toBe(OPENAI_DEFAULT_MODEL);
    expect(cfg.apiKey).toBe("");
  });

  it("resolves the Gemini free-tier model when the base URL is Gemini's endpoint", () => {
    const cfg = resolveLlmConfig({
      LLM_BASE_URL: GEMINI_OPENAI_COMPAT_BASE_URL,
      LLM_API_KEY: "gemini-test-key",
    });
    expect(cfg.provider).toBe("gemini");
    expect(cfg.baseURL).toBe(GEMINI_OPENAI_COMPAT_BASE_URL);
    expect(cfg.model).toBe("gemini-3-flash-preview");
    expect(cfg.model).toBe(GEMINI_FREE_MODEL);
    expect(cfg.apiKey).toBe("gemini-test-key");
  });

  it("an explicit LLM_MODEL always wins over the provider default", () => {
    const cfg = resolveLlmConfig({
      LLM_BASE_URL: GEMINI_OPENAI_COMPAT_BASE_URL,
      LLM_MODEL: "gemini-2.5-flash-lite",
      LLM_API_KEY: "k",
    });
    expect(cfg.model).toBe("gemini-2.5-flash-lite");
    const openaiCfg = resolveLlmConfig({ LLM_MODEL: "gpt-4o", OPENAI_API_KEY: "k" });
    expect(openaiCfg.model).toBe("gpt-4o");
  });

  it("key precedence is LLM_API_KEY > GEMINI_API_KEY > OPENAI_API_KEY", () => {
    expect(
      resolveLlmConfig({ LLM_API_KEY: "llm", GEMINI_API_KEY: "gem", OPENAI_API_KEY: "oai" }).apiKey,
    ).toBe("llm");
    expect(resolveLlmConfig({ GEMINI_API_KEY: "gem", OPENAI_API_KEY: "oai" }).apiKey).toBe("gem");
    expect(resolveLlmConfig({ OPENAI_API_KEY: "oai" }).apiKey).toBe("oai");
  });

  it("a non-Gemini base URL is 'custom' and keeps the OpenAI model default", () => {
    const cfg = resolveLlmConfig({ LLM_BASE_URL: "https://example.com/v1", LLM_API_KEY: "k" });
    expect(cfg.provider).toBe("custom");
    expect(cfg.model).toBe("gpt-4o-mini");
  });

  it("the project default model is the free-tier Gemini model", () => {
    expect(DEFAULT_AI_MODEL).toBe("gemini-3-flash-preview");
  });
});

describe("isGeminiBaseUrl / providerLabel", () => {
  it("matches Gemini's endpoint with or without a trailing slash", () => {
    expect(isGeminiBaseUrl(GEMINI_OPENAI_COMPAT_BASE_URL)).toBe(true);
    expect(isGeminiBaseUrl("https://generativelanguage.googleapis.com/v1beta/openai")).toBe(true);
  });

  it("rejects other hosts, undefined, and garbage", () => {
    expect(isGeminiBaseUrl(undefined)).toBe(false);
    expect(isGeminiBaseUrl("https://api.openai.com/v1")).toBe(false);
    expect(isGeminiBaseUrl("not a url")).toBe(false);
    expect(isGeminiBaseUrl("https://generativelanguage.googleapis.com/v1beta/models")).toBe(false);
  });

  it("labels providers for logs and errors", () => {
    expect(providerLabel("gemini")).toBe("Gemini");
    expect(providerLabel("openai")).toBe("OpenAI");
    expect(providerLabel("custom")).toBe("LLM provider");
  });
});

describe("generateArticle provider wiring (mocked OpenAI SDK)", () => {
  const ENV_KEYS = ["LLM_BASE_URL", "LLM_MODEL", "LLM_API_KEY", "GEMINI_API_KEY", "OPENAI_API_KEY"];
  let saved: Record<string, string | undefined>;

  beforeEach(() => {
    saved = {};
    for (const k of ENV_KEYS) {
      saved[k] = process.env[k];
      delete process.env[k];
    }
    openaiCtorArgs.length = 0;
  });

  afterEach(() => {
    for (const k of ENV_KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
    openaiCtorArgs.length = 0;
  });

  it("passes baseURL to the client only when LLM_BASE_URL is set (Gemini)", async () => {
    process.env.LLM_BASE_URL = GEMINI_OPENAI_COMPAT_BASE_URL;
    process.env.LLM_API_KEY = "gemini-test-key";
    const result = await generateArticle(makeInput("gemini-3-flash-preview"));
    expect(result.ok).toBe(true);
    expect(openaiCtorArgs).toHaveLength(1);
    const opts = openaiCtorArgs[0] as Record<string, unknown>;
    expect(opts.baseURL).toBe(GEMINI_OPENAI_COMPAT_BASE_URL);
    expect(opts.apiKey).toBe("gemini-test-key");
  });

  it("passes no baseURL when LLM_BASE_URL is unset (plain OpenAI)", async () => {
    process.env.OPENAI_API_KEY = "sk-test";
    const result = await generateArticle(makeInput("gpt-4o-mini"));
    expect(result.ok).toBe(true);
    expect(openaiCtorArgs).toHaveLength(1);
    const opts = openaiCtorArgs[0] as Record<string, unknown>;
    expect("baseURL" in opts).toBe(false);
    expect(opts.apiKey).toBe("sk-test");
  });

  it("still returns ai_not_configured with no key and no injected client", async () => {
    const result = await generateArticle(makeInput("gemini-3-flash-preview"), { apiKey: "" });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("ai_not_configured");
      expect(result.message).toBe(AI_NOT_CONFIGURED_MESSAGE);
    }
    expect(openaiCtorArgs).toHaveLength(0);
  });

  it("returns rate_limited (not ai_error) when the provider 429s after retries", async () => {
    const rateLimitedClient = {
      chat: {
        completions: {
          create: async () => {
            const err = new Error("429 RESOURCE_EXHAUSTED: quota exceeded") as Error & {
              status: number;
            };
            err.status = 429;
            throw err;
          },
        },
      },
    };
    const result = await generateArticle(makeInput("gemini-3-flash-preview"), {
      client: rateLimitedClient as never,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("rate_limited");
      expect(result.message).toMatch(/rate limit/i);
      expect(result.message).toMatch(/retry later/i);
    }
  }, 15000);
});
