---
title: "AI Models Found Flaws in Internet Cryptography"
seo_title: "AI Models Found Flaws in Internet Cryptography"
seo_description: "Anthropic and OpenAI say unreleased AI models found mathematical weaknesses in internet cryptography. Both will switch to post-quantum standards by mid-2027."
primary_keyword: "AI cryptography"
secondary_keywords: "post-quantum crypto, Anthropic OpenAI, internet security, quantum encryption, AI models, cryptography flaws"
category: Artificial Intelligence
featured_image_url: "https://upload.wikimedia.org/wikipedia/commons/9/98/A_Wafer_of_the_Latest_D-Wave_Quantum_Computers_%2839188583425%29.jpg"
featured_image_credit: ""A Wafer of the Latest D-Wave Quantum Computers" by Steve Jurvetson, licensed under CC BY 2.0, via Wikimedia Commons / Openverse"
---

In a joint statement published on Friday 5 December, Anthropic and OpenAI revealed that researchers testing their unreleased frontier models had independently found mathematical weaknesses in some of the cryptography that protects the internet. The twist is who found them: the AI models themselves.

Both companies say the flaws sit in the underlying mathematics, have always existed, and are not an immediate threat to the public. The findings do not affect the post-quantum standards set by the US National Institute of Standards and Technology (NIST), the statement adds — and the companies are now moving their own systems to those standards far faster than planned.

## What the two companies actually found

The statement is deliberately short on technical detail, and that is by design. Anthropic and OpenAI say they have restricted access to the findings, tightened security around their most capable models, and are not publishing their methods or the exact timelines of the discoveries. No specific cipher or system is named as cracked, and nothing in the statement suggests any encryption in everyday use is broken today.

What is clear is the sequence of events. Over recent months, researchers at each company were testing unreleased models for their cryptographic capabilities — probing what the systems can do before they are released. Separately, and without knowledge of each other's work, both teams found weaknesses in some of the cryptographic systems that protect internet communications. Both companies promptly reported the findings to the US government and have been working closely with officials since, including on what to disclose and when.

The US government referred to the discoveries in its 2 December announcement on post-quantum cryptography. That announcement, backed by eight technology companies, called for a faster move to post-quantum standards. The 5 December statement from Anthropic and OpenAI is a separate development: it explains where the urgency came from.

## The timeline moves to the first half of 2027

Both companies say they strongly support the government's call to speed up the move to post-quantum cryptography, whose standards rely on different mathematical principles that do not share the same weaknesses. They are now, in their words, "aggressively bringing forward" the migration of their own systems — from a schedule measured in several years to the first half of 2027, with critical systems finishing migration earlier.

The accelerated timetable is the clearest signal of how seriously the two labs take the findings. Post-quantum cryptography is designed to resist attacks from future quantum computers, but the statement makes a different point: the new standards use different maths, so they are not exposed to the weaknesses the models found in today's systems.

The companies also say they are increasing safeguards around their commercial and internal models to prevent them from helping to develop new attacks on widely used cryptography. Their argument, echoed in the statement, is that testing models' cryptographic capabilities before release — and finding weaknesses early — gives defenders time to act. As the statement puts it, systems earn trust by surviving repeated attempts to break them.

## Why the labs are talking about this now

The statement addresses the obvious question: if the weaknesses are not an immediate threat, why announce them at all? The answer the companies give is that AI is advancing quickly, and American labs are not the only research labs. Slowing legitimate research, they argue, will not prevent adversaries from making similar discoveries — a point the statement attributes to Turing Award-winning cryptographer Shafi Goldwasser, who wrote on the subject this week.

In other words, the disclosure is a warning shot rather than an alarm bell. The flaws exist in the maths, they have always existed, and the practical response is the same one the US government set out on 2 December: move to post-quantum standards, and move faster. Anthropic and OpenAI are now putting their own deadline on that move — mid-2027 — and the rest of the industry will be watching whether others follow.

## In the same week: a publisher lawsuit against OpenAI revived

Separately, on Thursday 4 December, the US Court of Appeals for the Second Circuit vacated the dismissal of a lawsuit brought by publishers Raw Story Media and AlterNet Media against OpenAI, and sent the case back to the lower court with directions to let the publishers file an amended complaint.

The publishers allege OpenAI removed copyright management information — details such as author names, titles and copyright notices — from their news articles before using copies of the articles to train ChatGPT, in violation of the Digital Millennium Copyright Act. A district court had dismissed the case for lack of standing and refused to let the publishers amend it.

The appeals court, in a 2–1 decision, accepted the publishers' argument that OpenAI's method of removing the information — known as "text extraction," which copies an article's text away from its byline and copyright notice — amounts to unauthorised copying, a traditionally recognised form of copyright harm. That, the court said, plausibly gives the publishers standing to bring the claim. Judge Jacobs dissented.

The ruling decides nothing about whether OpenAI actually broke the law. It only means the publishers get to argue their case in court. The case now returns to the Southern District of New York, where the publishers can file their amended complaint.

## What happens next

For Anthropic and OpenAI, the next milestone is their own migration: critical systems moving to post-quantum cryptography first, with the full switch aimed at the first half of 2027. For the wider industry, the open question is whether other labs and major technology companies announce similar timelines — and whether the US government's post-quantum push, already backed by eight tech giants, now gathers more urgency behind it.

One thing the statement makes plain: the models that found these weaknesses are not yet public. The companies are testing what their most capable systems can do before releasing them — and what they found is now shaping how fast the internet's defences need to change.

## Frequently Asked Questions

### Is my online banking or email encryption broken now?

No. Anthropic and OpenAI say the weaknesses are in the underlying mathematics, have always existed, and are not an immediate threat to the public. Nothing in the statement says any encryption in everyday use is broken today.

### What is post-quantum cryptography?

It is a set of encryption standards designed to protect information against attacks from powerful future quantum computers. The NIST-standardised post-quantum algorithms use different mathematical principles from today's widely used cryptography, and according to the joint statement they do not share the weaknesses the AI models found.

### Did the AI models break the encryption themselves?

The statement says researchers found the weaknesses while testing unreleased models — the models' capabilities surfaced flaws in the maths behind some cryptographic systems. The companies have not published their methods, so the exact role of the models in each discovery is not public.

### When will Anthropic and OpenAI finish moving to post-quantum cryptography?

Both companies say they are bringing their migration forward to the first half of 2027, with critical systems finishing earlier. Previously, the move had been scheduled over several years.

## Sources

- "Joint statement from Anthropic and OpenAI on recent advances in cryptography" — Anthropic, 5 December 2026. https://www.anthropic.com/news/joint-statement-cryptography
- "AI News Today – Top 5 AI Updates | December 6, 2026" — AI Edge Insights, 6 December 2026. https://aiedgeinsights.com/ai-news-today-december-6-2026-openai-anthropic-google-and-youtube-lead-5-major-ai-updates/
- "In re: OpenAI, Inc. Copyright Litigation, No. 25-1756 (2d Cir. Dec. 4, 2026)" — LexFed. https://www.lexfed.com/cases/2000170359/in-re-openai-inc-copyright-lit
