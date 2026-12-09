---
title: "OpenAI Says Its AI Has Disproved the Smooth 4D Poincaré Conjecture — But Mathematicians Have Only Just Started Checking"
seo_title: "OpenAI Says AI Disproved the 4D Poincaré Conjecture"
seo_description: "OpenAI says an unreleased AI model disproved the smooth 4D Poincaré conjecture. Software checkers accepted the core proof, but human review has barely begun."
seo_keywords: ["Poincaré conjecture", "exotic four-spheres", "OpenAI AI maths", "Khovanov homology", "four-dimensional", "Lean proof", "topology"]
tags: ["OpenAI", "Poincaré conjecture", "exotic spheres", "topology", "AI research", "Lean"]
category: "Artificial Intelligence"
featured_image: "https://upload.wikimedia.org/wikipedia/commons/thumb/6/6b/Spindle_torus_apple_lemon.png/1280px-Spindle_torus_apple_lemon.png"
featured_image_alt: "A spindle torus, a doughnut-shaped surface from topology — the branch of mathematics behind the Poincaré conjecture"
featured_image_credit: "Cmglee / Wikimedia Commons (CC BY-SA 4.0)"
---

## What OpenAI claims — and what it has not proved

OpenAI says one of its unreleased AI models has disproved the smooth four-dimensional Poincaré conjecture, the last open case of a problem family that dates back to 1904. If the claim survives scrutiny, it would close a chapter of mathematics that has resisted human efforts for more than 60 years.

That "if" is doing a lot of work. The claim was announced on 4 December in six manuscripts totalling 465 pages, signed only "OpenAI". The papers have not been peer reviewed, and independent human verification has only just begun. "We've just started to look at the details," Paul Wedrich, a mathematician at the University of Hamburg, told Nature.

By 6 December, though, three independent software checkers had accepted a formal Lean proof of the core statement — that at least one exotic four-sphere exists. That check, run by the Go Check Yourself project, covers only the core claim, not the full 177-page lead paper or the stronger claim of infinitely many spheres.

## What is an exotic four-sphere?

Topology studies shapes up to stretching and bending, like deforming a rubber sheet without tearing it. Two spaces are "topologically the same" if one can be stretched into the other without cutting or gluing.

A four-dimensional sphere is the surface of a ball in five-dimensional space. The smooth Poincaré conjecture asked whether every four-dimensional space that is topologically the same as the standard four-sphere must also be smoothly the same as it — matched up with no kinks, so calculus works identically on both.

An "exotic" four-sphere passes the rubber-sheet test but fails the smoothness test. OpenAI says its model built infinitely many of them; if even one is confirmed, the conjecture is false.

## How the AI says it did it

The 177-page lead paper, "Exotic four-spheres detected by Khovanov homology", builds candidate spheres from pieces derived from knots, then uses Khovanov homology — a calculation invented in the 1990s to study knotted loops — to show they differ from the standard sphere. The four-dimensional version, known as skein lasagna modules, was developed by Morrison, Walker and Wedrich in 2019. "I suppose humans would have gotten there eventually, but it seems AI is much better with difficult computations," Robert Gompf, a topologist at the University of Texas at Austin, told Nature.

Crucially, OpenAI says there are two independent constructions. A second route uses counts of "nonabelian monopoles", solutions to equations borrowed from physics, rather than knot theory.

The companion papers go further, claiming infinitely many distinct varieties, the exact Yamabe invariant of one sphere, and that the spheres are not finitely generated under connected sum. A sixth paper claims a smoothly knotted two-sphere inside the standard four-sphere, which would also disprove the smooth unknotting conjecture for two-knots.

## The machine check: what Lean actually verified

Alongside the papers, OpenAI posted a formal proof in Lean, a language in which every logical step is software-checked. But it is narrow: it proves only that the smooth Poincaré conjecture is false in dimension four — that at least one exotic four-sphere exists — and it follows the monopole route, not the 177-page Khovanov argument.

OpenAI's own pull request added a caveat: "Lean and Comparator were not run as part of preparing this PR." Outsiders ran them instead. On 6 December, the Go Check Yourself project reported that it had rebuilt the proof and run it through three software checkers — Lean's own kernel and two independent implementations — and all three accepted it. The project also confirmed that the formal statement actually matches the mathematical problem, a step where formal proofs can quietly go wrong.

That is real progress, but the Khovanov route, the "infinitely many" claim and the computed invariants are still not formally verified. Kim Morrison of the Lean Focused Research Organization, who co-developed the skein lasagna method, is formalising the lead paper separately, and that project still lists open work. On 7 December, Google DeepMind's Formal Conjectures catalogue listed the conjecture as disproved, citing two unrefereed preprints — a catalogue entry, not a verdict.

## A century of trying

Henri Poincaré asked the original question in 1904, about three-dimensional spaces: if every loop in a closed space can be shrunk to a point, must the space be a sphere? Grigori Perelman proved that case in 2002–2003, earning a Fields Medal and a $1 million Millennium Prize, both of which he famously declined. The prize was for the three-dimensional case — none is attached to the four-dimensional smooth one.

The other dimensions fell one by one: Stephen Smale settled five dimensions and higher in 1961, and Michael Freedman proved the topological four-dimensional case in 1982. But stretching is not smoothing, and the smooth question stayed open. Exotic spheres were already known in higher dimensions — John Milnor found them in seven dimensions in 1957 — which made the four-dimensional holdout all the more tantalising.

Earlier human attempts failed: candidate Cappell–Shaneson spheres turned out to be standard, and proposed knots did not work. That history is why mathematicians are both interested and cautious.

## Why mathematicians are cautious

OpenAI itself urges restraint: its repository calls the manuscripts "raw research data, rather than polished academic papers", its README warns some unformalised results "could have issues", and three manuscripts from an earlier release were withdrawn.

Ciprian Manolescu of Stanford, whose work the papers build on, told Nature he is "excited" by the new ideas. Neither he nor Wedrich has said the proof is correct. Nature also reported that Levent Alpöge, a mathematician at Anthropic, obtained similar results but chose not to post them.

OpenAI says most manuscripts came from the same unreleased model, at about three hours of ChatGPT Pro thinking compute each, drawn from around 4,000 posed problems. The model has not been named.

## Why it matters beyond mathematics

Most people will never touch four-dimensional topology. But the pattern — a model producing a 465-page argument overnight, software checking one key sentence within 48 hours, and human experts needing weeks or months to read the rest — is the same pattern now facing every field where AI generates work faster than people can review it.

If the proof survives, it will be one of the clearest signs yet that frontier models can produce original, checkable work at the edge of human knowledge. For now, the honest summary is the one Wedrich gave: the checking has barely begun.

## Frequently asked questions

### Has the Poincaré conjecture been solved?

The original three-dimensional conjecture was solved by Grigori Perelman in 2002–2003. What OpenAI claims to have disproved is the smooth four-dimensional version, a different and previously open case. The claim is not yet verified by human mathematicians.

### What is an exotic sphere?

A space that is topologically the same as a standard sphere — it can be stretched into one without tearing — but cannot be matched to it smoothly, without kinks. Exotic spheres were already known in seven dimensions and above; four dimensions was the last open case.

### What did the Lean software check actually prove?

Three independent checkers accepted a formal proof that at least one exotic four-sphere exists, using the monopole route. The 177-page Khovanov argument, the claim of infinitely many exotic spheres and the computed invariants have not been machine-checked or human-verified yet.

## Sources

- "OpenAI claims another maths breakthrough as Poincaré conjecture falls to AI" — Nature — https://www.nature.com/articles/d41586-026-03994-0
- "OpenAI Says Its AI Model Has Disproved the Smooth 4D Poincaré Conjecture" — Arageek — https://www.arageek.com/en/openai-says-its-ai-model-has-disproved-the-smooth-4d-poincare-conjecture
- "OpenAI's AI overturns smooth 4D Poincaré conjecture after 100 years" — DongA Science — https://dongascience.com/en/news/81269
- "OpenAI's Exotic Four-Sphere: Poincaré Claim Passes Lean Checks" — Let's Data Science — https://letsdatascience.com/blog/software-accepts-openai-exotic-four-sphere-465-pages
- "Poincaré Conjecture: OpenAI's Exotic 4D Sphere Calculus Proof Passes Independent Checks" — WinBuzzer — https://winbuzzer.com/2026/12/07/openais-exotic-4d-sphere-proof-passes-independent-software-checks/
