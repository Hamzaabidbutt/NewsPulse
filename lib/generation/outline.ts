/**
 * Intent classification + outline building for the generation pipeline,
 * following the Professional SEO Content Writer skill's
 * references/intent-classification.md.
 *
 * News topics get one of the skill's news intents; the outline is built
 * from the researched facts (each H2 maps to a real reader need and to
 * the facts that support it). A section with no supporting facts is
 * dropped — no filler sections, ever. Pure functions, fully tested.
 */
import type { FactNote } from "./research";

export type NewsIntent =
  | "breaking-news"
  | "tech-update"
  | "ai-development"
  | "finance"
  | "crypto"
  | "product-launch"
  | "government-announcement"
  | "explainer";

export interface IntentClassification {
  intent: NewsIntent;
  confidence: "high" | "medium" | "low";
  evidence: string[];
}

export interface OutlineSection {
  heading: string;
  /** The reader need this section answers. */
  need: string;
  /** FactNotes that support this section (claims only — never invented). */
  keyFacts: FactNote[];
}

export interface ArticleOutline {
  intent: NewsIntent;
  title: string;
  sections: OutlineSection[];
}

const INTENT_SIGNALS: { intent: NewsIntent; patterns: RegExp[]; label: string }[] = [
  {
    intent: "explainer",
    label: "explainer phrasing ('what is', 'how to', 'explained')",
    patterns: [/\bwhat is\b/i, /\bhow (to|does|do)\b/i, /\bexplained\b/i, /\bmeaning of\b/i, /\bwhy\b[^.]{0,40}\?/i],
  },
  {
    intent: "crypto",
    label: "crypto terms (bitcoin, ethereum, crypto, token, blockchain)",
    patterns: [/\bbitcoin\b/i, /\bethereum\b/i, /\bcryptocurrency\b/i, /\bcrypt\b/i, /\bblockchain\b/i, /\btoken\b/i, /\bcoin\b/i],
  },
  {
    intent: "finance",
    label: "finance terms (stock, market, inflation, interest rate, earnings)",
    patterns: [
      /\bstock market\b/i,
      /\bshares?\b/i,
      /\binflation\b/i,
      /\binterest rate\b/i,
      /\bearnings\b/i,
      /\bcentral bank\b/i,
      /\bGDP\b/i,
      /\bnasdaq\b/i,
      /\bS&P\b/i,
      /\btrade\b/i,
    ],
  },
  {
    intent: "government-announcement",
    label: "government terms (government, parliament, minister, bill, policy, court, election)",
    patterns: [
      /\bgovernment\b/i,
      /\bparliament\b/i,
      /\bminister\b/i,
      /\bprime minister\b/i,
      /\bpresident\b/i,
      /\bbill\b/i,
      /\bpolicy\b/i,
      /\bcourt\b/i,
      /\belection\b/i,
      /\bregulation\b/i,
    ],
  },
  {
    intent: "ai-development",
    label: "AI terms (AI, GPT, model, chatbot, OpenAI, machine learning)",
    patterns: [
      /\bopenai\b/i,
      /\bGPT-\d/i,
      /\bchatbot\b/i,
      /\bmachine learning\b/i,
      /\bAI model\b/i,
      /\bartificial intelligence\b/i,
      /\bLLM\b/i,
      /\bdeepseek\b/i,
      /\bAnthropic\b/i,
      /\bGemini\b/i,
    ],
  },
  {
    intent: "product-launch",
    label: "launch terms (launches, unveils, releases, announces new)",
    patterns: [/\blaunches\b/i, /\bunveils?\b/i, /\breleases\b/i, /\bannounces new\b/i, /\bdebuts\b/i, /\bpre-order\b/i],
  },
  {
    intent: "breaking-news",
    label: "breaking terms (breaking, earthquake, explosion, attack, dies, crash)",
    patterns: [
      /\bbreaking\b/i,
      /\bearthquake\b/i,
      /\bexplosion\b/i,
      /\battack\b/i,
      /\bcrash\b/i,
      /\bfire\b/i,
      /\bflood\b/i,
      /\bshooting\b/i,
      /\bdies\b/i,
      /\bkilled\b/i,
    ],
  },
];

/**
 * Classify a topic's intent from its title, keywords and researched
 * facts. First matching signal wins (order above = most specific first);
 * with no signal the topic is a plain "tech-update" at low confidence.
 */
export function classifyIntent(
  title: string,
  keywords: string[],
  notes: FactNote[],
): IntentClassification {
  const haystack = [title, ...keywords, ...notes.map((n) => n.claim)].join(" ");
  for (const signal of INTENT_SIGNALS) {
    if (signal.patterns.some((re) => re.test(haystack))) {
      return { intent: signal.intent, confidence: "high", evidence: [signal.label] };
    }
  }
  return {
    intent: "tech-update",
    confidence: "low",
    evidence: ["no specific intent signal in title, keywords or researched facts"],
  };
}

/** Section templates per intent: heading, reader need, fact-match keywords.
 * Keywords are deliberately specific (a note must actually be about the
 * section to land there); the first section is the catch-all for facts
 * that match no later section. */
const INTENT_SECTIONS: Record<NewsIntent, { heading: string; need: string; keywords: string[] }[]> = {
  "breaking-news": [
    { heading: "What happened", need: "The core event, in one clear answer", keywords: [] },
    { heading: "What we know so far", need: "Confirmed details and figures", keywords: ["confirmed", "reported", "according", "said", "announced", "killed", "injured", "missing"] },
    { heading: "What happens next", need: "What readers should watch for", keywords: ["next", "expected", "investigation", "rescue", "response", "will"] },
  ],
  "tech-update": [
    { heading: "What changed", need: "The update itself, stated plainly", keywords: [] },
    { heading: "Why it matters", need: "What the change means for readers", keywords: ["means", "impact", "matter", "change", "affect"] },
    { heading: "What happens next", need: "Rollout, availability and next steps", keywords: ["rollout", "available", "expected", "next", "update", "release"] },
  ],
  "ai-development": [
    { heading: "What was announced", need: "The model or feature, stated plainly", keywords: [] },
    { heading: "What it can do", need: "Capabilities and limits, from the sources", keywords: ["capability", "capabilities", "feature", "features", "perform", "benchmark", "faster", "reasoning", "speed", "test"] },
    { heading: "Why it matters", need: "What changes for developers and users", keywords: ["means", "impact", "matter", "industry", "market", "change"] },
    { heading: "What happens next", need: "Availability and what to watch", keywords: ["available", "rollout", "expected", "next", "coming", "launch"] },
  ],
  finance: [
    { heading: "What happened in the markets", need: "The move or decision, with figures", keywords: [] },
    { heading: "Why it moved", need: "The drivers behind the move", keywords: ["because", "driven", "amid", "concern", "growth", "after"] },
    { heading: "What it means for you", need: "Practical impact for readers", keywords: ["means", "investor", "consumer", "price", "cost", "rate", "impact"] },
    { heading: "What to watch next", need: "The next data or decision", keywords: ["next", "expected", "watch", "forecast", "decision"] },
  ],
  crypto: [
    { heading: "What happened to the price", need: "The move, with figures", keywords: [] },
    { heading: "Why it moved", need: "The drivers behind the move", keywords: ["because", "driven", "amid", "demand", "selling", "after"] },
    { heading: "What analysts are saying", need: "Sourced views, not invented ones", keywords: ["analyst", "expect", "predict", "according", "said"] },
    { heading: "What to watch next", need: "Levels and events that matter", keywords: ["next", "level", "support", "resistance", "expected"] },
  ],
  "product-launch": [
    { heading: "What was announced", need: "The product, stated plainly", keywords: [] },
    { heading: "Key features and specs", need: "What it does, from the sources", keywords: ["feature", "features", "spec", "display", "battery", "camera", "processor", "price"] },
    { heading: "Price and availability", need: "When and where readers can get it", keywords: ["price", "available", "release", "pre-order", "ship", "cost", "buy"] },
    { heading: "What it means", need: "How it compares and who it is for", keywords: ["means", "compare", "rival", "market", "competitor"] },
  ],
  "government-announcement": [
    { heading: "What was announced", need: "The decision or policy, stated plainly", keywords: [] },
    { heading: "What changes", need: "Who is affected and how", keywords: ["change", "affect", "require", "ban", "allow", "tax", "rule", "affects"] },
    { heading: "Reactions", need: "What officials and critics said", keywords: ["critic", "support", "oppose", "welcome", "warn", "said"] },
    { heading: "What happens next", need: "Dates, votes and next steps", keywords: ["next", "expected", "vote", "effective", "date", "parliament"] },
  ],
  explainer: [
    { heading: "What it is", need: "A plain definition first", keywords: [] },
    { heading: "How it works", need: "The mechanism, in plain language", keywords: ["work", "works", "process", "step", "function", "uses", "using"] },
    { heading: "Why it matters", need: "Why readers should care", keywords: ["means", "matter", "important", "impact", "benefit", "risk"] },
    { heading: "What to watch", need: "Open questions and next steps", keywords: ["next", "watch", "question", "future", "expected"] },
  ],
};

function keywordHits(claim: string, keywords: string[]): number {
  const lower = claim.toLowerCase();
  let hits = 0;
  for (const keyword of keywords) {
    if (new RegExp(`\\b${keyword}\\b`, "i").test(lower)) hits += 1;
  }
  return hits;
}

/**
 * Build an outline from the intent + researched facts. Each fact is
 * assigned to the section it matches best (most keyword hits); facts
 * matching nothing go to the first section. Sections with no facts are
 * dropped, so the outline never promises a section the research cannot
 * support. At least one section is always returned (all facts under the
 * first heading) when any facts exist.
 */
export function buildOutline(
  intent: NewsIntent,
  title: string,
  notes: FactNote[],
): ArticleOutline {
  const templates = INTENT_SECTIONS[intent];
  const sections: OutlineSection[] = templates.map((t) => ({ heading: t.heading, need: t.need, keyFacts: [] }));
  for (const note of notes) {
    let bestIdx = 0;
    let bestHits = 0;
    for (let i = 1; i < templates.length; i++) {
      const hits = keywordHits(note.claim, templates[i].keywords);
      if (hits > bestHits) {
        bestHits = hits;
        bestIdx = i;
      }
    }
    sections[bestIdx].keyFacts.push(note);
  }
  const kept = sections.filter((s) => s.keyFacts.length > 0);
  return { intent, title, sections: kept };
}

/** Render the outline as the Markdown block handed to the writer model. */
export function outlineToPrompt(outline: ArticleOutline): string {
  const lines = [`Topic: ${outline.title}`, `Intent: ${outline.intent}`, "", "Outline:"];
  for (const section of outline.sections) {
    lines.push(`## ${section.heading} — ${section.need}`);
    for (const fact of section.keyFacts) {
      lines.push(`- ${fact.claim} [Source: ${fact.publisher}](${fact.sourceUrl})`);
    }
  }
  return lines.join("\n");
}
