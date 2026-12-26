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
This application uses the Apache-2.0 licensed
[Josiefied-Qwen2.5-1.5B-Instruct-abliterated-v1](https://huggingface.co/Goekdeniz-Guelmez/Josiefied-Qwen2.5-1.5B-Instruct-abliterated-v1)
model, pinned to an immutable revision. Original model credit belongs to the model authors.

By default the application targets Hugging Face ZeroGPU. Only select hardware
that your account can use for free. If you already have access to free CPU Basic
compute, set the Space variable SAMMIE_DEVICE to cpu before starting; this is
much slower. Cloud hardware is selected in Space settings, not by this file.

The Gradio API is named /chat and accepts two strings: instruction and prompt.
Use the private Space's API documentation to obtain the endpoint. The app does
not receive WhatsApp login credentials or automatically receive chat history.
AI can make mistakes; do not submit sensitive information.
