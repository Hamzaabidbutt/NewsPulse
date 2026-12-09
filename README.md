# NewsPulse — Automated News Publishing Platform

A premium editorial news site: breaking news, 12 categories, SEO-first
article pages, a newsletter — plus a staff admin dashboard for topics,
articles, automation settings and analytics — built on Next.js 16,
MongoDB Atlas (Mongoose, database `news`) and NextAuth credentials auth.

**Live:** https://automated-news-platform-two.vercel.app
(admin: https://automated-news-platform-two.vercel.app/admin).
First two articles are published live. See `docs/DELIVERY.md` (Phase 6)
for the production handover, admin credentials, and the remaining
manual steps — in short: add `OPENAI_API_KEY` before generation can
run, and note that the daily cron only creates the job (press **Run
now** in `/admin/settings`, use an external scheduler, or upgrade to
Pro for fully automatic daily publishing).

## Quick start

```bash
# Start local MongoDB (cached binary; Atlas is deploy-time only)
~/.cache/mongodb-binaries/mongod-x64-ubuntu-8.2.6 \
  --dbpath ./.local-mongo --bind_ip 127.0.0.1 --port 27017 --fork \
  --logpath ./logs/mongod.log

cp .env.example .env.local   # fill in MONGODB_URI + NEXTAUTH_SECRET
npm install
npm run seed:categories      # creates only the 12 categories
npm run seed:defaults        # transparent "NewsPulse AI Desk" author + automation settings
npm run dev                  # http://localhost:3000
```

Create the first admin (optional until the Phase 2 admin UI lands):

```bash
ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD='...' npm run seed:admin
```

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server on http://localhost:3000 |
| `npm run build` | Production build (4 GB heap) |
| `npm run start` | Serve the production build |
| `npm test` | Vitest unit tests |
| `npm run lint` | ESLint |
| `npm run seed:categories` | Seed the 12 categories (idempotent) |
| `npm run seed:defaults` | Seed the AI Desk author + automation settings (idempotent) |
| `npm run seed:admin` | Create the first admin user |

## Routes

- `/` — homepage (ticker, hero, trending, latest, category sections, most-read, newsletter)
- `/category/[slug]` — category listing with pagination
- `/news/[slug]` — article page (SEO meta, TOC, JSON-LD, related, share)
- `/login` — staff sign-in (redirects to `/admin`)
- `/admin` — dashboard (overview, topics, articles, settings, analytics)
- `/admin/topics` — trend management (approve/reject, manual add, dedupe)
- `/admin/articles` — article management (create/edit/preview/publish/schedule/delete)
- `/admin/settings` — automation settings (admin only)
- `/admin/analytics` — articles by category, daily activity, top articles; Google Search Console not connected yet
- `/admin/google` — connect a Google account for Search Console; new articles are submitted for indexing by the daily job (URL Inspection API)
- `/admin/indexing` — every indexing submission (submitted / indexed / pending / failed / skipped) with a retry button
- `/sitemap.xml`, `/news-sitemap.xml`, `/robots.txt`, `/rss.xml`
- `/api/health`, `/api/newsletter`, `/api/admin/*` (staff API, auth + role checks)

## Docs

See `docs/DELIVERY.md` for the stack rationale, decisions log, env table,
production handover (Phase 6), Google Search Console setup (Phase 7),
and what the next phase needs to know.

## Google Search Console (Phase 7)

The daily job submits each newly published article for indexing via the
Search Console URL Inspection API (inspect + requestIndexing) — see
`docs/DELIVERY.md` (Phase 7) for the manual steps Adam still has to do
(Google Cloud OAuth client, `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`
Vercel env vars, connect his account in `/admin/google`, verify the
property). Until then `/admin/google` honestly shows "not connected"
and every indexing attempt is recorded as `skipped: GSC not connected`
— never faked as submitted. Env vars: `GOOGLE_CLIENT_ID`,
`GOOGLE_CLIENT_SECRET`, `ENCRYPTION_KEY` (refresh-token encryption,
`openssl rand -base64 32`), `GOOGLE_SITE_VERIFICATION` (meta-tag
verification token from Search Console). The Google Indexing API is
**not** used: it is officially only for JobPosting and BroadcastEvent
pages, not news articles.

## Deploy

```bash
python3 ~/workspace/newspulse-deploy/deploy-vercel.py   # production, waits for READY
```

The script uploads the working tree as-is (including uncommitted
files) via the Vercel REST API — check `git status` first.
