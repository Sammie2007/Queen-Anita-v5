# Private Sammie-AI on Hugging Face

The bot stays on Termux; only explicitly submitted AI command text is sent to the remote Space. No weights are downloaded to the phone. No WhatsApp auth files are transferred, and no new pairing is needed.

## Deploy the Space

1. Create a **private Gradio** Space under your own Hugging Face account. In Settings, verify that ZeroGPU is available at no charge to you. Free-account ZeroGPU hosting is eligibility- and quota-limited; do not select paid hardware. Gemma 3 12B is the default; its 24.4 GB weights are downloaded on the cloud. If startup fails due to hardware or memory, set Space variable SAMMIE_MODEL=qwen and restart. If you already have access to free CPU Basic, you can use the smaller model as a slower alternative (set SAMMIE_DEVICE=cpu and SAMMIE_MODEL=qwen).
2. Create a fine-grained **write** token restricted to this Space at https://huggingface.co/settings/tokens. Never post it in chat or commit it to Git.
3. On Termux update the existing bot while on the security/clean-starter branch: `cd ~/Sammie-MD && git pull --ff-only`. Keep the paired session and .env.
4. Clone the Space into a separate directory. For example:
   ```sh
   cd ~
   git -c credential.helper= clone https://huggingface.co/spaces/Jinwah/Sammie-Ai Sammie-AI-space
   ```
   When Git asks for credentials, enter your Hugging Face username and use the write token as the password. Never put the token in the clone URL.
5. Copy only the three application files into the Space clone:
   ```sh
   cp ~/Sammie-MD/deploy/hf-space/{app.py,requirements.txt,README.md} ~/Sammie-AI-space/
   cd ~/Sammie-AI-space
   git add app.py requirements.txt README.md
   git -c user.name=Sammie -c user.email=sammie-ai@local.invalid commit -m "Deploy Sammie-AI"
   git -c credential.helper= push
   ```
   Wait for the build and model download on the cloud. Check the Space logs if startup fails; nothing in this guide uploads WhatsApp credentials.
6. Open the private Space and test the prompt "Say hello in one sentence". It may take time if the queue is busy. Once running, copy the full /chat POST URL from **Use via API**.

## Connect the bot

Create a separate fine-grained **read** token for the private Space. If the account/Space needs additional authorization for ZeroGPU, follow the Hugging Face token settings and quota guidance. Revoke the write token after deployment if you do not need it. On the phone, stop the existing bot with Ctrl+C. Edit the existing `~/Sammie-MD/.env` locally and replace the AI settings (do not duplicate keys):

```dotenv
AI_PROVIDER=gradio
AI_ENDPOINT=https://jinwah-sammie-ai.hf.space/gradio_api/call/chat
AI_API_KEY=YOUR_PRIVATE_READ_TOKEN
AI_MODEL=huihui-ai/gemma-3-12b-it-abliterated
```

If using the smaller model, set AI_MODEL=Goekdeniz-Guelmez/Josiefied-Qwen2.5-1.5B-Instruct-abliterated-v1 instead; the Space selects the actual model. Use the exact HTTPS endpoint the Space shows if it differs. The supported paths are /gradio_api/call/chat and /call/chat. Keep .env private and never share its contents or the token in screenshots. Then:

```sh
cd ~/Sammie-MD
chmod 600 .env
npm test && npm start
```

In your own WhatsApp chat, try `.ai Say hello in one sentence`, `.translate French | Good morning`, `.summarize your text`, or `.rewrite your text`.

The bot's existing access controls remain in place. Free ZeroGPU has a daily GPU-time quota (and shared queue); errors or queue timeouts do not mean your WhatsApp session has been lost. If the Space is unavailable, ordinary bot commands still work. For an OpenAI-compatible provider, set AI_PROVIDER=openai and restore its endpoint and credentials.

The Gradio app and bot integration use standard APIs; live inference, hardware availability, and access to your private Space still need to be verified on your account.

References:
- https://huggingface.co/docs/hub/spaces-zerogpu
- https://gradio.app/guides/querying-gradio-apps-with-curl
