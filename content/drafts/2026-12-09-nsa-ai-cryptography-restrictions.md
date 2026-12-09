---
title: "NSA Weighs Restrictions on AI Cryptography Research as Labs Pause Work"
seo_title: "NSA Weighs Restrictions on AI Cryptography Research"
seo_description: "The NSA is weighing security clearances and limits on AI-powered cryptography research after Google, OpenAI and Anthropic paused the work at its request."
primary_keyword: "NSA AI cryptography"
secondary_keywords: "AI code-breaking, encryption research, OpenAI Anthropic, post-quantum, security clearance"
category: Artificial Intelligence
slug: "nsa-ai-cryptography-restrictions"
seoKeywords: ["NSA", "AI cryptography", "encryption research", "OpenAI", "Anthropic", "Google", "post-quantum", "security clearance", "code-breaking", "cryptography"]
featured_image_url: "https://upload.wikimedia.org/wikipedia/commons/b/bc/Public_key_encryption_keys.png"
featured_image_credit: "\"Public key encryption keys\" by Johannes Landin, licensed under CC BY-SA, via Wikimedia Commons / Openverse"
---

The US National Security Agency is weighing sweeping restrictions on AI-powered cryptography research — including security clearances for industry researchers, limits on what commercial AI models may probe, and a first look at any major code-breaking finding — after asking Google, OpenAI and Anthropic to pause the work. The news, reported exclusively by Reuters on Sunday 6 December, is the sharpest escalation yet in a week that has already shaken confidence in the encryption protecting the internet. No encryption in use has been shown broken.

The proposed rules, described to Reuters by two people familiar with the matter who spoke on condition of anonymity, would mark the most stringent US restriction on cryptographic technology since the 1990s, when Washington tried — and ultimately failed — to control the use and export of advanced encryption programs. But much about the plan remains unknown: Reuters could not determine whether the proposals would become formal government requirements, how they would be imposed, which agency would police them, or how widely they would apply.

## What the NSA is considering

According to the Reuters report, the potential rules have three main elements. First, people in the AI industry doing sensitive cryptography work would need US government-issued security clearances. Second, steps would limit the ability of commercial AI models — and their users — to find weaknesses in cryptographic algorithms. Third, the NSA would get a first look at any significant findings from AI-backed code-breaking work before anyone else.

The agency has already shared the proposed rules with AI companies, the sources said. Reuters also noted that it could not establish how a security clearance requirement would be enforced. Such requirements are often imposed on private-sector employees doing sensitive US government work, but they have rarely been used to restrict theoretical science — and it is not clear how they would apply to research done by global teams.

The NSA, Anthropic and Google did not respond to Reuters' requests for comment. OpenAI referred Reuters to the joint statement it issued with Anthropic on Saturday 5 December and declined further comment — but its chief executive, Sam Altman, told a podcast broadcast on Sunday that the government was right to call the shots around code-breaking research, which he described as a "huge national security issue."

"Encryption is a little bit of special case because the government has such a strong interest here," Altman told an episode of "The a16z Show". He said figuring out how such sensitive work was conducted, and "who sees what when", was "the kind of decision that the government correctly has decided they get to make."

## The pause is already in place

All three companies have already stopped the work at the NSA's request, according to the report — and the pause at Google, and the NSA's plans for stricter rules, had not previously been reported.

Google effectively brought its cryptography research to a standstill in November, the sources said. Anthropic has been in a holding pattern on such work since October, according to one source — a pause that has now cost it nearly two months. OpenAI paused after The Information reported on 30 November that it had halted work on potential cryptography breakthroughs. The New York Times reported on 3 December that the pauses at OpenAI and Anthropic came at the NSA's request.

The sequence of events behind the pause unfolded fast. On 2 December, the NSA and a group of leading technology companies announced that one or more important cryptographic protocols were weaker than previously believed, and called for a faster switch to post-quantum encryption. On 5 December, OpenAI and Anthropic said in a joint statement that their researchers, testing unreleased frontier models, had independently found mathematical weaknesses in some of the cryptography that protects the internet — and that they were adding safeguards to stop their models helping to develop new attacks on widely used cryptography. They did not publish their methods, and they have not named the affected algorithms.

## What has — and has not — been broken

The careful wording matters. Nothing published so far says any encryption in everyday use is broken today, and neither company has named a specific cipher or system as cracked. The companies say the weaknesses sit in the underlying mathematics, have always existed, and are not an immediate threat to the public — and that the post-quantum standards set by the US National Institute of Standards and Technology do not share them.

That has not stopped the speculation. Cryptographer Filippo Valsorda has read the NSA's list as covering the widely used algorithms P-256, X25519 and Ed25519, but the NSA has not confirmed that reading, so it should be treated as an inference, not a fact. And no break of RSA — or of any encryption in use — has been made public.

The uncertainty itself is now part of the story. Ethereum co-founder Vitalik Buterin said on Sunday that the cryptography behind the network's validators was "no longer comfortably safe", and complained of having to make decisions based on "whisper networks". "Every day that Ethereum stays on elliptic curves, is a day that its security depends on trusting that the frontier labs and the whisper networks are not deceiving us by hiding attacks from us," he wrote.

The disclosure also rattled markets. Bitcoin fell below $49,000 on Friday for the first time since February 2024, and was trading around $46,600 on Sunday afternoon, down more than 20% over the past week. Google and Mozilla have announced plans to accelerate their moves to more advanced encryption standards.

## The pushback: "no way to maintain a monopoly over math"

Not everyone thinks the NSA's plan can work — or should. Independent cybersecurity expert Christopher Soghoian told Reuters the effort was doomed to fail because foreign AI companies would freely carry out the research American firms could not.

"The US government nationalizing AI-enabled encryption research will not protect national security," Soghoian said. "There is no way to maintain a monopoly over math."

The practical problems are real. US AI companies employ foreign experts around the world, and would either have to seek exemptions or restrict key research to American staff if the rules took effect. One source said some non-American cryptographers face the prospect of seeing their own work classified in such a way that they themselves would be forbidden from accessing it. And the Commerce Department — historically the arm of the US government that has guarded against the proliferation of American technology and cryptography — did not respond to a request for comment.

There is also a strategic worry: the pause may be handing rivals time. One source said some estimates put the power and abilities of China's AI models at only around 90 days behind their American counterparts, while leading American AI firms sit at what the source called a virtual standstill. AI researchers and cryptographers have voiced frustration at the pause, according to the sources, and one said Anthropic's researchers were privately extremely frustrated at having to stop work for the last couple of months.

OpenAI and Anthropic made the same argument in their joint statement: "AI is advancing quickly, and American labs are not the only research labs," they wrote, adding that "slowing legitimate research will not prevent adversaries from making similar discoveries."

There is a trust question, too. The NSA plays an important role in protecting American networks, but its espionage focus has historically led to worries that the agency would use its knowledge of cryptographic weaknesses to spy on others rather than fix or replace unsafe algorithms.

"The problem with the NSA is you never know whether it is the sword or the shield calling the shots," Soghoian said.

## What happens next

The immediate question is whether the NSA's proposals become formal rules at all — and if they do, what form they take, who enforces them, and how far they reach. None of that is settled, and Reuters could not establish the answers.

For the labs, the next milestone is their own migration: Anthropic and OpenAI have said they are bringing their move to post-quantum cryptography forward to the first half of 2027, with critical systems finishing earlier. Google and Mozilla are accelerating their own switches.

The deeper question is whether the pause holds, and for how long. The companies have accepted the NSA's request for now, and Altman has publicly backed the government's role. But the frustration inside the labs, the competitive clock with China, and the open doubts about enforceability all point the same way: this is the start of a fight over who controls AI's ability to break encryption, not the end of it.

## Frequently Asked Questions

### Is my online banking or email encryption broken now?

No. Anthropic and OpenAI say the weaknesses are in the underlying mathematics, have always existed, and are not an immediate threat to the public. No encryption in everyday use has been shown broken, and no specific cipher has been named as cracked.

### Has the NSA actually imposed these restrictions?

Not as far as is publicly known. Reuters reported on 6 December that the NSA is "weighing" the rules and has shared them with AI companies — but it could not determine whether they would become formal government requirements, how they would be imposed, or which agency would police them.

### Which algorithms are affected?

The companies have not named them. Cryptographer Filippo Valsorda has read the NSA's list as covering P-256, X25519 and Ed25519, but the NSA has not confirmed that reading, so it remains an inference. Do not treat any algorithm list as confirmed.

### Why are Google, OpenAI and Anthropic pausing their cryptography research?

At the NSA's request. Google effectively stopped its cryptography research in November, Anthropic has been in a holding pattern since October, and OpenAI paused after reports of its halt emerged on 30 November. The New York Times reported on 3 December that the pauses at OpenAI and Anthropic came at the NSA's behest.

### When will the labs move to post-quantum cryptography?

Anthropic and OpenAI say they are bringing their migration forward to the first half of 2027, with critical systems finishing earlier. Google and Mozilla have also announced plans to accelerate their switches to more advanced encryption standards.

## Sources

- "Exclusive-US NSA weighing restrictions on AI-powered cryptography work" — Reuters (Thomson Reuters), 6 December 2026. https://cpanel.mwcradio.com/news/articles/2026/dec/06/exclusive-us-nsa-weighing-restrictions-on-ai-powered-cryptography-work/1561151/?refer-section=business
- "NSA weighs restrictions on AI-powered cryptography research as Google, OpenAI and Anthropic pause work: Reuters" — The Block, 6 December 2026. https://www.theblock.co/news/regulation/2026-12-06-nsa-weighs-restrictions-on-ai-powered-cryptography-research-as-google-openai-and-anthropic-pause-work-reuters-450823
- "NSA told AI labs to halt AI-enabled encryption research as it mulls tighter restrictions" — SiliconANGLE, 6 December 2026. https://siliconangle.com/2026/12/06/nsa-told-ai-labs-to-halt-ai-enabled-encryption-research-as-it-mulls-tighter-restrictions/
