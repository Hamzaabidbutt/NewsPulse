# NewsPulse — About / Contact / Privacy pages (DRAFT, not published)

Prepared 2026-12-09 ~09:00 PKT. Why: NewsPulse has no About, Contact or Privacy pages and no ads.txt — all three are needed before Google AdSense will consider the site (see tracking goal `goal_fbcc1c0ac498`). The site code has no such routes yet (`app/` holds only admin, api, category, login, news/[slug]) — these pages still need to be built as Next.js routes and deployed, then linked in the footer.

## What is still missing before AdSense can be submitted
1. **Adam's decision on the contact email** — no public contact email exists yet. Do NOT publish a made-up address. Options: use the Google account already connected to the site (humzii1139@gmail.com) or create a dedicated address. The draft below uses a placeholder.
2. **Whether Adam already has an AdSense account** — still unanswered (one account per person; a second cannot be created). This decides whether the next step is "create account" or "add site to existing account".
3. **ads.txt** — cannot be written yet: it needs the AdSense publisher ID (`pub-XXXXXXXXXXXXXXXX`), which only exists once the account exists. After the account is created, ads.txt is one line: `google.com, pub-XXXXXXXXXXXXXXXX, DIRECT, f08c47fec0942fa0`.

## 1. About — route `/about`
Title: About NewsPulse

NewsPulse is an independent online news publication covering breaking news, technology, business, world news and science.

We publish five fresh, source-checked articles every morning. Every article names its sources, carries a featured image, and passes an editorial quality check before publication. Where a figure is unverified or accounts conflict, we say so in the article rather than presenting one side as fact.

NewsPulse is published daily from Pakistan. Our coverage is global — the stories that matter, reported plainly and checked against the original sources.

## 2. Contact — route `/contact`
Title: Contact NewsPulse

Have a correction, a tip, or a question about an article? We read every message.

- Email: [CONTACT EMAIL — Adam to confirm; candidate is the site's connected Google account]
- Corrections: tell us the article URL and what is wrong, and we will check it against the original source and correct it with a note.
- Advertising and partnerships: use the same email with "Advertising" in the subject line.

We aim to reply within two working days. NewsPulse does not accept payment for editorial coverage.

## 3. Privacy Policy — route `/privacy`
Title: Privacy Policy (last updated 9 December 2026)

NewsPulse respects your privacy. This page explains what we collect and why.

**Reading the site.** You can read NewsPulse without creating an account. We do not ask readers for names, addresses or payment details.

**Cookies and analytics.** The site may use cookies to keep the site working and to understand which articles readers find useful (aggregate traffic statistics only). You can block cookies in your browser settings; the site will still work.

**Advertising.** If we show ads (including through Google AdSense), the ad provider may use cookies to show relevant ads and measure them. You can opt out of personalised advertising in your Google Ads settings or at www.aboutads.info/choices. Google's privacy policy applies to its ad services.

**Contacting us.** If you email us, we use your message only to reply to you and do not share it with anyone else.

**Changes.** If this policy changes, the updated date above will change. Questions about this policy: use the Contact page.

## Implementation notes for the build (main agent)
- Create routes `app/about/page.tsx`, `app/contact/page.tsx`, `app/privacy/page.tsx` using the site's existing layout/typography (see `app/layout.tsx`: title "NewsPulse — Latest News, Breaking Stories & Analysis").
- Add footer links to all three pages (check where the footer lives — likely `components/`).
- Deploy to Vercel, verify all three return 200, then tell Adam. Only then can the AdSense submission step start (pending the account question).
- Do NOT invent a contact email, address or phone number — the placeholder above must be resolved with Adam first.
