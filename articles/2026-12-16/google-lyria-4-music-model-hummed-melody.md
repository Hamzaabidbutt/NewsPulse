---
title: "Google's Lyria 4 Plans the Song First, Then Builds It Around Your Own Recording"
date: 2026-12-16
category: Technology
sources:
  - "Google — Lyria 4: AI music generation and co-production"
  - "9to5Google — Google's new Lyria 4 lets you start a song with hummed melody"
---

Google has introduced Lyria 4, its newest music generation model, with a pitch that is less about producing a finished clip from a text prompt and more about working through a song the way musicians usually do: plan the structure, start from a rough idea, listen back, and revise one part without throwing away the rest.

The model was announced on 15 December 2026 and is rolling out in Google Flow Music, the Gemini API and Google AI Studio, as well as in the Gemini app for eligible Google AI Ultra subscribers. Google says broader access and more features will follow, and that Lyria 4 is also in private preview in Gemini for business through the API.

## A timestamped plan before any audio

The central change is what happens before generation. Google says Lyria 4 first maps out a structured, timestamped outline of the song — intro, build-up, verse, chorus, bridge and outro — together with tempo in beats per minute, instrumentation, styling and lyrics. The outline covers tracks from 45 seconds up to five minutes.

That plan is not just decoration. Because the structure stays attached to the audio by timestamp, a user can steer the song conversationally and then revise a specific section, instrument or lyric after listening, rather than regenerating the whole track and hoping the good parts survive. Google frames this as the difference between a one-shot generator and a studio collaborator, and 9to5Google, reporting the launch the same day, highlighted the same "plans a song before it generates" shift as the model's defining feature, following Lyria 3.5 in July.

Underpinning the outline is what Google calls strong music understanding: when Lyria 4 analyses audio, it breaks a track into timestamped sections and identifies the instruments, transitions, tempo, styling and lyrics in each part. That analysis is what makes targeted editing possible at all — a model that cannot tell the chorus from the bridge cannot rewrite only the chorus.

## Starting from a hum, a riff or a voice note

Lyria 4 also accepts audio as its starting point, not only text. A user can upload a single stem — a drum beat, guitar loop, synth line or vocal take — and have the model layer new instruments or vocals around it, or generate a full arrangement anchored to that clip. A hummed melody can serve as the anchor, as can a style clip of five to twenty seconds. A hummed melody or vocal riff can be transformed into an instrument, and a voice recording can be used to generate an original song in that vocal style.

This matters for how such tools fit into real workflows. Songs often begin as a phone recording of a riff or a melody someone cannot get out of their head, not as a polished paragraph of prompt text. By treating that rough recording as the seed, Lyria 4 is aimed at musicians who already have an idea and want help arranging and finishing it, rather than only at users who want a track invented from nothing.

## Editing one section, one stem, or the whole genre

Once a track exists, Google says editing is native to the model. A specific window can be reworked — a section's lyrics rewritten or an instrumental passage reshaped — while the rest of the song stays unchanged. Prompt-controlled stem editing can extract, swap or re-orchestrate instruments around vocals or melodies, and can produce covers that preserve the vocals while replacing the backing arrangement. An entire track can also be flipped into a new genre, with Google's examples including moving an Island Pop groove into R&B or turning an acoustic ballad into an electronic club mix.

Lyrics get similar treatment. Lyria 4 is built for expressive songwriting and vocal delivery, with lyrics designed to avoid predictable phrasing while staying locked to rhythm and meter. A chorus or a full song can be translated across languages — Google lists English, Spanish, French, Italian, Portuguese and Japanese — while keeping the singer's vocal timbre, melody and rhythmic cadence intact. Tracks render at 48kHz, and a short motif, such as a 15-second synth line or hummed hook, can be extended into a complete arrangement of up to five minutes.

## Where it is available, and on what terms

Availability differs by surface. In Google Flow Music, which Google describes as a collaborative studio environment, the full feature set is available now, including audio references, conversational song planning, section and stem editing, and export into a digital audio workstation workflow; 9to5Google reports Flow Music is available on Android, iOS and the web, with a redesigned interface built around a continuous chat. Through the Gemini API and the Music Playground in Google AI Studio, developers get generation and editing, including instrumental uploads, with vocal uploads described as coming soon. In the Gemini app, Lyria 4 is an early preview for eligible Google AI Ultra subscribers, with upgraded musicality and audio uploads, while editing capabilities and broader tier access are promised in the coming months. On YouTube, Lyria 4 is rolling out in Dream Track for custom soundtracks, now in Shorts and soon in Studio.

Every generated or edited track carries an imperceptible SynthID audio watermark, which Google says anyone can check using audio verification in the Gemini app or at its SynthID detection portal. Google also says that if a prompt names an artist, the model treats that as broad inspiration, that outputs are checked by filters against existing content, and that the model was trained using materials YouTube and Google have a right to use under their terms, partner agreements and applicable law. Those are Google's stated safeguards; how they perform against real-world imitation and rights disputes will only become clear as the model is used at scale.

## The limits Google names itself

Google is unusually explicit about what Lyria 4 still cannot do well. Very short local tweaks inside a dense mix, fine-grained mixing adjustments, complex time-signature shifts and lyric pronunciation in certain languages are all described as still improving. That candour is useful calibration: section-level and stem-level editing are the headline strengths, while the surgical, sample-level control of a traditional mixing desk is not being claimed.

Taken together, Lyria 4's significance is less a single new trick than a change in the unit of work. Earlier AI music tools asked users to accept or reject a whole generated clip. Lyria 4 asks them to approve a plan, anchor it to their own recording, and then argue with individual sections until the song locks in. Whether musicians adopt that loop will depend on how reliably the edits preserve what already works — but the direction, from prompt-and-pray generation toward iterative co-production, is now clearly where Google is taking its music models.

## Sources

- "Lyria 4: AI music generation and co-production" — Google (blog.google), 15 December 2026. https://blog.google/innovation-and-ai/models-and-research/google-deepmind/lyria-4/?utm_source=deepmind.google&utm_medium=referral&utm_campaign=gdm&utm_content=
- "Google's new Lyria 4 lets you start a song with hummed melody" — 9to5Google, 15 December 2026. https://9to5google.com/2026/12/15/lyria-4-music/
