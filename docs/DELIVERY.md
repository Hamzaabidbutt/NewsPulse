# NewsPulse — Phase 1 Delivery

Automated News Publishing Platform ("NewsPulse") — foundation + public
frontend. Version **0.1.0-phase1**, delivered 2026-12-03.

## What was built

- **Next.js 16.5.0** App Router + TypeScript + Tailwind CSS 4, with
  shadcn-style UI components (`button`, `badge`, `card`, `input`, `label`,
  `skeleton`) built on Radix + class-variance-authority.
- **MongoDB Atlas (Mongoose) + NextAuth v4 credentials auth**, database
  name `news`. `User` model (admin | editor), `/login`, `proxy.ts` guarding
  `/admin*` (the admin UI itself is Phase 2 — the guard exists now).
- **Public news frontend** (brand NewsPulse): homepage with breaking-news
  ticker, hero featured article, trending, latest grid, popular stories,
  category sections, most-read, newsletter signup and footer; category
  pages with pagination; article pages with SEO metadata, table of
  contents, reading time, author block, sources list, related articles,
  share links, breadcrumbs and Article/NewsArticle + BreadcrumbList JSON-LD.
- **SEO files**: dynamic `sitemap.xml`, Google News sitemap
  (`/news-sitemap.xml`, last 2 days), `robots.txt`, RSS feed (`/rss.xml`).
- **Newsletter**: `NewsletterSubscriber` model + `POST /api/newsletter`
  (zod validation, dedupe by email).
- **Helpers + unit tests** (vitest): slugify, reading-time estimator, TOC
  extractor (H2/H3), JSON-LD builders, sitemap entry builder, a small safe
  Markdown renderer, and the 12-category constant.
- **Seed scripts**: `seed:categories` (idempotent, creates only the 12
  categories) and `seed:admin` (refuses if an admin already exists).

## Stack + rationale

| Choice | Why |
| --- | --- |
| Next.js 16 App Router | Proven in WOC (same versions); server components for DB-driven pages |
| MongoDB Atlas + Mongoose | **Atlas is the only database for this project** — Atlas is already connected, no Supabase/Postgres credentials exist, and the WOC patterns (cached connection, `dbName` in one place) transfer directly |
| NextAuth v4 credentials + bcryptjs | Same as WOC; JWT sessions, role carried in the token |
| Tailwind 4 + Radix/shadcn-style | Same component system as WOC |
| Vitest | Unit tests for the SEO/markdown helpers |

**Database decision (locked):** the site stays on MongoDB Atlas ONLY,
database `news`. There is no Postgres/Supabase migration path in this
project, and no migration documentation is included.

## Honesty rules (from the SEO skill)

- Empty states render honestly ("No articles published yet") — no fake
  articles, authors, dates, or traffic numbers anywhere in the repo.
- `viewCount` starts at 0 and only grows from real article reads.
- Article JSON-LD only claims what the article actually has (no image
  field when there is no image; no fabricated sources).
- Article bodies are Markdown rendered by a small safe renderer; raw HTML
  in content is escaped, never executed.

## Decisions log

| Decision | Rationale |
| --- | --- |
| `cacheComponents` NOT enabled in `next.config.ts` | Avoids the WOC prerender bug class; DB-reading pages must stay dynamic |
| All public pages `export const dynamic = "force-dynamic"` | Pages read MongoDB at request time; never prerendered with stale data |
| `@types/node` upgraded to `^24` (WOC pins `^20`) | vitest 5.1.2 requires `@types/node ^22 \|\| >=24`; Node 24 is the runtime, so types 24 is correct |
| Login redirects to `/` after sign-in | `/admin` UI is Phase 2; the proxy guard already exists |
| No auth rate limiting in Phase 1 | WOC's rate limiter was not carried over; add it in Phase 2 with the admin UI |
| Newsletter duplicate = success | "Already subscribed" is an honest 200, not an error |
| Featured image renders gracefully when absent | Openverse images land in a later phase; the page says so instead of faking one |

## Environment variables

| Variable | Required | Notes |
| --- | --- | --- |
| `MONGODB_URI` | Yes | Atlas URI (production) or `mongodb://localhost:27017/news` (local dev) |
| `NEXTAUTH_SECRET` | Yes | Generate: `openssl rand -base64 32` |
| `NEXTAUTH_URL` | Yes | `http://localhost:3000` locally; production URL on deploy |
| `NEXT_PUBLIC_APP_URL` | No | Public base URL for canonical/OG/sitemap; defaults to `http://localhost:3000` |

See `.env.example` for placeholders. Never commit `.env.local`.

## How to run locally

```bash
# 1. Start local MongoDB (cached binary; Atlas is deploy-time only)
~/.cache/mongodb-binaries/mongod-x64-ubuntu-8.2.6 \
  --dbpath ./.local-mongo --bind_ip 127.0.0.1 --port 27017 --fork \
  --logpath ./logs/mongod.log

# 2. Install + seed categories
npm install
npm run seed:categories

# 3. Create the first admin (optional, for Phase 2 admin UI)
ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD='...' npm run seed:admin

# 4. Dev / build / test / lint
npm run dev        # http://localhost:3000
npm run build      # builds with a 4 GB heap (default 2 GB OOMs)
npm test
npm run lint
```

## What Phase 2 needs to know

- The admin UI (`/admin*`) is guarded but does not exist yet; after
  sign-in users land on `/`.
- `Article` model fields ready for the pipeline: `status` (draft/published),
  `isFeatured`, `isBreaking`, `featuredImageUrl`/`featuredImageAlt`/
  `featuredImageCredit` (Openverse), `sources[]`, `tags[]`, `seoTitle`/
  `seoDescription`.
- `openai` is installed (mirroring WOC) but unused in Phase 1 — the
  article-generation pipeline can use it in Phase 2.
- No articles exist in the DB yet; the homepage/category/article pages all
  show honest empty states until the pipeline publishes the first one.
- Local mongod data lives in `.local-mongo/` (gitignored); Atlas is the
  deploy-time database — this VM cannot reach Atlas (DNS/TLS blocked).

---

# Phase 2 Delivery — Admin dashboard + automation models

Version **0.2.0-phase2**, delivered 2026-12-03. Extends Phase 1; nothing
from Phase 1 was removed or duplicated.

## What was built

- **10 new Mongoose models** (`models/`): `Author`, `Tag`, `TrendingTopic`,
  `ResearchSource`, `ArticleReference`, `PublishingQueue`, `ScheduledJob`,
  `AutomationSettings` (singleton), `GenerationLog`, `PublishingHistory`.
  `Article` was extended, not recreated: status now
  `draft | scheduled | published`, `tags` are `Tag` refs (Phase 1's
  `string[]` — the public frontend never rendered tags), plus `author`,
  `topic`, `generationLog` refs, `qualityScore`, `scheduledFor`,
  `references` (`ArticleReference` refs) and an `seo` block
  (`title/description/slug` mirror the top-level fields;
  `keywords/ogImage/canonical` are new).
- **Admin dashboard** (`/admin`, behind the existing proxy guard):
  overview (counts, today's progress vs daily target, automation status,
  recent activity from `PublishingHistory`), `/admin/topics` (score list,
  approve/reject, manual add with dedupe warning, status/category filters),
  `/admin/articles` (status filter + search, create/edit with Markdown,
  category, tags, SEO fields, featured image URL + alt + credit,
  references, preview rendering the public template, publish now,
  schedule, delete with confirm), `/admin/settings` (all
  `AutomationSettings` fields, prominent pause switch), `/admin/analytics`
  (articles by category, daily activity last 30 days, top articles by
  real `viewCount`).
- **API routes** (`/api/admin/*`): `overview`, `topics` (+ `[id]`),
  `articles` (+ `[id]`, `[id]/publish`, `[id]/schedule`), `settings`,
  `analytics`, `history`, `queue`. Every route requires a session;
  mutating routes require the right capability (see role matrix) and
  are zod-validated. Every article mutation writes a `PublishingHistory`
  row. Scheduling creates/updates the single `PublishingQueue` row per
  article; publishing marks the source topic `used` when it was approved.
- **Rate limiting** (`lib/rate-limit.ts`): in-memory fixed windows —
  10 sign-in attempts / 15 min / IP on `POST /api/auth/*`, 60 mutating
  admin calls / min / user. Single-instance only; move to Redis/Upstash
  for multi-instance deploys.
- **Seeds**: `seed:defaults` creates the transparent "NewsPulse AI Desk"
  author + default `AutomationSettings` (idempotent; verified by running
  it twice). `seed:admin` verified still working (creates the first
  admin; refuses when one exists). Login now redirects to `/admin`.
- **Tests**: 47 total (25 Phase 1 + 22 Phase 2), all passing — model
  validation (author-bio AI-transparency validator, settings defaults,
  unique indexes), role matrix, status transitions, rate limiter,
  settings/topic zod validation, and live-DB uniqueness of `dedupeKey` /
  `idempotencyKey` plus the settings singleton (tests connect to local
  mongod when reachable, otherwise skip the DB block).

## Role matrix

| Capability | admin | editor |
| --- | --- | --- |
| articles.manage (create/edit/publish/schedule/delete) | ✅ | ✅ |
| topics.manage (approve/reject/add) | ✅ | ✅ |
| analytics.view (overview + analytics + history) | ✅ | ✅ |
| settings.manage (automation settings) | ✅ | ❌ (API 403; UI shows an access-denied card) |
| users.manage | ✅ | ❌ |

## Settings defaults (`AutomationSettings` singleton)

`dailyTarget` 5 · `researchCron` `0 6 * * *` · `publishCron`
`0 8,12,16 * * *` · `geography` Global · `language` en · `aiModel`
`gemini-3-flash-preview` (Google Gemini free tier — see Phase 9) ·
`minQualityScore` 70 · `autoPublish` **false** ·
`manualApproval` **true** · `isPaused` **false**. Safe by default:
nothing publishes without a human approving until Adam enables
auto-publish.

## Honest-limits note (Phase 2)

- **Google Search Console is NOT connected.** The analytics page and
  API say so plainly with setup instructions and show zero search
  numbers — no impressions, clicks, or indexing data is invented.
- **No articles, topics, or traffic exist yet.** All dashboard counts
  are real DB counts; empty states say so. `viewCount` still starts at
  0 and only grows from real reads.
- **Authors are transparent.** The only seeded author is "NewsPulse AI
  Desk" and the `Author` schema rejects any bio that doesn't state
  AI assistance. No fake human authors, no invented credentials.
- **Scheduling is a queue row, not a runner.** `PublishingQueue` and
  `ScheduledJob` exist and are written by the schedule API, but no
  background worker picks them up yet — that is Phase 3 (cron/runner).
  A scheduled article does NOT go live by itself today.
- **Dedupe is best-effort at the API layer** (exact `dedupeKey` unique
  index + similar-title warning); near-duplicate stories with different
  wording are still a human call.
- **Rate limiting is in-memory per process** — it does not survive a
  restart and does not span instances.

## Smoke test (local, 2026-12-03)

Dev server + local mongod; admin `admin@example.com`, editor
`editor@example.com` (local test accounts only). **29/29 checks passed**:
all 5 admin pages 200 as admin; unauthenticated `/admin` → 307,
`/api/admin/*` → 401; topic create 201 → approve 200 → duplicate 409;
article draft 201 → edit/preview 200 → publish 200 → public
`/news/smoke-test-article-ai-chips` 200 → delete 200 → public 404;
editor settings page shows denied card, `PUT /api/admin/settings` →
403; admin `PUT` → 200. Schedule flow checked separately: schedule
→ 200 (status `scheduled`, queue row `queued`), past date → 400.
Smoke articles/topics were deleted afterwards; the 6 audit rows remain
by design. Local mongod died once mid-session (PID 12791, cause
unknown) and was restarted; the DB uniqueness tests had silently
skipped while it was down, which is why they now `syncIndexes()` in
`beforeAll`.

## What Phase 3 needs to know

- The generation pipeline is still unwritten: `openai` is installed but
  unused; `TrendingTopic` → `ResearchSource` → `GenerationLog` →
  `Article` → `PublishingQueue`/`ScheduledJob` is the intended flow, and
  the models + queue/schedule APIs already exist for it.
- A background runner (cron) must consume `PublishingQueue` (due items)
  and `ScheduledJob` (pending, by `idempotencyKey`) — until then,
  scheduled articles never auto-publish.
- GSC connection (OAuth + Search Console API) is the remaining analytics
  step; the honest "not connected" state is the placeholder.
- `Article.tags` changed type (string[] → Tag refs) in Phase 2; the
  public article page still doesn't render tags — add tag rendering
  there if tags should be visible.
- Local test accounts exist in the local `news` DB only
  (`admin@example.com` admin, `editor@example.com` editor); production
  needs its own admin via `seed:admin`.


---

# Phase 3 Delivery — Trends engine + research

Version **0.3.0-phase3**, delivered 2026-12-03. Extends Phases 1–2;
nothing from them was removed or duplicated.

## What was built

- **Provider abstraction** (`lib/trends/providers.ts`): `TrendProvider`
  interface (`{ name, discover(opts) => RawTopic[] }`) + registry
  (`getTrendProvider`). `GoogleNewsRssProvider` is primary — reads the
  public Google News RSS top-stories feed and per-query search feeds
  with an honest bot UA and a 15 s fetch timeout; RSS is parsed by a
  small hand-rolled parser (no new dependency) that handles CDATA,
  `<source>` publisher tags, entities, and skips items with no title
  or link. `RssFeedProvider` covers arbitrary RSS 2.0 feeds.
  `SerpApiTrendsProvider` is a STUB ONLY: it throws a clear
  `ProviderNotConfiguredError` when `SERPAPI_KEY` is absent (and
  `ProviderNotImplementedError` when it is set but no client exists) —
  it never returns fake trend data. `PytrendsProvider` is a documented
  non-implementation (Python-only library; this codebase is TypeScript;
  see "Honest limits").
- **Discovery** (`lib/trends/discover.ts`): for each of the 12
  categories a Google News RSS search with a category-mapped query,
  plus the top-stories feed once (items auto-categorised by keyword,
  fallback `world-news`; short keywords like "ai" match on word
  boundaries only). Titles are normalised (publisher suffix stripped,
  case/punctuation collapsed); `dedupeKey` is
  `slug(normalised title)::categorySlug::djb2-hash` (stable, tested).
  Stories are grouped by exact normalised title, then merged by
  token-Jaccard >= 0.8. Already-stored stories are skipped by exact
  `dedupeKey` or by Jaccard >= 0.8 against any live
  `discovered`/`approved` topic — the check is GLOBAL across
  categories, because the same story can surface in two category
  feeds (see "Bug found live"). At most 5 new topics per category per
  run, best score first. Paused automation refuses the run.
- **Scoring** (`lib/trends/score.ts`, pure functions + tests): 0–100
  weighted sum — interest 25% (distinct publishers covering the
  story), momentum 20% (share of coverage in the last 6h + growth vs
  a previous pass, neutral when there is no previous pass),
  freshness 15% (linear decay, 100 fresh → 5 at ~76h), intent 20%
  (news-intent keywords vs evergreen markers), competition 10% (room
  for an original angle; falls per high-credibility publisher),
  sources 10% (high-credibility source count). Threshold is
  `AutomationSettings.minTopicScore` (new field, default **40**;
  below it a topic is dropped with a log line and never stored).
  Existing settings docs without the field get 40 via `?? 40`.
- **Research** (`lib/trends/research.ts`): one `ResearchSource` row
  per distinct URL in a story group, snippet from the RSS description
  only, credibility by a documented allowlist (wire/legacy outlets =
  high; free-hosted blogs and aggregator names = low; everything else
  = medium, the honest default). Article-page enrichment fetches the
  top 3 sources (highest credibility first) and replaces the snippet
  only with a longer *actually fetched* paragraph snippet; failures
  are tolerated and logged, never fatal, never fabricated.
- **Runners + API**: `npm run trends:discover`
  (`scripts/discover-trends.ts`, `--categories a,b`, `--no-enrich`),
  `POST /api/admin/trends/discover` (admin/editor via `topics.manage`,
  rate-limited, returns the run summary), and `GET /api/admin/topics`
  now includes each topic's `sources[]` (additive — the Phase 2 admin
  UI reads the DB directly and is untouched).

## Live verification (2026-12-03, real Google News RSS)

Local mongod + local `news` DB (0 topics before). `news.google.com`
reachable (HTTP 200, ~1 s). Three runs, all 13 feeds fetched, **0
feed errors**:

| Run | Candidates | Created | Duplicates skipped | Near-dup skipped | Below threshold | Sources |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 135 | 60 (5/category cap) | 0 | 0 | 0 | 60 |
| 2 | ~134 | 53 | 53 | 0 | 11 | 53 |
| 3 | ~131 | 22 | 92 | 7 | 10 | 22 |

Final DB state: **129 topics** (all `discovered`), **129 sources**,
0 duplicate `dedupeKey`s, 0 cross-category duplicate groups, score
range 40–60 (avg 52.5), credibility 52 high / 61 medium / 0 low.
Unauthenticated `POST /api/admin/trends/discover` and
`GET /api/admin/topics` both return 401. Run 2 took 68 s, run 3 took
~10 s (after the enrichment skip below).

## Bug found live (and fixed)

**Cross-category duplicates.** Runs 1–2 stored the same story twice
in different categories (5 groups, 6 surplus rows — e.g. the cortisol
story under both `science` and `health`): the `dedupeKey` carries the
category slug, and the near-duplicate check only compared within one
category. Fixed by making the live-title check global across
categories; the 6 surplus rows (+ their sources) were deleted, keeping
the earliest-created copy. A regression test now covers it (same story
in two stub feeds → exactly 1 topic). Run 3 proves the fix: 7
near-duplicates skipped, 0 new cross-category groups.

## Honest limits (Phase 3)

- **Google News RSS is NOT the Google Trends API.** No official
  Trends API exists; this feed carries no search-volume numbers, so
  "interest" is coverage-based (distinct publishers), never demand.
- **One item per story per feed.** A category search feed returns
  ~10 distinct stories, not multi-publisher coverage of one story, so
  most groups have 1 publisher (interest 20) and scores cluster
  40–60. The threshold 40 therefore rarely filters fresh stories —
  a fresh single-source story scores ~57. If the review queue is too
  noisy, raise `minTopicScore` (Phase 4 should expose it in the
  settings UI; it exists in the model + API but not the form yet).
- **Article enrichment does not work for Google News links.** The RSS
  `<link>` is a `news.google.com/rss/articles/...` redirect; fetching
  it server-side returns Google's JavaScript interstitial page (no
  article paragraphs, no publisher URL in the HTML — verified by
  fetching one and inspecting it). Enrichment of those links is now
  SKIPPED (counted as `enrichmentSkipped`, RSS snippet kept) instead
  of 60 pointless fetches per run. Direct publisher URLs (e.g. from
  `RssFeedProvider`) are still enriched. Real article text arrives in
  Phase 4's generation step, which fetches publisher pages directly.
- **SerpApi / pytrends are not wired.** SerpApi needs `SERPAPI_KEY`
  + a real client; pytrends would need a Python sidecar and is
  rate-limited by Google in practice. If real search-volume trends
  are ever needed, SerpApi is the honest route.
- **Top-stories categorisation is keyword heuristics** (first match
  wins, fallback `world-news`) — a story can land in a plausible but
  wrong category; the human approve step is the backstop.
- **Discovery does not publish anything.** Topics land as
  `discovered` for human approval; the generation pipeline is Phase 4.

## Tests

64 total (47 Phase 1–2 + 17 Phase 3), all passing: RSS fixture
parsing, dedupeKey stability, Jaccard threshold cases, scoring math
(known inputs → expected ranges, incl. the below-threshold evergreen
case), credibility tiers, SerpApi not-configured behaviour, article
snippet extraction + failure tolerance, and DB idempotency (two stub
runs → same topic count, zero duplicates on run 2; cross-category
regression). `npm run build` green, `npm run lint` clean (0 errors,
0 warnings).

## What Phase 4 needs to know

- Topics are waiting in `discovered` status (129 live rows) with
  `scoreBreakdown` + `ResearchSource` rows attached; `GET
  /api/admin/topics` returns them with `sources[]`.
- Generation should fetch publisher article pages directly (NOT the
  Google News redirect links) for real article text.
- Consider exposing `minTopicScore` in `/admin/settings` (model + API
  already support it) and re-checking the 40 threshold against queue
  noise — most fresh single-source stories score 52–60.
- `discoverTrends()` accepts an injectable provider/settings for
  tests; `POST /api/admin/trends/discover` is the admin trigger.
  No cron/scheduler consumes discovery yet — a scheduled job still
  needs wiring (Phase 2's `ScheduledJob`/`PublishingQueue` note
  still applies).

---

# Phase 4 Delivery — Generation pipeline + QA gate

Version **0.4.0-phase4**, delivered 2026-12-03. Extends Phases 1–3;
nothing from them was removed or duplicated.

## What was built

- **Research fetch** (`lib/generation/research.ts`): given a topic, reads
  its `ResearchSource` rows and fetches the top 5 publisher pages
  directly (highest credibility first) with a 10 s timeout and a
  browser UA. Google News redirect links are skipped without fetching
  (Phase 3 proved they return Google's JS interstitial). A small
  hand-rolled extractor drops script/style/nav/header/footer/aside and
  keeps substantial `<p>` paragraphs; each sentence (40–500 chars)
  becomes a structured `FactNote` (`claim + sourceUrl + publisher`)
  attached to the `GenerationLog`. Failures are tolerated and logged.
  Fewer than 2 successfully fetched sources = research insufficient:
  the run stops honestly and the topic stays queued.
- **Intent + outline** (`lib/generation/outline.ts`, pure functions):
  classifies each topic into breaking-news / tech-update / ai-development
  / finance / crypto / product-launch / government-announcement /
  explainer from title, keywords and researched facts, then builds an
  outline where each H2 maps to a real reader need and to the facts
  that support it (best keyword-match assignment). Sections with no
  supporting facts are dropped — no filler sections.
- **Generation** (`lib/generation/generate.ts` + `lib/generation/provider.ts`): OpenAI-compatible chat completions
  (`openai` ^7.69.0, model from `AutomationSettings.aiModel`, default
  `gemini-3-flash-preview`, provider from env — Gemini free tier by
  default, plain OpenAI when no `LLM_BASE_URL` is set; key from
  `LLM_API_KEY` / `GEMINI_API_KEY` / `OPENAI_API_KEY`, see Phase 9). The system prompt
  encodes the SEO skill's editorial standards: answer first, inverted
  pyramid, short paragraphs, verified figures only from the supplied
  facts, inline Markdown citations to those sources only, never
  fabricate quotes/stats/events/sources, never claim a human wrote it,
  never invent first-hand experience. The model returns JSON
  `{title, excerpt, content}`. **No key = typed `ai_not_configured`
  result: no article text is ever generated as a placeholder.**
- **SEO metadata** (`lib/generation/seo.ts`): SEO title (≤ 60 chars,
  truncated at a word boundary), meta description (≤ 160), slug,
  primary + secondary keywords, related entities (capitalised phrases
  from the content), OG/Twitter metadata, and NewsArticle +
  BreadcrumbList JSON-LD that only states what the article has (no
  image field when there is no image). `validateGenerationSeo()`
  enforces the limits.
- **Images** (`lib/generation/images.ts`): Openverse API
  (`api.openverse.org/v1/images/`, CC-licensed, **no key needed**).
  Only accepted CC licences (BY, BY-SA, BY-NC, BY-NC-SA, BY-ND,
  BY-NC-ND, CC0, PDM) are used; a result must be relevant to the topic
  (keyword overlap with its title) and its file must answer HEAD/GET
  200. Creator + licence + attribution are stored in
  `Article.featuredImageCredit`. Nothing relevant = featured image
  left empty with an honest "no image found" note — never an unrelated
  stock photo or a misleading image.
- **QA** (`lib/generation/qa.ts`): 9 automated checks, each pass/fail +
  detail, aggregated into a 0–100 `qualityScore` (weights below).
  Factual consistency (every number/date/quote in the article must
  appear in the research notes; an unmatched quote is blocking),
  source credibility (any low-tier cited source = blocking fail),
  duplicate (Jaccard similarity vs published articles; ≥ 0.80 =
  blocking), grammar (thin content < 150 words, placeholder text like
  lorem/TODO = blocking, long sentences, repeated words, banned AI
  openers), broken links (HEAD each external URL; 404/410 fail,
  timeouts/403s are warnings), SEO completeness, heading structure
  (exactly one H1 — the title; H2s present; no skipped levels; no
  empty headings), image availability, references (min 2). Checks with
  no data to judge (e.g. factual consistency for a manual article with
  no research notes) are SKIPPED and the remaining weights renormalised.
- **Quality gate (enforced in code, not just UI):** `qualityGateAllows()`
  refuses publication when the score is below
  `AutomationSettings.minQualityScore` (default 70) or any blocking
  check fails. The gate runs in BOTH publish paths —
  `POST /api/admin/articles/[id]/publish` AND `PATCH
  /api/admin/articles/[id]` with `status: "published"` (the PATCH route
  was a second, ungated publish path before Phase 4). A refused publish
  returns **422 `quality_gate_failed`** with the score, the minimum and
  every check's detail; the article stays a draft and the computed score
  is stored on it. `POST /api/admin/articles/[id]/publish` and the
  pipeline also refuse auto-publish when the gate fails.
- **Pipeline** (`lib/generation/pipeline.ts`): `runGeneration(topicId,
  {triggeredBy})` — research → outline → generate → image → SEO → QA →
  save. Default outcome is a DRAFT; it becomes PUBLISHED only when
  `autoPublish` is true AND `manualApproval` is false AND the QA gate
  passes (default settings mean draft). Every run writes a
  `GenerationLog` (research summary, intent, image note, QA checks,
  gate verdict, duration) and, when published, a `PublishingQueue` row
  and marks the topic `used`. **Idempotent per topic:** a second run
  reuses/updates the existing draft — enforced by the lookup and by a
  new partial unique index on `Article {topic, status: "draft"}`.
  A topic that already has a published article is never re-generated
  into a duplicate.
- **API + admin UI**: `POST /api/admin/articles/generate` (admin/editor,
  zod `{topicId}`, rate-limited) returns an explicit `code` —
  `success` / `ai_not_configured` / `research_insufficient` / `failed` /
  `already_published` — with `generationLogId`, `articleId`,
  `qualityScore` and an honest `note`. `GET
  /api/admin/articles/generate/[id]/status` returns a GenerationLog +
  its article. `/admin/topics` rows now have a **Generate** button
  (discovered/approved topics) showing the latest run's status, QA
  score and a link to the generated draft; the `ai_not_configured`
  message is shown as-is, not as a generic error.
- **Tests**: 94 total (64 Phase 1–3 + 30 Phase 4), all passing —
  extractor fixtures, research-insufficient cases, intent
  classification (8 cases), outline fact coverage, SEO truncation +
  validation, Openverse stub picking + empty-result honesty, QA pass
  and fail cases per check, gate enforcement, `ai_not_configured`
  (no article created), stubbed-OpenAI parsing, and pipeline
  idempotency against the local DB (two runs → one draft article).
  `npm run build` green, `npm run lint` clean.

## QA weights (sum 100)

| Check | Weight |
| --- | --- |
| Factual consistency | 20 |
| Source credibility | 10 |
| Duplicate | 10 |
| Grammar basics | 10 |
| Broken links | 10 |
| SEO metadata completeness | 15 |
| Heading structure | 10 |
| Image availability | 5 |
| References present (min 2) | 10 |

## Skill mapping (professional-seo-content-writer)

Research → `research.ts` (publisher pages instead of the skill's SERP
script; the brief's facts become `FactNote`s) → intent classification
(`outline.ts`, the skill's 8 news intents) → outline from facts →
writing per `editorial-standards.md` (encoded in the generation system
prompt) → visuals per `visuals.md` (Openverse CC photos instead of AI
generation — the pipeline must never present an AI image as a real
photo of a real place/person; a 768×401 thumbnail is NOT rendered by
the pipeline, see limits) → SEO + structured data per `seo-qa.md` →
QA checklist per `seo-qa.md` (`qa.ts`). The skill's "don't mention
that the content was written by AI" rule is honoured in the article
body; transparency lives in the byline ("NewsPulse AI Desk", bio
states AI assistance) instead.

## Live verification (2026-12-03, local dev server + local mongod)

All against the real running app with a throwaway local admin
(created for verification, deleted afterwards); all verification
articles, logs and added sources were deleted afterwards, leaving the
129 discovered topics untouched except one topic's original Google
News source row.

| Check | Result |
| --- | --- |
| `OPENAI_API_KEY` absent (`.env.local` checked — no key) | Confirmed |
| `POST /api/admin/articles/generate` on a real topic whose only source was a Google News redirect | `research_insufficient`, no article (topic stays queued) |
| Same topic after adding 2 real, fetch-verified publisher sources (Maritime Executive + New Jersey Globe, both HTTP 200) | `ai_not_configured`, `articleId: null`, intent correctly classified `government-announcement`; the status endpoint showed real fetched claims in the log |
| Weak draft via admin API (13 words, H1 in body, no H2s, no references, SEO title 61 chars) → publish | **422 `quality_gate_failed`, score 40 < 70**; article stayed `draft` with `qualityScore: 40` |
| Well-formed draft (real story, 3 H2s, 2 real references/sources, SEO in limits) → publish | **200, status `published`, qualityScore 97**; public `/news/...` page 200 |
| Openverse live query `russian diesel tanker ship` | 3 results, licences by-sa (e.g. "Barbados - Oil Tanker in Harbor" by roger4336); `artificial intelligence` also returned 3 (by / by-sa / cc0) |

## ⚠️ #1 remaining manual step: add a Gemini API key (FREE tier)

Generation is fully built but **cannot generate a single article until
an LLM API key is added** — by design, nothing fake is generated
in its place. The default provider is now Google Gemini's **free
tier** — no card, no billing.

1. Create a free key at https://aistudio.google.com/api-keys (Google
   account only; no billing needed).
2. Add these Vercel production env vars (and to `.env.local`, never commit):
   `LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai/`
   `LLM_MODEL=gemini-3-flash-preview`
   `LLM_API_KEY=<your-gemini-api-key>`
   (`LLM_MODEL` defaults to `gemini-3-flash-preview` on Gemini's endpoint,
   so setting it is optional; `GEMINI_API_KEY` is also accepted as the key.)
3. Update the stored AI model in `/admin/settings` to
   `gemini-3-flash-preview` if it still says `gpt-4o-mini` (the setting
   was seeded before the free-tier switch; new installs already default
   to the Gemini model).
4. Redeploy so the new env vars are picked up.
5. In `/admin/topics`, approve a topic and click **Generate**. The
   article lands as a draft (default settings) for human review; it
   publishes automatically only if Adam enables `autoPublish` AND
   disables `manualApproval` in `/admin/settings`.
6. Cost note: $0 — one chat-completion call per generation (~3,000 max
   output tokens) on the free tier, plus the research/image fetches,
   which are free. Free-tier quotas are per model (RPM/RPD, not
   guaranteed — exact numbers live in AI Studio); a 429 is retried with
   backoff and logged as `rate_limited`. Free-tier note: Google may use
   submitted content to improve its products (the admin settings page
   says so). To use OpenAI instead, leave `LLM_BASE_URL` unset and set
   `OPENAI_API_KEY` — the model then defaults to `gpt-4o-mini`.

## Honest limits (Phase 4)

- **No key, no articles.** Until an LLM key is set (`LLM_API_KEY` for
  the Gemini free tier, or `OPENAI_API_KEY`), the Generate
  button always answers `ai_not_configured`. This is the intended
  state, not a bug.
- **Research is only as good as the sources.** All 129 discovered
  topics currently carry exactly ONE source each, and every one is a
  Google News redirect link — so generation of any of them stops at
  `research_insufficient` until real publisher URLs are attached to
  the topic (Phase 3's discovery never stored direct publisher URLs).
  Phase 5 should store direct publisher URLs at discovery time, or
  the research step needs a redirect resolver.
- **No 768×401 thumbnail is rendered.** The skill calls for one per
  article; the pipeline uses an Openverse photo as the featured/OG
  image instead. Rendering a typeset thumbnail needs the skill's
  thumbnail renderer wired in (Phase 5).
- **Factual-consistency is a string-match check, not understanding.**
  A figure rephrased by the model ("twenty percent" vs "20%") is
  flagged for human review rather than auto-failed; the human approve
  step remains the backstop. The check is skipped entirely for manual
  articles (no research notes exist for them).
- **Broken-link checks tolerate bot protection.** A 403/429/timeout is
  a warning, not a failure — some publishers block HEAD requests from
  servers. A 404/410 is a real failure.
- **Openverse relevance is keyword overlap on the photo title.**
  A generic tanker photo can pass for a tanker story; a human should
  glance at the featured image before publishing. No image is ever
  used when nothing relevant is found.
- **Long generation runs.** A generate call fetches up to 5 publisher
  pages + Openverse + one OpenAI call; it can take 10–60 s. The admin
  button shows a busy state, but there is no background job yet — the
  request must stay open (Phase 5: run it via `ScheduledJob`).
- **The pipeline never touches the live site's tool or settings.**
  It only writes drafts (or publishes when explicitly configured to).

## What Phase 5 needs to know

- Add the Gemini free-tier key first (see above) — everything else is ready.
- Discovery should store direct publisher URLs per topic (all 129
  current sources are Google News redirects; generation cannot use
  them). A redirect resolver or a second discovery pass would unblock
  the whole queue at once.
- Run generation as a background `ScheduledJob` (the API call is
  synchronous and slow) and expose `minTopicScore` in
  `/admin/settings` (model + API already support it).
- Consider the skill's 768×401 thumbnail renderer for generated
  articles, and a human review queue showing QA check details before
  publish (the data is already in `GenerationLog.checks`).
- `runGeneration()` accepts injectable `fetchFn` / `imageFetchFn` /
  `generateFn` — tests use them; a Phase 5 worker can reuse them.


---

# Phase 5 Delivery — Redirect resolver + scheduler/automation

Version **0.5.0-phase5**, delivered 2026-12-03. Extends Phases 1–4;
nothing from them was removed or duplicated.

## 0. The Phase 4 blocker, investigated live first

Phase 4's finding was that all 129 discovered topics carry exactly
one source each, a Google News redirect link the generator cannot
use. Before writing the resolver, the redirect chain was tested live
against real stored links (curl, browser UA, 4 different links):

- Hop 1: HTTP 302 to the **same** URL with locale params appended
  (`?oc=5&hl=en-US&gl=US&ceid=US:en`).
- Hop 2: HTTP 200 with Google's JavaScript app shell (609 KB). The
  publisher URL is **not in the HTML at all** — the app loads the
  article (and the outbound publisher link) via client-side XHR
  afterwards. The CBMi token itself carries no publisher URL in plain
  text (base64url-decoded, it is an opaque reference).
- Conclusion: **there is no server-side redirect to the publisher to
  follow.** No pure fetch-based resolver can resolve these links, and
  no publisher URL may be invented from the headline or publisher
  name. The resolver below implements the specified algorithm
  faithfully, and its failure path — keep the link, mark the source
  unusable — is what actually ran.

## What was built

- **Redirect resolver** (`lib/trends/resolve.ts`): `resolveRedirectUrl`
  follows the chain manually (one fetch per hop, `redirect: "manual"`,
  max 5 hops, 10 s timeout per hop, browser UA). Success = a final
  non-redirect response whose URL is http(s) and NOT on
  news.google.com; anything else is a specific failure (too many
  redirects, no Location header, network error, or "Google News
  returned its JavaScript interstitial"). The response body is never
  read (cancelled immediately), so a 600 KB interstitial costs one
  header round-trip. `resolveUrls` resolves batches with bounded
  concurrency (5). Only URLs actually returned by the chain are ever
  stored.
- **Discovery + research now resolve before storing**
  (`lib/trends/research.ts`, `lib/trends/discover.ts`):
  `storeResearchSources` resolves each Google News URL before
  inserting the `ResearchSource` row — resolved links are stored with
  the direct URL (`originalUrl` keeps the redirect link for audit);
  unresolvable links are stored as-is with
  `usableForGeneration: false`. New model fields on `ResearchSource`:
  `usableForGeneration` (default true) and `originalUrl` (null unless
  resolved). `isGeneratableSource()` / `countGeneratableSources()`
  exclude unusable + Google News URLs; the generation research step
  (`lib/generation/research.ts`) skips them and reports
  `generatableSources`, and its `research_insufficient` message now
  names the generatable count. Discovery summaries carry
  `sourcesResolved` / `sourcesUnresolvable`.
- **One-off backfill** (`scripts/resolve-topic-sources.ts`,
  `npm run topics:resolve-sources [--limit N] [--dry-run]`): resolves
  every stored Google News URL in place (same rules as discovery),
  recomputes credibility from the resolved host, prints resolved
  domains (hostnames only) and failure reasons.
- **429 retry + backoff** (`lib/retry.ts`): `withRetryOn429` retries
  ONLY 429s (max 2 retries, exponential backoff, injectable sleep);
  `retryDelayMs` / `nextRetryAt` give job retries 60 s → 120 s →
  240 s, capped at 4 h. Wired into the LLM generation call
  (`lib/generation/generate.ts`) and the Google News RSS fetch
  (`lib/trends/providers.ts`).
- **Vercel cron** (`vercel.json`, exactly ONE cron):
  `GET /api/cron/daily` at `0 6 * * *`. Protected by `CRON_SECRET`
  (`Authorization: Bearer <CRON_SECRET>` from Vercel; `x-cron-secret`
  also accepted for manual curl testing; missing/wrong → 401).
  The handler is LIGHTWEIGHT: it creates (or reuses, by
  idempotencyKey `daily-<UTC YYYY-MM-DD>`) the day's `ScheduledJob`
  and returns 200 immediately — it never runs the pipeline.
- **Runner** (`lib/automation/runner.ts`): atomic claim (status →
  running, attempts +1, heartbeat refresh); a job already running
  with a heartbeat < 10 min old is skipped, not double-run; a stale
  heartbeat may be reclaimed. One invocation advances up to 10 chunks
  or 45 s, then returns; the next invocation resumes from the stored
  step. Step failure → attempts/maxAttempts (default 3) with
  exponential backoff via `runAt`; at maxAttempts the job is `failed`
  with `lastError`. A finished job is never re-run. A single topic's
  failure never crashes the job (typed pipeline outcomes).
- **Daily job** (`lib/automation/daily.ts`): steps persisted in
  `job.payload.progress` — `discover → select → generate → publish →
  report`. Selection: approved first (highest score), then discovered
  (highest score), preferred categories when set, excluding
  used/expired/rejected topics and topics that already have an
  article. Generation is one topic per chunk via `runGeneration`
  (ai_not_configured / research_insufficient are recorded, never
  faked). Publish step consumes due queue rows. Publish rule: an
  article goes live only when `autoPublish && !manualApproval && QA
  gate passes` (enforced inside the pipeline). **Shortfall rule:** if
  fewer than `dailyTarget` publish, the remaining slots stay EMPTY —
  the job result records `published X/<target>` plus one reason per
  missing slot. `isPaused` no-ops the job with a paused result;
  `manualApproval` leaves everything as drafts.
- **Queue consumer** (`lib/automation/queue.ts`): publishes due
  `PublishingQueue` rows (`scheduledFor <= now`, status `queued`, or
  `failed` with attempts < 3) in bounded batches of 5, through the
  SAME quality gate as the admin publish API (a weak draft stays a
  draft, score stored). Rows are claimed (`publishing`) before work;
  failures → `failed` + `lastError` + retry; a per-row failure never
  stops the batch.
- **API + admin UI**: `POST /api/admin/automation/run` (admin session
  with `settings.manage`, OR the `CRON_SECRET` bearer for an external
  scheduler; body `{jobId?, date?}`, defaults to today's daily job)
  returns job status/progress/result. `/admin/settings` has a **Run
  now** button showing the last run's chunks and shortfall;
  `/admin` (and `GET /api/admin/overview`) shows the latest finished
  daily job's shortfall (`lastDailyShortfall`).

## Daily flow (text diagram)

```
06:00 UTC  Vercel cron ──GET /api/cron/daily (Bearer CRON_SECRET)──▶
           creates/reuses ScheduledJob daily-<YYYY-MM-DD> ──▶ 200, returns at once
                          │
Runner     POST /api/admin/automation/run (admin or CRON_SECRET)
  (chunks, resumable, max 10 chunks / 45 s per call)
           discover (Google News RSS, resolve links) ──▶ select (approved → discovered, ≤ target)
           ──▶ generate (1 topic/chunk; ai_not_configured / research_insufficient recorded)
           ──▶ publish (due queue rows, QA gate) ──▶ report (published X/5 + shortfall reasons)
           job done; slots that did not publish stay EMPTY
```

## Live verification (2026-12-03, local dev server + local mongod)

| Check | Result |
| --- | --- |
| Backfill `npm run topics:resolve-sources` over all stored links | **Resolved 0/129 (0.0%)**, unresolvable 129/129 — every failure is the interstitial reason above. All 129 sources now `usableForGeneration: false`; generatable sources in DB: **0** |
| Cron auth: no secret / wrong secret | **401** both |
| Cron auth: correct secret (Bearer + `x-cron-secret`) | **200**, job `daily-2026-12-03` created; 2nd + 3rd calls return the **same jobId** (idempotent) |
| Full daily dry run (AI absent): `POST /api/admin/automation/run` | **41.7 s, one call, job done.** Discovered **39** new topics live; selected 5/5; demo topic (2 real Wikipedia sources, research succeeded) → **`ai_not_configured`, no article**; other 4 topics → `research_insufficient`; queue 0/0; **published 0/5, shortfall 5** with one reason per slot. **0 articles created** |
| Queue consumer proof: article created via admin API → scheduled +90 s → runner (2026-12-04 job) | **"queue: 1 published, 0 failed"**; article status `published` with QA score ≥ 70; public `/news/phase-5-live-demo-...` **200** |
| Admin overview after the runs | `publishedToday 1/5`, `lastDailyShortfall` shows published 0/5, missing 5, with reasons; `/admin` and `/admin/settings` both **200** |

Verification artifacts were deleted afterwards (demo topic + sources +
logs, demo article + references + queue row + history, the 2026-12-04
job so tomorrow's cron creates it fresh, the throwaway verification
admin). Kept as honest records: today's done job, the 51 newly
discovered live topics (sources marked unusable), and the 10
GenerationLog rows. `CRON_SECRET` was generated and added to the
local `.env.local` only (never committed, never printed); production
needs the same value as a Vercel env var.

## Tests

114 total (94 Phase 1–4 + 20 Phase 5), all passing — resolver
fixtures (302 chain, relative Location, interstitial failure, too
many redirects, network error), cron auth (Bearer / x-cron-secret /
wrong / missing / unconfigured), 429 retry (retries twice then
succeeds, non-429 not retried, gives up after maxRetries), backoff
math (60/120/240 s, 4 h cap), idempotency keys, daily-job
idempotency (same day → one job), pause honored, manual-approval
honored (draft, 0 published, shortfall recorded), shortfall
reporting (0 eligible topics → missing 5), queue consumer publishes
a due item through the gate (score ≥ 70), runner retries → failed at
maxAttempts (attempts 1→2→3, runAt in future, lastError set, never
re-run), already-running job skipped. `npm run build` green,
`npm run lint` clean.

## Honest limits (Phase 5)

- **No topic is generatable today.** The resolver is correct, but
  Google's endpoint does not redirect server-side, so 0/129 stored
  links resolved and every newly discovered topic lands the same way.
  Until real publisher URLs reach the topics another way, every daily
  run ends 0/5 with `research_insufficient` (or `ai_not_configured`
  once sources exist). Options for Phase 6: attach publisher URLs
  from another feed (e.g. per-publisher RSS via `RssFeedProvider`,
  whose links ARE direct), use Google News' search HTML with a
  browser, or accept the interstitial's client-side redirect (needs
  a headless browser, not this stack).
- **LLM key is still missing** (Phase 4's #1 step, now the Gemini free
  tier — see above) — with sources fixed, generation would stop at
  `ai_not_configured` instead.
- **One cron per day, and it only creates the job.** Vercel Hobby
  allows a single cron trigger and this project uses it for
  `/api/cron/daily`; the cron does NOT execute the job (Hobby
  function limits). The job runs when an admin presses **Run now**
  or when something calls `POST /api/admin/automation/run` with the
  cron secret (on Pro, add a second cron for the run endpoint; or an
  external scheduler). Fully automatic daily execution is NOT wired
  on Hobby — say so rather than implying the cron alone publishes.
- **No Redis/BullMQ on this stack.** Jobs, progress, heartbeats and
  rate limits live in MongoDB / in-memory per process. The
  in-memory rate limiter does not span instances; a multi-instance
  deploy needs Redis/Upstash before relying on either.
- **Discovery can exceed one function invocation.** A live discovery
  pass took ~40 s in verification (13 feeds + resolution); the step
  machine resumes safely, but on Vercel Hobby (10 s default function
  limit) a chunk may time out mid-step — the next run reclaims the
  stale heartbeat and retries the step (discovery itself is
  idempotent, so a re-run is safe, not duplicative).
- **The 45 s / 10-chunk budget is per runner invocation**, not per
  job: a 5-topic day usually finishes in one call locally, but a
  slow day needs a second trigger.

## What Phase 6 needs to know

- Add the Gemini free-tier key first (Phase 4: `LLM_BASE_URL` +
  `LLM_API_KEY`, `LLM_MODEL=gemini-3-flash-preview`), then fix the source problem
  above — the pipeline is ready, the inputs are not.
- `CRON_SECRET` is set in the local `.env.local` (generated
  2026-12-03); set the SAME value as a Vercel env var on deploy, or
  the cron returns 401.
- Runner entry points: `POST /api/admin/automation/run`
  (`{jobId?, date?}`), `getOrCreateDailyJob(date)`,
  `runJob(jobId, {maxChunks, maxMs})`, `advanceDailyJob(job, opts)`
  with injectable `discoverFn` / `generateFn` / `fetchFn`.
- `ResearchSource.usableForGeneration` is the source of truth for
  "can this be fetched"; pre-Phase-5 rows had no flag, so readers
  must also check the URL host (see `isGeneratableSource`).
- The `created` field on the cron response is now accurate (it
  checks for a pre-existing job instead of inferring from attempts).



---

# Phase 6 Delivery — Production deploy + first real articles

Version **0.6.0-phase6**, delivered 2026-12-03. Extends Phases 1–5;
nothing from them was removed or duplicated. This is the production
handover: deployment, admin access, the first two published articles,
live verification, and the remaining manual steps in priority order.

## Production

- **Production URL:** https://automated-news-platform-two.vercel.app
  (the plain `automated-news-platform.vercel.app` name is taken by an
  unrelated site, so the project uses the `-two` deployment domain).
- **Admin URL:** https://automated-news-platform-two.vercel.app/admin
  (sign in at `/login` first).
- **Vercel project:** `automated-news-platform`,
  id `prj_VfbAlbPB1cV6pgxHsxOXQOd9Lo4k`, team
  `hamzaabidbutts-projects` (`team_ynICdNVEltLkv86ZzKPCxzoz`).
- **Latest deployment:** `dpl_7TBuRPLVvWHLUTbboErB9vo57eUh` (clean
  redeploy after seed-route removal, 2026-12-03 ~22:35 PKT, state READY;
  supersedes Phase 6a's `dpl_5SkgS5K8fEwtbhUgf5x939i8e18f`).
- **Deploy script:** `~/workspace/newspulse-deploy/deploy-vercel.py`
  (uploads the working tree via the Vercel REST API with the
  `custom.vercel-cli` credential; never print, log, or copy the token).
  It deploys whatever the working tree contains, including uncommitted
  files — check `git status` before deploying.

## Admin access (verified live)

- **Admin email:** `admin@newspulse.local`
- **Admin password:** given to Adam in chat on 2026-12-03 — not recorded in
  this repo (do not commit the password value here). Login verified live
  on 2026-12-03 via the full NextAuth flow (CSRF → credentials callback
  302 to `/admin` → session returns the admin user → `/admin` 200).
  Change this password after first login if it will be shared.
- Seeded by a temporary `POST /api/admin/seed-once` route (token-gated):
  admin + all 12 categories + "NewsPulse AI Desk" author + default
  `AutomationSettings`. The seed routes (`seed-once`, `reset-once`) and
  the `SEED_ONCE_TOKEN` env var were **deleted after seeding** and a
  clean redeploy verified `POST /api/admin/seed-once` → 404 and
  `POST /api/admin/reset-once` → 404. The seed token file at
  `~/workspace/newspulse-deploy/.seed-token` is local-only (mode 0600).

## First two published articles (live)

Both were researched from the publisher pages themselves (re-opened and
verified 2026-12-03), written to the Professional SEO Content Writer
skill's standards, created as drafts through the admin API, and
published through the gated publish path. Both public pages return 200
with the real content.

| Article | URL | QA score |
| --- | --- | --- |
| Google Launches Gemini 4 Live and Gemini 4 Live Translate With Faster Voice Responses (702 words, AI category, featured + breaking) | https://automated-news-platform-two.vercel.app/news/google-launches-gemini-4-live-and-gemini-4-live-translate-with-faster-voice-responses | 97 |
| Nvidia CEO Jensen Huang Faces Senate Grilling Over AI Chips Reaching China (1,434 words, Business category, breaking; featured image: US Capitol by Bernt Rostad, CC BY, via Openverse) | https://automated-news-platform-two.vercel.app/news/nvidia-ceo-jensen-huang-faces-senate-grilling-over-ai-chips-reaching-china | 100 |

- **Gemini article** (sources: Neowin, SiliconANGLE, Dec 2, 2026):
  0.39 s time-to-first-audio (over 3× faster than Gemini 3.8 Live);
  Tau Voice v2 79.6% vs 65.1%; Live Translate 3.2 s → 1.83 s, 70+
  languages, S2S AutoMQM 0.64 vs 0.54; 2,000+ preset voices; proactive
  video; rolling out in the Gemini app, Antigravity, AI Studio, Gemini
  Live API, Search Live, Google Meet; smart glasses Dec 10. No relevant
  Openverse image was found, so it is imageless by design.
- **Nvidia article** (sources: WMOT/NPR, USA Today live blog, Dec 3,
  2026): hearing 10 a.m. ET, Senate Banking Committee; Huang said he
  "did not see clearly enough, until recently, Nvidia's place in
  geopolitics"; questions on advanced AI chips reaching China, Alice
  Huang / Megaspeed smuggling investigation, DOJ subpoenas; resigned
  Nov 12, reinstated 11 days later after White House intervention;
  House Intelligence Committee classified hearing requested Dec 9;
  Commerce Secretary Howard Lutnick to testify Dec 17; "regretfully, I
  do believe that computers are being smuggled with our chips in it".

## Live verification (2026-12-03, production)

| Check | Result |
| --- | --- |
| `/` | 200 |
| `/api/health` | 200 `{ok: true}` |
| `/login` | 200 |
| `/sitemap.xml`, `/rss.xml`, `/news-sitemap.xml`, `/robots.txt` | 200 |
| `GET /api/cron/daily` without secret | 401 |
| Seed: `POST /api/admin/seed-once` (token header) | First attempt timed out at 150 s with no response (transient; the seed had NOT taken effect — login then failed with `CredentialsSignin`). Retry succeeded in ~9 s: 200, admin created, 12 categories, author created |
| Login: CSRF → credentials → session → `/admin` | 302 to `/admin`; session returns admin user (`admin@newspulse.local`, role `admin`); `/admin` 200; `/api/admin/overview` 200 |
| Gemini article public page | 200, key figures present |
| Nvidia article public page | 200, key quotes/facts present |
| QA-gate re-test: weak draft (13 words, H1 in body, no H2s, no references, SEO title 63 chars) → publish | **422 `quality_gate_failed`, score 40 < 70**; draft stayed `draft` with `qualityScore: 40`; weak draft deleted afterwards (200) |
| Cleanup: `POST /api/admin/seed-once` and `POST /api/admin/reset-once` after redeploy | 404 both (route files deleted, `SEED_ONCE_TOKEN` removed from Vercel) |
| `/login` after redeploy | 200; login still works (session check) |

## Tech stack

Next.js 16.5.0 App Router + TypeScript + Tailwind CSS 4 (shadcn-style
Radix components); MongoDB Atlas + Mongoose (database `news` — the ONLY
database; no Postgres/Supabase); NextAuth v4 credentials + bcryptjs
(JWT sessions, 8 h); Vitest; Vercel hosting (Hobby) + Vercel Cron;
OpenAI-compatible LLM (`gemini-3-flash-preview` default, Google Gemini
free tier — see Phase 9) for generation; Openverse API
(CC-licensed photos, no key) for featured images.

## DB architecture

One Atlas database, `news` (see `models/`). Core collections:
`users` (admin | editor, bcrypt hashes), `articles` (status
draft | scheduled | published; `qualityScore`; `seo` block; `sources[]`;
`references` → `articlereferences`; `author` → `authors`; `topic` →
`trendingtopics`), `categories` (the 12 fixed categories),
`authors` (seeded transparent author "NewsPulse AI Desk" — bio states
AI assistance; the schema rejects bios that don't),
`trendingtopics` + `researchsources` (discovery + research; Google News
redirect links are marked `usableForGeneration: false`),
`generationlogs`, `publishingqueues`, `scheduledjobs` (daily job
`daily-<YYYY-MM-DD>`, idempotency keys), `automationsettings`
(singleton: dailyTarget 5, researchCron `0 6 * * *`, publishCron
`0 8,12,16 * * *`, minQualityScore 70, autoPublish false,
manualApproval true), `publishinghistories` (append-only audit),
`tags`, `newslettersubscribers`. Connection is cached per process
(`lib/db.ts`, `serverSelectionTimeoutMS` 8000, `dbName` in one place).
Local dev uses a local mongod (`.local-mongo/`, gitignored); this VM
cannot reach Atlas port 27017, so production seeding/verification is
done over HTTPS against the deployed app.

## API integrations

| Integration | Status |
| --- | --- |
| Google News RSS (trends discovery) | Live; public feeds, no key. Links are redirects that cannot be resolved server-side (0/129 resolved) — see limitation (2) |
| Google Gemini free tier (`gemini-3-flash-preview`, OpenAI-compatible endpoint) | Built, **key not set** — see limitation (1) |
| Openverse images | Live; CC licences only, relevance + HEAD check |
| Vercel Cron (`GET /api/cron/daily`, `0 6 * * *`) | Live; `CRON_SECRET` bearer auth; only creates the day's job — see limitation (3) |
| Google Search Console | **Not connected.** Analytics page says so honestly with setup instructions; no search numbers are invented. (A separate Phase 7 GSC connection was in progress in the working tree at handover — see "Working-tree note" below.) |

## Required environment variables (production)

| Variable | Notes |
| --- | --- |
| `MONGODB_URI` | Atlas URI (URI ends with `/`, no database — `dbName: "news"` is set in code) |
| `NEXTAUTH_SECRET` | `openssl rand -base64 32` |
| `NEXTAUTH_URL` | `https://automated-news-platform-two.vercel.app` |
| `NEXT_PUBLIC_APP_URL` | Same as `NEXTAUTH_URL` (canonical/OG/sitemap) |
| `CRON_SECRET` | Bearer secret for `/api/cron/daily` and `POST /api/admin/automation/run` (external scheduler) |
| `LLM_BASE_URL` | `https://generativelanguage.googleapis.com/v1beta/openai/` (Gemini free tier). Unset = OpenAI default. |
| `LLM_MODEL` | `gemini-3-flash-preview` (default on Gemini's endpoint; `gpt-4o-mini` on OpenAI). Also the default of `AutomationSettings.aiModel`. |
| `LLM_API_KEY` | **Not set — see limitation (1)**. Free Gemini key from https://aistudio.google.com/api-keys. (`GEMINI_API_KEY` is also accepted.) Add as a Vercel env var (production) + `.env.local` (never commit), then redeploy/restart. |
| `OPENAI_API_KEY` | Optional / legacy — only needed to use OpenAI instead of Gemini (leave `LLM_BASE_URL` unset). |

`SEED_ONCE_TOKEN` was deleted from Vercel after seeding; do not re-add
it unless a new one-off seed is needed (and delete it again after).

## Daily automation workflow

```
06:00 UTC  Vercel cron ──GET /api/cron/daily (Bearer CRON_SECRET)──▶
           creates/reuses ScheduledJob daily-<YYYY-MM-DD> ──▶ 200, returns at once
                          │
Runner     POST /api/admin/automation/run (admin session, or CRON_SECRET bearer)
  (chunks, resumable, max 10 chunks / 45 s per call)
           discover (Google News RSS, resolve links) ──▶ select (approved → discovered, ≤ target)
           ──▶ generate (1 topic/chunk; ai_not_configured / research_insufficient recorded)
           ──▶ publish (due queue rows, QA gate) ──▶ report (published X/5 + shortfall reasons)
           job done; slots that did not publish stay EMPTY
```

- **Run now:** `/admin/settings` → "Run now" button (admin only), or
  `POST /api/admin/automation/run` with the admin session or the
  `CRON_SECRET` bearer. Repeat the call until the job reports done —
  one call advances at most 10 chunks / 45 s.
- **Safe defaults:** `autoPublish` false + `manualApproval` true, so
  generated articles land as drafts for human review; nothing goes
  live without approval until Adam enables auto-publish AND disables
  manual approval in `/admin/settings`.
- **Quality gate:** enforced in code in BOTH publish paths
  (`POST /api/admin/articles/[id]/publish` and `PATCH
  /api/admin/articles/[id]` with `status: "published"`). Refusal is
  422 `quality_gate_failed` with score, minimum, and per-check detail;
  the article stays a draft and the computed score is stored on it.
  Verified live in Phase 6 (weak draft: 422, score 40 < 70).

## Test results

- **Local:** 114/114 Vitest tests pass; `npm run lint` clean;
  `npm run build` green (4 GB heap). Re-run before any release:
  `npm test && npm run lint && npm run build`.
- **Live (production, 2026-12-03):** see the verification table above
  — homepage, health, auth, SEO files, cron auth, seed + login,
  2 published articles, QA-gate refusal, seed-route 404s after cleanup.

## Deploy instructions

```bash
# 1. Commit or review the working tree first — the deploy script uploads
#    the working tree as-is, including uncommitted files.
cd ~/workspace/automated-news-platform && git status --short

# 2. Deploy to production (waits for READY; up to ~15 min on a cold build).
python3 ~/workspace/newspulse-deploy/deploy-vercel.py

# 3. Verify: /api/health 200, /login 200, and (after a seed-route removal)
#    POST /api/admin/seed-once -> 404.
```

Env vars are managed with the Vercel API helper
`~/workspace/custom-connectors/custom.vercel-cli/bin/vercel.py`
(`GET /v9/projects/<id>/env?teamId=...` to list, `DELETE
/v9/projects/<id>/env/<envId>?teamId=...` to remove). The built-in
Vercel connector returns 403 for this team scope — use the CLI-token
route (same as WOC).

## Remaining limitations / manual steps (priority order)

1. **LLM key (Gemini free tier) — generation cannot run without it.** The pipeline
   is fully built, but every Generate call returns `ai_not_configured`
   and no article text is ever faked in its place. Create a FREE key at
   https://aistudio.google.com/api-keys (Google account only, no billing),
   add `LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai/`,
   `LLM_MODEL=gemini-3-flash-preview`, `LLM_API_KEY=<key>` as Vercel
   production env vars (also update the stored AI model in
   `/admin/settings` to `gemini-3-flash-preview` if it still says
   `gpt-4o-mini`), redeploy, then approve a topic and click
   **Generate** in `/admin/topics`. Cost: $0 on the free tier (one
   chat-completion call per generation, ~3,000 max output tokens, plus
   free research/image fetches). Free-tier quotas are per model; a 429
   is retried with backoff and logged as `rate_limited`.
2. **Generatable topics — Google News redirect links cannot be resolved
   to publisher URLs (0/129 resolved live).** The redirect chain ends
   in Google's JavaScript interstitial; the publisher URL is not in
   the HTML and no server-side resolver can recover it. Until real
   publisher URLs reach topics another way, daily runs end 0/5 with
   `research_insufficient`. Next step: add per-publisher direct RSS
   feeds as a discovery source (`RssFeedProvider` already exists and
   its links ARE direct) — e.g. the publishers Adam actually wants to
   cover — or use Google News search HTML with a browser.
3. **Hobby cron only creates the daily job.** Vercel Hobby allows one
   cron trigger, used for `/api/cron/daily`, which only creates the
   `ScheduledJob` and returns. Full automatic execution needs **Run
   now** in `/admin/settings`, an external scheduler calling
   `POST /api/admin/automation/run` with the `CRON_SECRET` bearer, or
   a Vercel Pro plan (second cron for the run endpoint). The cron
   alone never publishes.
4. **In-memory rate limiting is per-process.** 10 sign-in attempts /
   15 min / IP and 60 mutating admin calls / min / user do not survive
   a restart and do not span instances. A multi-instance deploy needs
   Redis/Upstash before relying on either.
5. **No 2FA / user-management API.** Admins are created via the seed
   scripts (local) or the one-off seed route (production, deleted
   after use). There is no UI or API to create, disable, or delete
   users, and no second factor. Rotate the admin password if it is
   ever shared, and treat the admin account as the single staff login
   until user management is built.

## Working-tree note (at handover, 2026-12-03 ~22:30 PKT)

A separate Phase 7 task (Google Search Console connection: OAuth,
URL Inspection `requestIndexing`, daily-job `index` step) was being
written in the same working tree while Phase 6 finished — its files
(`lib/google/`, `app/api/google/`, `models/GoogleAccount.ts`,
`models/IndexingSubmission.ts`, plus the `indexed` action in
`models/PublishingHistory.ts` and the `index` step in
`lib/automation/daily.ts`) are **uncommitted and were NOT part of the
Phase 6 commit**. The clean Phase 6 redeploy happened while that work
was in progress, so the deployed build contains those Phase 7 files as
they stood at deploy time; nothing imports them except the daily-job
`index` step, which records "skipped: GSC not connected" when no
Google account is connected. Do not assume the GSC work is finished
or tested until Phase 7 says so.

## What Phase 7 needs to know

- Production is live with 2 real published articles and a verified
  admin login — do not break the login or the article pages.
- `LLM_API_KEY` (limitation 1) and generatable topics (limitation
  2) are still the two blockers for hands-off daily publishing.
- The seed routes and `SEED_ONCE_TOKEN` are gone; if production ever
  needs another one-off admin, recreate a token-gated route, use it
  once, delete it, and redeploy — never leave it in the repo.
- `~/workspace/newspulse-deploy/.seed-token` (mode 0600) is now stale
  (the env var it matched was deleted); remove the file when the next
  seed cycle replaces it.


---

# Phase 7 Delivery — Google Search Console connection + daily indexing

Version **0.7.0-phase7**, delivered 2026-12-03. Extends Phases 1–6;
nothing from them was removed or duplicated.

## What was built

- **GSC OAuth** (`lib/google/`): `GoogleAccount` model (provider
  `"google"`, Google account id + email, AES-256-GCM encrypted refresh
  token, scopes, `tokenExpiresAt`, status `active | expired |
  disconnected`, `propertyUrl`). Encryption key from a NEW env var
  `ENCRYPTION_KEY` (base64, `openssl rand -base64 32`; also accepts a
  64-hex key). Routes: `GET /api/google/oauth/authorize` (admin only,
  fresh random `state` in an httpOnly cookie, 10 min, redirect to
  Google) and `GET /api/google/oauth/callback` (timing-safe state
  verification, code exchange, profile via userinfo, encrypted token
  stored, account marked active). SCOPES:
  `https://www.googleapis.com/auth/webmasters` (REQUIRED — the URL
  Inspection API's `requestIndexing` lives there; `webmasters.readonly`
  + `analytics.readonly` are NOT enough) plus `openid` + `email`, only
  to identify which Google account connected. Dead/expired tokens mark
  the account `expired`, never crash; refresh happens on use and a
  rotated refresh token is persisted. Multi-account: list + disconnect
  per account in `/admin/google`.
- **URL Inspection + indexing** (`lib/google/indexing.ts`): direct
  fetch (no new dependency — NewsPulse does not install
  google-auth-library/googleapis) to
  `POST https://searchconsole.googleapis.com/v1/urlInspection/index:inspect`
  and `POST https://searchconsole.googleapis.com/v1/urlInspection/index:requestIndexing`,
  both with JSON `{ inspectionUrl, siteUrl }` under the webmasters
  scope — the same shapes the WOC uses through the googleapis package
  (`searchconsole.urlInspection.index.inspect` /
  `.requestIndexing`). Inspect runs first; verdict `PASS` records
  `indexed` without a requestIndexing call; otherwise requestIndexing
  runs and the URL is `submitted`. New model `IndexingSubmission`
  (article ref, url, status `submitted | pending | indexed | failed |
  skipped`, raw `inspectionResult`, `lastCheckedAt`, `attempts`,
  `error`, `submittedAt`; unique per article+url). **Daily indexing
  step:** the daily runner gained an `index` step AFTER `publish`
  (`discover → select → generate → publish → index → report`) — for
  each article published by that job (generated + queue) it runs
  inspect + requestIndexing, logs per-URL status to
  `IndexingSubmission` + a PublishingHistory `indexed` audit row.
  Retries: 429s only, max 2, exponential backoff (1 s → 2 s); a
  still-429 URL is recorded `pending` (not failed, not submitted) and
  the run continues. Quota: Google documents a default of 200 URL
  Inspection API requests/day per Cloud project; NewsPulse submits at
  most 5 articles/day (2 calls each = 10/day), far under the limit.
  If GSC is NOT connected: every URL is logged `skipped: GSC not
  connected` (in `IndexingSubmission` with status `skipped` + in the
  job result) and NO submission is ever faked. Indexing status shows
  per article in `/admin/articles` (badge) and on a dedicated
  `/admin/indexing` page (submission list + retry button for
  failed/pending/skipped rows; `POST /api/admin/indexing/retry`).
- **Site verification:** the root layout renders
  `<meta name="google-site-verification" content="...">` when
  `GOOGLE_SITE_VERIFICATION` is set (Next.js `metadata.verification`).
  HTML-file alternative: drop a file named exactly as Google provides
  (e.g. `google<token>.html`) into `public/` — it is served at
  `/google<token>.html`. DNS verification is NOT possible on a
  `vercel.app` subdomain.
- **Admin UI:** `/admin/google` (connected accounts or an honest
  "Google Search Console not connected" state with setup instructions
  + Connect button; per-account property-URL editing) and
  `/admin/indexing` (submission list), both linked from the admin nav.

## Manual steps left for Adam (in order)

1. **Create the Google Cloud OAuth client** (adapted from the WOC's
   `docs/GOOGLE_SETUP.md`): new project at console.cloud.google.com →
   enable the **Search Console API** → OAuth consent screen (External,
   add yourself as a test user while in Testing) → Credentials →
   Create OAuth client ID (Web application) → Authorized redirect URI
   exactly `https://automated-news-platform-two.vercel.app/api/google/oauth/callback`
   (no trailing slash). Copy the Client ID + Client secret.
2. **Add the env vars in Vercel** (production) and redeploy:
   `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`. `ENCRYPTION_KEY` is
   already set (Phase 7 generated it).
3. **Connect his Google account** in `/admin/google` — the account
   that owns the Search Console property. The property URL defaults to
   `https://automated-news-platform-two.vercel.app/`; change it on the
   page if the property is registered differently.
4. **Verify the site in Search Console** + add the property
   (`https://automated-news-platform-two.vercel.app/`): Search Console
   → Add property → URL prefix → HTML tag method → copy the token into
   `GOOGLE_SITE_VERIFICATION` as a Vercel env var → redeploy → click
   Verify. Until all four steps are done, `/admin/google` honestly
   shows "not connected" and every indexing attempt is recorded
   `skipped`.

## Tests

131 total (114 Phase 1–5 + 17 Phase 7), all passing: OAuth
state-cookie verification (exact match only; bad/missing/truncated →
false), authorize URL shape (webmasters scope present, readonly scope
absent, production redirect URI), token exchange incl. missing-refresh
refusal, encrypt/decrypt round-trip (fresh IV, tamper + wrong-key
rejection, missing-key refusal), inspect→requestIndexing flow,
verdict-PASS short-circuit, 429 retry with backoff then success,
persistent 429 → `pending`, non-429 error → `failed` without retry,
model validation, expired refresh token → account marked `expired`,
skip behaviour when GSC is unconnected (row `skipped`, zero fake
submissions, retry upserts the same row), daily-runner `index` step
honouring not-connected through the real indexer. `npm run build`
green, `npm run lint` clean (0 errors, 0 warnings).

## Live verification (2026-12-03, production, no Google credentials)

- Phase 6b's cleanup redeploy (`dpl_7TBuRPLVvWHLUTbboErB9vo57eUh`)
  was READY before the Phase 7 deploy; seed/reset routes were already
  deleted from disk, and the Phase 7 deploy verified them absent.
- Deployed as `dpl_8uxHYchhvSMwtiki4uVnrdhvVXJ4` (READY, 2026-12-03
  ~22:40 PKT, supersedes Phase 6b's `dpl_7TBuRPLVvWHLUTbboErB9vo57eUh`);
  `/api/health` 200, `/admin/google` renders the honest "Google
  Search Console not connected" state (admin login), and
  `GET /api/google/oauth/authorize` returns 503 `google_not_configured`
  until Adam adds `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` — that is
  the correct honest state, not a failure. No indexing submission has
  been made (none can be: no account is connected), and
  `/admin/indexing` is empty. The skip path was verified live against
  the local dev server + local mongod (published test article → daily
  `index` step → `IndexingSubmission` row `skipped: GSC not
  connected`, zero fake submissions).
- Note: Phase 6b's clean redeploy happened while Phase 7 was
  mid-flight, so the deployed build briefly contained unfinished
  Phase 7 files (its "Working-tree note" above). This Phase 7 deploy
  supersedes that build with the finished, tested code.

## Honest limits (Phase 7)

- **The Google Indexing API is NOT used — deliberately.** It is
  officially only for JobPosting and BroadcastEvent (livestream)
  pages, not news articles. The correct routes for news are the Google
  News sitemap (already built, `/news-sitemap.xml`) + the URL
  Inspection API `requestIndexing` used here. The admin UI says this
  plainly.
- **requestIndexing is a request, not a guarantee.** A 200 from
  Google means the request was accepted; Google decides whether and
  when to index. `submitted` must never be read as "indexed" — only
  an inspect verdict of `PASS` earns the `indexed` status.
- **No Google credentials exist yet.** `GOOGLE_CLIENT_ID` /
  `GOOGLE_CLIENT_SECRET` are not set anywhere; the OAuth flow cannot
  run until Adam does steps 1–2 above. `GOOGLE_SITE_VERIFICATION` is
  also unset, so no verification meta tag renders.
- **One account authorizes indexing.** The daily step uses the first
  `active` account; if Adam connects two accounts that own different
  properties, the property URL on the active account is the one used.
- **GSC data lag is not covered.** This phase submits URLs only; it
  does not sync Search Console performance data (clicks/impressions) —
  that remains the Phase 2 "not connected" analytics note.

## What the next phase needs to know

- Once Adam connects his account, the next daily run's `index` step
  will submit that day's published articles automatically; older
  published articles are NOT backfilled — use the Retry button on
  `/admin/indexing` (or a one-off script) if old URLs need submitting.
  Note the two live Phase 6 articles have no submission rows yet.
- `ENCRYPTION_KEY` is set as a Vercel production env var; rotating it
  makes stored refresh tokens unreadable — reconnect the account
  afterwards.
- `lib/google/indexing.ts` takes injectable `fetchFn`/`sleepFn`/
  `getAccount`, so tests never touch Google; the daily step takes an
  injectable `indexFn` the same way.

---

# Phase 8 Delivery — Featured images required + admin [id] 500 fixed

Version **0.7.0-phase8**, delivered 2026-12-03. Extends Phases 1–7;
nothing from them was removed or duplicated.

## What was fixed

**1. The Gemini article now has a featured image (live).** The Phase 6
note "No relevant Openverse image was found, so it is imageless by
design" was wrong — the query "Google Gemini" returns 95 results
with the product's own images on top. The live article was updated
through the admin API (PATCH, fields saved before the [id] 500 below
was hit — the save succeeded, only the response failed):
- Image: `https://upload.wikimedia.org/wikipedia/commons/1/15/Google_Gemini_Android.png`
  — the Gemini Live interface on Android ("Ask Gemini" bar with
  microphone + "Share screen with Live"), viewed and verified relevant
- Credit: "Photo by Esaizar via Openverse (BY-SA)"
- Alt: "Gemini Live on Android — the Ask Gemini bar with a microphone
  and the Share screen with Live button"
- `seoOgImage` set to the same URL. The Nvidia article's image was
  left untouched (US Capitol by Bernt Rostad, CC BY).

**2. Root cause #1 — the image picker's queries were too narrow.**
The pipeline built Openverse queries only from the first 3 keywords
joined and the first 5 title words. Verified live 2026-12-03:
"google launches gemini" → 1 irrelevant result; "Google launches
Gemini 4 Live" → 0 results; "google gemini" → 95 results, product
images on top. New `buildImageQueries()` (exported from
`lib/generation/pipeline.ts`, unit-tested) appends keyword-pair
fallbacks — 1st + 3rd keywords ("google gemini"), then 1st + 2nd —
after the phrase queries. The picker still relevance-checks every
result's title and verifies reachability (HEAD/GET 200) before
accepting one; two other "Google Gemini" candidates were dead links
(404) and correctly skipped. Also note: the Gemini article was
created manually via the admin API (`generationLog: null`,
`topic: null`), so the pipeline's image pick never ran for it at all
— the manual search used the same narrow queries and gave up.

**3. Root cause #2 — the QA gate allowed imageless publication.**
`checkImage` in `lib/generation/qa.ts` returned pass + score 50 for
a missing image ("image is optional"), so the Gemini article
published with QA 97 and no image. Now a missing featured image is a
BLOCKING failure (pass false, score 0), and a broken image URL
(404/410) is blocking too. An unverifiable URL (403/timeout — bot
protection or transient) stays a non-blocking warning, per the
broken-link tolerance. From now on an article without a reachable
featured image stays a draft in every publish path (pipeline
auto-publish, `POST /publish`, `PATCH` to published, queue consumer).

**4. Root cause #3 — featured images never rendered: `/_next/image`
400s.** `next.config.ts` has no `images.remotePatterns`, so the
optimizer rejects every remote host with
`INVALID_IMAGE_OPTIMIZE_REQUEST` (verified live for both Flickr and
Wikimedia URLs). The og:image meta tag worked (plain URL), but the
hero `<img>` and the homepage cards were broken on both articles.
Fix: featured `<Image>` components in `app/news/[slug]/page.tsx` and
`components/article-card.tsx` now use `unoptimized` — external CC
photos come from arbitrary Openverse hosts, and no allowlist can ever
cover them, so the verified URL is served directly instead.

**5. Bug found while fixing #1 — admin article edit API 500'd.**
`GET /api/admin/articles/[id]` and `PATCH /api/admin/articles/[id]`
returned 500 `internal_error` for EVERY article on production,
while the list endpoint worked. Cause: `loadArticle()` populates
"topic", but the TrendingTopic model is never imported in that
route's bundle — Vercel runs each API route as its own serverless
function, so `populate("topic")` throws MissingSchemaError. The same
gap affected the schedule route, the generate-status route, and every
route that populates "article" without importing the Article model.
Fix (systemic, not per-route): `lib/db.ts` now side-effect-imports
all 16 models, since every route calls `connectDB()`. Regression
test in `tests/phase8.test.ts` (model registration + the exact
populate query against the local DB).

**6. Markdown images: not added.** `lib/markdown.ts` has no image
syntax support (`![alt](url)` would render as literal text + a
link), and the task ruled out hacking it in. Articles get featured
images only; in-body images are a future enhancement (add an
`![alt](url)` rule to `renderInline` + a QA check for in-body image
URLs, with tests).

## Tests

137 total (131 before + 6 new), all passing — `tsc` clean, `eslint`
clean, `npm run build` green. New: QA missing-image blocking, QA
broken-image blocking, `buildImageQueries` fallback cases, model
registration + populate regression. Updated fixtures:
`goodQaInput` (phase4) and the queue-consumer article (phase5) now
carry a featured image, as a publishable article must.

## Live verification (2026-12-03, production, after redeploy)

| Check | Result |
| --- | --- |
| Gemini article page | 200, og:image present, hero `<img>` is the direct Wikimedia URL |
| Nvidia article page | 200, og:image present, hero `<img>` is the direct Flickr URL (was 400 via the optimizer before this phase) |
| `GET /api/admin/articles/[id]` (both articles) | 200 (was 500) |
| `PATCH` image edit on the Gemini article | fields saved (verified via the list endpoint) |
| `/api/health`, `/`, `/login`, `/sitemap.xml` | 200 |
| Homepage cards | render the direct image URLs |

## Honest limits

- The keyword-overlap relevance check can still admit a
  same-word-different-meaning photo (e.g. a "Gemini" constellation
  photo for a Google Gemini story). The human review step remains the
  backstop — nothing changed there.
- The Gemini featured image is 335×141 (the original file size on
  Commons) — small for a hero; it is a flat UI graphic, so upscaling
  is acceptable, but a larger product photo would be better if one
  appears on Openverse later.
- The QA gate now refuses imageless publication, so a topic with
  genuinely no relevant image stays a draft and counts toward the
  daily shortfall instead of publishing imageless.

## Phase 8 addendum — PATCH default-wipe bug (found during live verification, 2026-12-03)

While re-verifying the Gemini image edit, a follow-up alt-only PATCH
silently cleared the article's `featuredImageCredit` (verified live:
credit came back `""` after the PATCH). Root cause: `articleUpdateSchema`
is `articleCreateSchema.partial()`, and Zod `.default()` fills in ABSENT
keys — `featuredImageAlt`/`featuredImageCredit` → `""`, `tags`/`references`/
`seoKeywords` → `[]`, `isFeatured`/`isBreaking` → `false`. The PATCH
handler's `!== undefined` guards therefore could not tell "not sent"
from "sent", so any partial edit wiped the credit, tags, references,
keywords and both flags. Any API PATCH without `references` also deleted
all of the article's references via `syncReferences([])`.

Fix: new exported helper `bodyHasKey(body, key)` in `lib/validation.ts`
(presence test on the raw request body) and a `sent()` guard in
`PATCH /api/admin/articles/[id]` for the seven defaulted fields; the
other fields have no defaults, so their guards already worked. The
admin UI form sends full bodies, so the UI was not affected — only
partial API PATCHes.

Regression tests (2 new, in `tests/phase8.test.ts`): `parse({})` fills
the defaults (documents the hazard) and `bodyHasKey` distinguishes sent
from absent keys. Suite is now 139/139.

Live re-verification after this fix's redeploy: PATCH the credit back
onto the Gemini article, then PATCH an unrelated field and confirm the
credit survives; `GET /api/admin/articles/[id]` 200 for both articles;
both article pages 200 with direct-image `<img>` and og:image.

Redeploy for the PATCH fix: dpl_6QH1v6KkjNmgPeiFzCQdWeX9BS46 (READY).
Live re-verification (2026-12-03, production): PATCH credit-only on the
Gemini article → 200, credit stored; then PATCH alt-only → 200 and the
credit SURVIVED (before the fix this exact PATCH wiped it). Both article
pages 200 with og:image + direct-image `<img>` and visible credits;
`GET /api/admin/articles/[id]` 200 for both articles; `/api/health`,
`/`, `/login` 200. The Gemini credit is now "Photo by Esaizar via
Openverse (BY-SA)" with the full descriptive alt.

---

## Publisher-feeds fix (2026-12-04, not yet deployed)

**Problem it fixes:** all 129 queued topics carry only Google News redirect
sources (`usableForGeneration=false`), so generation stops at
`research_insufficient` even after the LLM key is added.

**What changed (local, uncommitted to Vercel):**
- `lib/trends/publisher-feeds.ts` (new) — 24 direct publisher RSS feeds
  across all 12 categories (BBC section feeds, CNBC, Dawn, Al Jazeera,
  TechCrunch, MIT Technology Review, CoinDesk, Cointelegraph, The Verge,
  ScienceDaily, ESPN, Variety, MarketWatch, The Guardian). Every URL was
  checked live 2026-12-04 (HTTP 200 + real items); Reuters (401),
  VentureBeat (429), AP (unreachable) and Medical News Today (404) were
  dropped, not kept.
- `lib/trends/discover.ts` — discovery now also fetches each category's
  publisher feeds (max 5 items each, failures tolerated/logged, counted
  as `publisherFeedItems` in the summary). `usePublisherFeeds: false`
  disables it (phase3 DB tests use this so they touch no live network).
- `lib/trends/providers.ts` — `parseRss` now handles Dawn's namespaced
  `<item xmlns:default="...">` opens and Atom `<entry>` blocks with
  `href` links (The Verge). Without this, Dawn home returned 0 items
  and the Verge 0 items despite HTTP 200.
- `tests/publisher-feeds.test.ts` (new, 6 tests) + 2 parser tests in
  `tests/phase3.test.ts`. Suite 147/147, `tsc --noEmit` clean.
- Live parser verification (temp test, deleted after run): Dawn home and
  Verge feeds both parsed to >5 direct publisher URLs each.

**Still needed before it helps in production:**
1. Redeploy (`~/workspace/newspulse-deploy/deploy-vercel.py`).
2. LLM key as Vercel env vars (see Phase 4 note above) — without
   it generation still answers `ai_not_configured`.
3. Note: the 129 OLD topics keep their redirect-only sources; only newly
   discovered topics get direct publisher sources. A backfill for the old
   queue is a separate job. Also the Hobby cron only *creates* the daily
   job — an admin still presses Run now (or an external scheduler calls
   the run endpoint) for it to execute.

---

## Phase 9: FREE LLM — Google Gemini free tier via the OpenAI-compatible endpoint (2026-12-04, code only, NOT deployed)

**Why:** Adam asked to go free completely — no paid OpenAI billing. Generation
previously required `OPENAI_API_KEY` (OpenAI account + billing). It now runs
on Google Gemini's free tier with no card and no billing, using the same
OpenAI SDK against Gemini's OpenAI-compatible endpoint.

**Model choice (verified against Google's own docs, 2026-12-04):**
- Default model: `gemini-3-flash-preview`.
- Source: https://ai.google.dev/gemini-api/docs/pricing — Free Tier input and
  output are both "Free of charge" for Gemini 3 Flash Preview (described
  there as "Our legacy Flash model"); the same page lists Gemini 4 Carbon
  and Gemini 4 Neon as "not available on the Free tier". The current docs
  no longer list a plain `gemini-2.5-flash` text model (only Flash-Lite /
  Audio / Image / TTS variants), so it is NOT the default;
  `gemini-2.5-flash-lite` is also free and can be set explicitly via
  `LLM_MODEL` if a lighter model is wanted.
- Endpoint verified against https://ai.google.dev/gemini-api/docs/openai —
  the OpenAI SDK works against Gemini by changing only key + base URL +
  model: base URL `https://generativelanguage.googleapis.com/v1beta/openai/`.
- Free-tier realities (same pricing page + /docs/rate-limits): quotas are
  per model (RPM/TPM/RPD, reset at midnight Pacific) and not guaranteed —
  exact numbers live in AI Studio; on the free tier Google may use
  submitted content to improve its products ("Used to improve our
  products: Yes" on free tier, "No" on paid). The admin settings page
  says so next to the AI model field.

**What changed:**
- `lib/generation/provider.ts` (new) — env-driven config: `LLM_BASE_URL`
  (unset = OpenAI SDK default), `LLM_MODEL` (unset = `gemini-3-flash-preview`
  on Gemini's endpoint, `gpt-4o-mini` on OpenAI), key precedence
  `LLM_API_KEY` > `GEMINI_API_KEY` > `OPENAI_API_KEY` (legacy, so an
  existing OpenAI setup keeps working untouched). `baseURL` is passed to
  the OpenAI client ONLY when `LLM_BASE_URL` is set.
- `lib/generation/generate.ts` — uses the provider config; new typed
  `rate_limited` result (429 after retries with backoff, via the existing
  `withRetryOn429`); error messages are provider-labelled (Gemini/OpenAI);
  `ai_not_configured` kept when no key is set at all.
- `models/GenerationLog.ts` — `status` enum gains `rate_limited`.
- `lib/generation/pipeline.ts` — `GenerationOutcomeStatus` gains
  `rate_limited` (log status `rate_limited`, topic stays queued, no
  article); model resolution is `settings.aiModel || LLM_MODEL env ||
  provider default`; notes/comments updated from OpenAI-specific to LLM.
- `lib/automation/daily.ts` — shortfall report has an explicit
  `rate_limited` reason; `settingsToDaily` model fallback is the new default.
- `models/AutomationSettings.ts`, `app/admin/settings/page.tsx` — default
  AI model is now `gemini-3-flash-preview` (was `gpt-4o-mini`).
- `app/admin/_components/settings-form.tsx` — free-tier disclosure note
  under the AI model field (content may be used to improve Google's
  products; quotas per model; 429 retried + logged as `rate_limited`).
- `.env.example` — generation section rewritten for the free tier.
- Tests: `tests/llm-provider.test.ts` (new, 13 tests: config resolution,
  key precedence, baseURL passing via a mocked OpenAI SDK, 429 →
  `rate_limited`, `ai_not_configured` preserved) + 1 pipeline
  `rate_limited` test in `tests/phase4.test.ts` + Phase 2 default
  updated. Suite 161/161, `tsc --noEmit` clean, eslint clean,
  production build green.

**Deploy step (NOT done — needs the Gemini key first):**
1. Create a free key at https://aistudio.google.com/api-keys (Google
   account only, no billing).
2. Set Vercel production env vars: `LLM_BASE_URL`,
   `LLM_MODEL=gemini-3-flash-preview`, `LLM_API_KEY=<key>`.
3. Update the stored AI model in `/admin/settings` to
   `gemini-3-flash-preview` if it still says `gpt-4o-mini` (the live
   settings row was seeded before this switch; new installs already
   default to the Gemini model).
4. Redeploy (`~/workspace/newspulse-deploy/deploy-vercel.py`), then
   approve a topic in `/admin/topics` and click **Generate** — the
   article should land as a draft. If generation reports `rate_limited`,
   the free-tier quota for the day is hit; wait and retry — nothing is
   lost, the topic stays queued.
