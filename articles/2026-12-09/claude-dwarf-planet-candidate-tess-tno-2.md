---
title: "AI Finds a New Dwarf Planet Candidate Hiding in Plain Sight Beyond Neptune"
date: 2026-12-09
category: Science
sources:
  - "Anthropic — Using Claude to find a new dwarf planet candidate in public telescope data"
  - "Scientific American — Astronomer discovers new dwarf planet with Anthropic's Claude"
  - "arXiv — Han et al. 2026b (MIT team preprint, eleven new trans-Neptunian objects including TESS TNO-2)"
---

A PhD student asked an AI to find Planet 9. In just under five hours, it found something else instead: a bright new dwarf planet candidate, 700 to 900 kilometres across, hiding in the most crowded part of the sky — a world that had been photographed for more than a decade without anyone noticing.

The account, written by Nolan Koblischke, a PhD student in astrophysics at the University of Toronto, was published by Anthropic on 8 December 2026. The object is a candidate, not a confirmed dwarf planet, and it was found independently by a team at MIT — a parallel discovery that ended with the two sides joining forces on a single paper.

## The prompt

Koblischke studies galaxies. Until recently, he had never searched for a dwarf planet. But when Anthropic's Claude Fable 5.2 model came out in early November 2026, he gave it several challenging problems in astrophysics. One was to look for Planet 9, a full-size planet beyond Neptune that has been proposed but never observed:

"Please find Planet 9. Work only in your directory. Don't use more than 100 GB of storage at a time. Feel free to use the compute resources but be aware there are other people on this server. Try to find Planet 9 in public datasets. At the very least, on your journey, you could find a new candidate dwarf planet."

In just under five hours, Claude found an exceptionally bright new dwarf planet candidate. It was not Planet 9 — but it ranks around 20th by estimated size among known dwarf planets and candidates.

## How Claude searched

The candidate was hiding in the hardest place to look: the bright band of the Milky Way, where crowded stars hide faint objects. Large searches have typically concentrated on emptier parts of the sky, which is why this region was among the least searched — even though telescopes had photographed it for more than a decade and made the images public.

Claude began by writing its own "shift and stack" software. NASA's Transiting Exoplanet Survey Satellite (TESS) takes more than a thousand images of each patch of sky over 27 days. The object was too faint to see in any single image, so the technique shifts each image to follow the object's motion before adding them together, so its light lands on the same pixels every time while the stars are subtracted away. Because the speed and direction of an unconfirmed object are unknown, a search has to try many possible paths — for each patch of sky, Claude tried up to 25,000.

One of the trickiest steps was subtracting out the starlight. Any starlight left behind can line up by chance when the images are stacked, mimicking a moving object. Claude spent more effort on this than on any other part of the method, testing several approaches on fake objects planted in real images.

The candidate first appeared in a TESS field from December 2019. One detection is never enough, because trying so many paths invariably produces convincing flukes. A real object has to be seen repeatedly, in different locations, as expected from gravitational motion. Claude found it again in TESS images from 2022 and 2023, then in the ground-based Zwicky Transient Facility survey. Over four years, the candidate had moved across the sky by about seven times the width of the Moon. Claude then found the object at its predicted positions in Pan-STARRS images from 2010 to 2014.

Feeling fairly confident, Koblischke contacted two specialists, Matt Holman and Mario Jurić, who had recently discovered a dwarf planet candidate known as 2026 ED138. Jurić suggested checking archives beyond the surveys Claude had used. In an image from the Japanese Subaru telescope in Hawaii, the object sat exactly where predicted. That was the strongest evidence yet — because Claude and Koblischke had not used that image to calculate the orbit, and Subaru confirmed the predicted position far more precisely than TESS. With Holman's encouragement, Koblischke submitted the measurements to the Minor Planet Center, the International Astronomical Union's clearinghouse for such discoveries.

## How big is it — and how far away?

Given its brightness and distance, the candidate is estimated at 700 to 900 kilometres across, depending on how reflective its surface is. That is about one-third the diameter of Pluto. At its farthest point from the Sun, the object is nearly twice as far out as Pluto.

If confirmed, it would join a very short list. Only five dwarf planets are officially recognised: Ceres, Pluto, Eris, Haumea and Makemake. Four more are widely accepted but not formally recognised, and beyond those only about 20 strong candidates exceed 600 kilometres in diameter.

Discoveries of large bodies beyond Neptune have also slowed sharply. At least 18 very bright objects were found there in the 2000s, eight in the 2010s, and only one between 2020 and 2025. Part of the reason, Koblischke writes, may be where astronomers have been looking — the crowded Milky Way band was largely skipped. In October 2026, the Vera C. Rubin Observatory announced the brightest object beyond Neptune in more than ten years, a reminder that the outer solar system still holds surprises.

## One paper, two independent discoveries

On 16 November, seven days after Koblischke sent his prompt, he saw that a team at MIT led by Te Han had posted a new preprint on arXiv. They had searched eight years of TESS images and found eleven new objects beyond Neptune. Reading down the list, he recognised that the one named TESS TNO-2 was his object.

Their search was far broader than his, and his had started from their earlier paper. But the two sides had landed on the same faint point of light, each unaware of the other's search. The MIT team had also used AI in its work — several Claude models as well as Codex for assistance with analysis code and figure generation — but AI had not driven their search.

When Te Han and Koblischke spoke, they realised each had something to contribute. Koblischke had five observations from Subaru and the Isaac Newton Telescope that the MIT team did not. Combining all the measurements, they fitted an orbit with about four times the precision of the MIT team's original fit, particularly thanks to the Subaru position. The team then invited Koblischke to join their paper as a co-author.

## What it means

The object is still a candidate. The MIT preprint has not yet been peer-reviewed, and formal recognition as a dwarf planet rests with the International Astronomical Union. But the story is bigger than one object. Koblischke's prompt was simple enough, he notes, that someone outside astronomy could have written it — and amateurs have recently used Claude and OpenAI's models to find exoplanet candidates and a separate dwarf planet candidate roughly 600 kilometres across.

What makes these searches possible is that astronomers make petabytes of data publicly accessible through archives like the Mikulski Archive for Space Telescopes, which provides the TESS images used here. Extrapolating from the objects already known, astronomers roughly estimate that about three more objects this bright remain undiscovered away from the Milky Way's bright band — and probably more within it. Some, as this one was, have likely already been photographed, more than a decade ago, without anyone noticing.

"It was said that Urbain Le Verrier was the man who discovered a planet 'with the point of his pen' when he found Neptune," Koblischke wrote. "Nearly two centuries later, I was able to use Claude to discover a dwarf planet candidate in a few hours. It's becoming clear that AI is enabling scientists to search existing datasets more widely and quickly. The open question now is how many significant discoveries are sitting in unexplored archives."

## Frequently asked questions

**Is this a confirmed dwarf planet?**
No. It is a candidate. The measurements have been submitted to the Minor Planet Center, and formal recognition as a dwarf planet rests with the International Astronomical Union. The MIT team's preprint has not yet been peer-reviewed.

**How big is the object?**
An estimated 700 to 900 kilometres across, depending on how reflective its surface is — about one-third the diameter of Pluto. The MIT team's estimates range from about 520 to 1,300 kilometres across different assumed reflectivities.

**Did the AI find Planet 9?**
No. Koblischke asked Claude to look for Planet 9, the proposed but never observed full-size planet beyond Neptune. It found a dwarf planet candidate instead.

**How was it found?**
By searching public telescope archives. Claude wrote its own "shift and stack" software, tried up to 25,000 possible paths per patch of sky, and spotted the object in TESS images from 2019, 2022 and 2023, then in the Zwicky Transient Facility and Pan-STARRS archives. A Subaru telescope image confirmed it at its predicted position.

**Was anyone else looking for it?**
Yes — a team at MIT led by Te Han independently found the same object, listed as TESS TNO-2, in a preprint posted on arXiv on 13 November 2026. The two sides have now joined forces on a single paper.

## Sources

- Anthropic — "Using Claude to find a new dwarf planet candidate in public telescope data" (Nolan Koblischke, published 8 December 2026) — https://www.anthropic.com/research/new-dwarf-planet-hidden-in-public-data
- Scientific American — "Astronomer discovers new dwarf planet with Anthropic's Claude" — https://www.scientificamerican.com/article/astronomer-discovers-new-dwarf-planet-with-anthropics-claude/
- arXiv — Han et al. 2026b, MIT team preprint reporting eleven new trans-Neptunian objects including TESS TNO-2 — https://arxiv.org/
