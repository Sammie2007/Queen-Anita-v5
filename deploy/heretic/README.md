# Heretic, strictly and reproducibly

The user requested upstream [p-e-w/heretic](https://github.com/p-e-w/heretic). Its README identifies it as *training-free* model modification, not gradient fine-tuning. The upstream repository is archived and its software is AGPL-3.0-or-later, so the separate runner pins the upstream commit and does not copy its source into the Apache-licensed bot.

The included original TOML configuration and separate benign calibration/holdout prompts target accuracy, reduced flattery, and evidence-first answering with Heretic's ARA and KL-divergence machinery. It explicitly replaces the default response-prefix dataset and keyword objective with benign prompts; it is not an optimization for bypassing safety refusals. The upstream API was reviewed, but the experiment has **not been executed** and the settings and resulting weights have not been benchmarked.

The runner chooses a small, revision-pinned Qwen 2.5 1.5B Instruct base, not the existing 12B private Gemma model. A smaller model fits more GPU environments but is not necessarily more capable. Run with a suitable local GPU, Python 3.10+ and PyTorch already installed; the script will not start a Hugging Face paid Job. After the optimizer finishes, save the selected weights locally through the original Heretic UI, compare the original and candidate on held-out correctness prompts, and review the model license and reproducibility metadata before publishing. Never deploy untested modified weights over your working Space.

The upstream README estimates roughly 30–40 minutes for a 4B model on RTX 3090. Free ZeroGPU has a 5-minute daily quota shared per account and is designed for bounded inference, not long optimization. Nothing in this repository has actually changed your current Gemma weights. The bot's `.strict` command is a non-training prompt profile available with the existing configured AI, for more direct and evidence-focused answers.

Do not expose tokens, use private conversations as training data without consent, or attempt to bypass provider compute quotas.
