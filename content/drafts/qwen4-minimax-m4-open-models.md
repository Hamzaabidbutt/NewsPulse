---
title: "Qwen4 Runs on a Laptop; MiniMax M4 Is Still a Promise"
seo_title: "Qwen4 Runs on a Laptop, MiniMax M4 Is Still a Promise"
seo_description: "Alibaba's Qwen4-35B-A3B ships real Apache-2.0 weights you can run locally. MiniMax's 2.74T-parameter M4 is API-only so far — its weights are still weeks away."
primary_keyword: "Qwen4"
secondary_keywords: "MiniMax M4, open-weight AI, AI models, Apache 2.0, local AI models, Qwen4-35B-A3B, MiniMax, open source AI, AI news"
category: Technology
featured_image_url: "https://upload.wikimedia.org/wikipedia/commons/b/ba/Quantum_Computing_for_Google_Goggles_%284171280876%29.jpg"
featured_image_alt: "Advanced computing hardware, illustrative image"
featured_image_credit: "Photo by Steve Jurvetson, via Openverse / Wikimedia Commons (CC BY)"
---

Two Chinese AI model launches landed on 3–4 December 2026, and on a news feed they look like the same story. They are not. Alibaba's Qwen4-35B-A3B shipped on Friday 4 December as real, downloadable weights under the Apache-2.0 licence — a model you can run on a laptop the same afternoon. MiniMax's M4, a far bigger model at 2.74 trillion parameters, shipped a technical report and an API. Its weights are a promise, expected "within weeks" after safety checks. Both announcements used the word "open". Only one of them is something you can build on today.

## What Qwen4 actually ships

Qwen4-35B-A3B is a natively multimodal mixture-of-experts model: it takes text, images and video as input and returns text. The headline numbers, as published by Hugging Face in its 4 December release post, are about 35 billion total parameters with roughly 3.8 billion active per token, spread across 256 routed experts, plus about 20.5 billion parameters in a per-layer n-gram embedding table, for roughly 56 billion parameters in total. It has a native context window of 1 million tokens (1,048,576), and it is released under the Apache-2.0 licence.

The architecture is built for running models rather than training them. The text decoder alternates Gated DeltaNet layers, which keep a fixed-size memory as they read, with a sparse-attention layer that groups tokens and reads only the most relevant ones. Images pass through a vision transformer, and video is sampled at two frames per second. The practical payoff is efficiency: with only a few billion parameters active per token, the model fits on personal hardware when quantised.

That is where this release separates itself from an announcement. Qwen4-35B-A3B arrived with day-one support in transformers, llama.cpp, MLX, vLLM and SGLang, and quantised GGUF builds — Q4_K_M, Q6_K and Q8_0 — sit on Hugging Face next to the full weights. A single command can pull a build and serve it locally. Hugging Face reports that multi-token prediction, available out of the box, raised generation speed by 22% on an Apple M5 chip with the Q4 quantisation. Reasoning effort has four levels — xhigh, high, low and off — and defaults to high, so turning it down for simple classification or extraction work is a quick way to save tokens.

## MiniMax M4: the bigger claim, the empty repository

MiniMax M4 is, on paper, the bigger story. MiniMax describes it as a natively multimodal mixture-of-experts model with 2.74 trillion total parameters and 66 billion active per token, with a 1-million-token context window. It was built around a specific constraint — not enough memory bandwidth — using a new sparse attention mechanism the company calls MSA2 and a companion system, MFlashKV, that pushes most of the key-value cache to SSD storage. MiniMax says per-token cache requirements fall fourfold compared with the previous version, while prefill throughput rises 4.48 times and decoding throughput eight times. The model was trained across Huawei Ascend 950DT and T-Head Zhenwu M890 accelerators, and MiniMax claims that at 100 output tokens per second on a 950DT chip it reaches three times the throughput of Kimi K3.1 on an Nvidia GB300, crediting the Kimi figures to SemiAnalysis.

All of those figures are MiniMax's own claims, published in its research post. They have not been independently verified, and the launch-day benchmark numbers from any maker should be treated as a starting point, not a verdict.

What is verifiable is the delivery. M4 is available now through MiniMax's API, priced at $0.80 per million input tokens, $3.10 per million output tokens and $0.05 per million cached input tokens. The weights are not released. MiniMax says in its own post that it will open-source them after internal and third-party safety evaluations, and hopes to finish that within the next few weeks. When the model repository was checked on 4 December, it held the technical report and a README saying the weights would come soon — no weights, and no licence file.

So the honest planning assumption for M4 this week is an API, a partner host, or a price signal that makes hosted inference cheaper. Self-hosting is not on the table yet. That is a real product — just not the one the word "open" suggests.

## How to tell a release from a promise

The two launches make a useful checklist for any model described as open. Before it enters a plan, five questions answer most of it, and each takes minutes:

1. Can I download the weights today, from a link I tested myself?
2. Is there a licence file, and does it allow my use, including commercial and hosted use?
3. Is there an instruction-tuned build, or only a base model?
4. Does my serving stack support it, on hardware I can rent or own?
5. Who ran the benchmarks I am relying on?

Qwen4 answers all five today. M4 answers the last one and defers the rest. The gap matters because teams that read "open-weight" and budget for self-hosting have made a bet on a date nobody has published. The fix is simple: open the repository, not the blog post, and look for the weights and the licence file before planning anything around them.

## Why this week matters

The two launches arrived in the same week as Google's MedGemma 2 for health developers, announced on 3 December in two sizes — a 26-billion-parameter mixture-of-experts model activating 4 billion parameters per token, and a smaller E4B model for edge devices. The pattern is clear: capable models are getting cheaper to run, and the ones with downloadable weights are the ones small teams can actually adopt.

For now, the split is simple. If you want a frontier-class model on your own machine this week, Qwen4 is the one you can download. If you want MiniMax's biggest model, you can use its API — and set a reminder on the repository's releases page, not on the news, for the day the weights actually land.

## Frequently asked questions

### Is MiniMax M4 open source?

Not yet. MiniMax has said it plans to open-source the weights after internal and third-party safety evaluations, hopefully within a few weeks. As of 4 December, only the technical report was in the repository — no weights and no licence file. Until the weights are published, M4 should be described as API-only, not open-weight.

### Can Qwen4-35B-A3B really run on a laptop?

The full model is about 35 billion parameters, but only around 3.8 billion are active per token, and quantised GGUF builds (Q4_K_M, Q6_K, Q8_0) are published alongside the full weights, with day-one support in llama.cpp and MLX. Whether it runs well on a specific laptop depends on the quantisation, the context length actually used and the runtime — a 1-million-token window is not a promise that a machine can hold it. Load the Q4 build, watch memory use, and measure.

### What does "open weights" mean?

It means the trained parameters are published under a stated licence, so you can download them and run or fine-tune them on your own hardware. It says nothing about the training data, and it does not promise that the licence allows every use. Always read the licence file itself.

## Sources

- "Qwen 4 Is Downloadable, MiniMax M4 Is a Promise" — AIGS, https://ai-gs.net/en/blog/qwen4-open-weights-vs-minimax-m4
- "AI Model News 4 December 2026" — IHA Cloud, https://ihacloud.co/blog/ai-model-news-4-december-2026
- "AI Launches December 2026" — SW Architect, https://www.swarchitect.net/en/ai-launches-2026-12/
- "AI & Tech Digest, 4 December 2026" — Bitdoze, https://www.bitdoze.com/news/2026-12-04/
