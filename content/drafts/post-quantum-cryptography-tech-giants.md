---
seo_title: "Post-Quantum Cryptography: Tech Giants Back the Switch"
meta_description: "Eight tech giants backed the US call to move to post-quantum cryptography. Cloudflare will be fully post-quantum by 2027 — here's what changes for you."
slug: post-quantum-cryptography-tech-giants
primary_keyword: post-quantum cryptography
secondary_keywords:
  - post-quantum encryption
  - NIST PQC standards
  - Project Quantum Leap
  - ML-KEM
  - quantum-safe encryption
category: Technology
tags:
  - Post-Quantum Cryptography
  - NIST
  - Cloudflare
  - Encryption
  - Cybersecurity
author: NewsPulse AI Desk
date_published: 2026-12-04
date_modified: 2026-12-04
featured_image_url: https://upload.wikimedia.org/wikipedia/commons/9/98/A_Wafer_of_the_Latest_D-Wave_Quantum_Computers_%2839188583425%29.jpg
featured_image_alt: "A wafer of D-Wave quantum computers — the hardware behind the quantum threat to today's encryption"
featured_image_credit: "Photo by Steve Jurvetson via Openverse (BY)"
featured_image_source: "Openverse (Wikimedia Commons), CC BY, HEAD 200 verified 2026-12-04"
format: Technology coverage (news + explainer hybrid)
research_sources: thecontext.dev briefing 2026-12-04 (opened); blog.cloudflare.com Project Quantum Leap (opened); anthropic.com joint statement (read); tailscale.com/blog/pqc-key-exchange (read via search); cnn.com (read via search)
ai_overview_found: false (no live Google access; not invented)
---

# Eight Tech Giants Just Backed the Switch to Post-Quantum Cryptography

On December 2, 2026, eight of the world's biggest technology companies — Amazon, Anthropic, Apple, Cloudflare, Google, Microsoft, OpenAI and Oracle — signed a joint statement backing the US government's call to move to post-quantum cryptography as soon as possible. It came one day after the NSA told operators of national security systems to accelerate the switch immediately, and one day before Cloudflare pulled its own deadline for a fully post-quantum network forward from 2029 to 2027.

Three days turned a slow migration into next year's work.

## What is post-quantum cryptography?

Most internet encryption rests on RSA and elliptic-curve cryptography (ECC). They protect everything from bank logins to government secrets, because some maths problems are too hard for ordinary computers to solve in useful time.

A powerful enough quantum computer could solve those problems. Post-quantum cryptography (PQC) replaces RSA and ECC with algorithms built on different maths, believed to stay hard even for quantum computers. NIST has standardised the first of these: ML-KEM for agreeing encryption keys and ML-DSA for digital signatures.

"Post-quantum" does not mean the encryption is built by quantum computers. It means it is designed to survive them.

## What happened this week

- **December 2:** The NSA, the Cybersecurity and Infrastructure Security Agency (CISA) and the White House Office of the National Cyber Director said frontier AI companies had disclosed "recent discoveries that impact the security of some cryptography currently in use." Their assessment: the advances "do not present an immediate and widespread threat." The NSA's advisory the same day told owners of national security systems to "immediately accelerate" the switch.
- **December 2, later:** The eight companies published their joint statement backing the government's guidance.
- **December 3:** Cloudflare announced Project Quantum Leap, Tailscale shipped post-quantum key exchange in v1.106.3, and Mozilla said it is accelerating its transition.

## What the joint statement actually says

The statement is two sentences long:

> "We strongly support the guidance issued by the U.S. government urging organizations to move to the algorithms in the National Institute of Standards and Technology (NIST) Post-Quantum Cryptography (PQC) standards and to accelerate the migration as soon as possible. We are working to support organizations and governments in implementing this change across the internet."

It names no algorithm, sets no deadline, and says nothing about any discovery. The signal is the coordination: eight companies that compete on almost everything agreed on one paragraph, on the same day.

## Cloudflare's 2027 promise

Project Quantum Leap moves Cloudflare's target for a fully post-quantum network from 2029 to 2027. The company says 73% of browser-generated connections already use post-quantum encryption; the unfinished half is authentication — the certificates proving who is on the other end.

| Done by end of… | Milestone |
|---|---|
| 2026 | All key system components, including its internal certificate authority, support post-quantum cryptography |
| Q1 2027 | Ready to issue post-quantum Merkle Tree Certificates (MTCs) |
| Q2 2027 | Post-quantum JWT tokens and post-quantum TLS and SSH on internal and customer-facing interfaces |
| 2027 | All products and internal infrastructure fully post-quantum; critical vendors required to use post-quantum cryptography |

The first MTCs will be free, Cloudflare says, like its earlier post-quantum upgrades. The company has worked on this since 2016, and gives two reasons for the faster date: its own risk review and AI-accelerated research, alongside the government's December 2 statement.

## The claim that set off the alarms

Cloudflare CEO Matthew Prince posted twice about it: "Do not ignore this. Do not underestimate it," he wrote, adding the company had been briefed on something it called "a big deal" but could not share details of yet. In a second post he suggested RSA and ECC may already be compromised.

That is his suggestion, not an established fact, and it sits in tension with the government's own assessment. What is public is the sequence: on November 30, Anthropic posted four papers on lattice mathematics — the maths beneath the new NIST standards — totalling 541 pages. Two days later came the government statement. The discovery itself has not been published.

The honest position: something was disclosed to the government and to at least some of these companies, serious enough to move deadlines — and the public does not know what it is.

## The migration will be hybrid, not a switch-over

Nobody is ripping out RSA and ECC overnight: the migration runs both systems side by side, so a connection stays secure as long as either algorithm holds. Cloudflare already uses this approach — a hybrid called X25519MLKEM768 — and Tailscale's new handshake layers ML-KEM-768 over WireGuard's existing cryptography.

That is why the transition can move fast without breaking the internet: old clients keep working, new ones get the stronger handshake.

## Who else is already moving

Tailscale shipped post-quantum key exchange in v1.106.3 on December 2: WireGuard handshakes between two devices running v1.106 or later add an ephemeral ML-KEM-768 key agreement step. It switches on automatically; older clients keep the old handshake. It guards against traffic recorded today and decrypted years from now. Cryptographer Deirdre Connolly reviewed the protocol change, Tailscale says.

## What this means for you

For most people: nothing to do today, and no reason to panic. The encryption protecting your browsing, messaging and banking is not about to stop working.

The urgency is a threat with a long fuse: traffic recorded today can be stored and broken later — the "harvest now, decrypt later" problem. Data that must stay private for years needs post-quantum encryption now, even if no machine can break today's encryption yet.

What changes for you, in practice:

- Your browser, VPN and apps will pick it up in ordinary software updates, and website certificates will change over the next two years as providers start issuing post-quantum certificates. You will not need to do anything.
- If you run a business, the work is an inventory: find where your systems use RSA or ECC — TLS, VPNs, signed software, stored backups — and ask vendors for their post-quantum dates.

## What happens next

Cloudflare's first checkpoint is the end of this year, with post-quantum certificates in early 2027. Government systems face the earliest deadlines: under the NSA's CNSA 2.0 suite, new national security purchases must use post-quantum algorithms from 2027, legacy systems by 2030, according to reporting on the advisory. The UK targets 2031 for top-priority work and 2035 for full migration; the EU, 2030 for critical infrastructure.

The eight companies have promised to help organisations and governments switch, with no shared timetable published. The missing piece remains the discovery itself: until the government or the AI labs publish what was found, the industry migrates on a warning rather than a public result.

---

## Frequently asked questions

### What is post-quantum cryptography?

Encryption designed to resist attacks from quantum computers. It replaces RSA and elliptic-curve cryptography with algorithms based on maths problems — such as lattice problems — that are believed to stay hard even for quantum machines. The NIST standards for it are ML-KEM and ML-DSA.

### Is RSA already broken?

There is no public evidence that it is. Cloudflare CEO Matthew Prince suggested RSA and ECC may already be compromised, but that is his suggestion, not a confirmed fact. The US government says recent advances do not present an immediate and widespread threat.

### What is Cloudflare's Project Quantum Leap?

Cloudflare's plan to make its entire network fully post-quantum by 2027, two years earlier than its previous 2029 target. It covers every product and its internal infrastructure, with post-quantum certificates from early 2027 and a requirement that critical vendors follow the same timeline.

### Do I need to do anything right now?

For most people, no. Keep your software updated; browsers, VPNs and apps will adopt post-quantum encryption through normal updates. Businesses should inventory where they use RSA or ECC and ask vendors for their migration dates.

### What are ML-KEM and ML-DSA?

NIST-standardised post-quantum algorithms. ML-KEM is used to agree encryption keys between two parties; ML-DSA is used to create digital signatures. They are the algorithms the joint statement urges organisations to adopt.

### When will the whole internet be post-quantum?

There is no single date. Cloudflare targets 2027 for its own network, and government systems face the earliest deadlines. Full migration across the internet will take years.

---

## Sources and references

1. The Context — "AI Frontier Daily Briefing: 2026-12-04" — https://thecontext.dev/en/briefing/2026-12-04/
2. Anthropic — "Joint statement on transition to post-quantum cryptography" — https://www.anthropic.com/news/joint-statement-post-quantum-cryptography
3. Cloudflare Blog — "Project Quantum Leap: Cloudflare will be fully post-quantum in 2027" — https://blog.cloudflare.com/project-quantum-leap
4. Tailscale Blog — "Post-quantum key exchange in Tailscale v1.106" — https://tailscale.com/blog/pqc-key-exchange
5. CNN — "'Do not ignore this': World's biggest tech, AI firms urge adoption of advanced encryption" — https://www.cnn.com/2026/12/03/business/encryption-threat-post-quantum-computing-intl

## Related coverage on NewsPulse

- [Google Launches Gemini 4 Live and Gemini 4 Live Translate](https://newspulse-news.vercel.app/news/google-launches-gemini-4-live-and-gemini-4-live-translate-with-faster-voice-responses) — the latest AI developments from Google.

## Structured data (NewsArticle JSON-LD, for the publisher)

```json
{
  "@context": "https://schema.org",
  "@type": "NewsArticle",
  "headline": "Eight Tech Giants Just Backed the Switch to Post-Quantum Cryptography",
  "description": "Eight tech giants backed the US call to move to post-quantum cryptography. Cloudflare will be fully post-quantum by 2027 — here's what changes for you.",
  "image": "https://upload.wikimedia.org/wikipedia/commons/9/98/A_Wafer_of_the_Latest_D-Wave_Quantum_Computers_%2839188583425%29.jpg",
  "datePublished": "2026-12-04",
  "dateModified": "2026-12-04",
  "author": {"@type": "Organization", "name": "NewsPulse AI Desk"},
  "publisher": {"@type": "Organization", "name": "NewsPulse", "url": "https://newspulse-news.vercel.app"}
}
```
