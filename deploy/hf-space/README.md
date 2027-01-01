---
title: Sammie-AI
emoji: 🤖
colorFrom: indigo
colorTo: blue
sdk: gradio
sdk_version: 6.34.0
python_version: "3.12.12"
app_file: app.py
---

# Sammie-AI

A private text-generation assistant for Sammie-MD. Keep the Space private.
On ZeroGPU the default model is
[Gemma 3 12B](https://huggingface.co/huihui-ai/gemma-3-12b-it-abliterated)
(Gemma license, approximately 24.4 GB of model files).
For a lower-resource alternative set the Space variable SAMMIE_MODEL to qwen
to use the Apache-2.0 licensed
[Josiefied-Qwen2.5-1.5B-Instruct-abliterated-v1](https://huggingface.co/Goekdeniz-Guelmez/Josiefied-Qwen2.5-1.5B-Instruct-abliterated-v1).
Both are pinned to immutable revisions; original model credit belongs to their authors.

By default the application targets Hugging Face ZeroGPU. Only select hardware
that your account can use for free. Gemma requires adequate GPU and host memory;
if it fails to load, select SAMMIE_MODEL=qwen and restart the Space.
If you already have access to free CPU Basic compute, set SAMMIE_DEVICE=cpu
and SAMMIE_MODEL=qwen (much slower). Cloud hardware is selected in Space
settings, not by this file. GPU use is quota-limited. The API currently supports
text only, even though Gemma 3 also supports vision.

The Gradio API is named /chat and accepts two strings: instruction and prompt.
Use the private Space's API documentation to obtain the endpoint. The app does
not receive WhatsApp login credentials or automatically receive chat history.
AI can make mistakes; do not submit sensitive information.
