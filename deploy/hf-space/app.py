"""Sammie-AI: private Gradio application for the Sammie-MD bot."""
import os

os.environ.setdefault("GRADIO_ANALYTICS_ENABLED", "False")
os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")

# Import spaces before torch: ZeroGPU uses deferred CUDA initialization.
import spaces
import torch
import gradio as gr
from transformers import AutoModelForCausalLM, AutoProcessor, AutoTokenizer, Gemma3ForConditionalGeneration

MODELS = {
    "gemma": (
        "huihui-ai/gemma-3-12b-it-abliterated",
        "33b9e7402b3d8b396afdd9a3cfcefe391bf7a696",
        "Gemma 3 12B",
    ),
    "qwen": (
        "Goekdeniz-Guelmez/Josiefied-Qwen2.5-1.5B-Instruct-abliterated-v1",
        "e449f792352df5c618a54be37fba5d429e214c55",
        "Qwen 2.5 1.5B",
    ),
}
DEVICE = os.environ.get("SAMMIE_DEVICE", "cuda")
if DEVICE not in ("cuda", "cpu"):
    raise RuntimeError("SAMMIE_DEVICE must be cuda or cpu")
PROFILE = os.environ.get("SAMMIE_MODEL", "gemma" if DEVICE == "cuda" else "qwen")
if PROFILE not in MODELS:
    raise RuntimeError("SAMMIE_MODEL must be gemma or qwen")
if DEVICE == "cpu" and PROFILE == "gemma":
    raise RuntimeError("Gemma 12B needs GPU hardware. Select qwen for CPU Basic.")
MODEL, REVISION, LABEL = MODELS[PROFILE]
SYSTEM = "You are Sammie-AI, a helpful and concise assistant. Be accurate and honest."
torch.set_num_threads(2)
load_options = dict(revision=REVISION, trust_remote_code=False)
weight_options = dict(
    **load_options, use_safetensors=True,
    dtype=torch.bfloat16 if DEVICE == "cuda" else torch.float32,
)
if PROFILE == "gemma":
    processor = AutoProcessor.from_pretrained(MODEL, **load_options)
    tokenizer = processor.tokenizer
    model = Gemma3ForConditionalGeneration.from_pretrained(MODEL, **weight_options)
else:
    tokenizer = AutoTokenizer.from_pretrained(MODEL, **load_options)
    model = AutoModelForCausalLM.from_pretrained(MODEL, **weight_options)
model = model.eval().to(DEVICE)


def generate(instruction: str, prompt: str) -> str:
    if not isinstance(instruction, str) or len(instruction) > 1000:
        raise gr.Error("Instruction must contain at most 1,000 characters.")
    if not isinstance(prompt, str) or not prompt.strip() or len(prompt) > 2000:
        raise gr.Error("Enter a prompt of 1–2,000 characters.")
    system = SYSTEM + "\n" + instruction.strip()
    if PROFILE == "gemma":
        # The Gemma 3 chat template expects structured text content.
        conversation = [
            {"role": "system", "content": [{"type": "text", "text": system}]},
            {"role": "user", "content": [{"type": "text", "text": prompt.strip()}]},
        ]
        inputs = processor.apply_chat_template(
            conversation, tokenize=True, add_generation_prompt=True,
            return_dict=True, return_tensors="pt",
        )
    else:
        conversation = [
            {"role": "system", "content": system},
            {"role": "user", "content": prompt.strip()},
        ]
        rendered = tokenizer.apply_chat_template(conversation, tokenize=False, add_generation_prompt=True)
        inputs = tokenizer(rendered, return_tensors="pt", add_special_tokens=False)
    count = inputs["input_ids"].shape[-1]
    if count > 1536:
        raise gr.Error("Prompt is too long. Try a shorter message.")
    inputs = inputs.to(DEVICE)
    with torch.inference_mode():
        output = model.generate(
            **inputs, max_new_tokens=160, do_sample=True, temperature=0.7,
            top_p=0.9, pad_token_id=tokenizer.eos_token_id,
        )
    result = tokenizer.decode(output[0, count:], skip_special_tokens=True).strip()
    if not result:
        raise gr.Error("The model returned an empty answer.")
    return result[:3500]


# ZeroGPU documentation requires model placement at module level and GPU
# execution inside a decorated callable. CPU mode is an explicit fallback.
chat = spaces.GPU(duration=45 if PROFILE == "gemma" else 35)(generate) if DEVICE == "cuda" else generate

with gr.Blocks(title="Sammie-AI") as demo:
    gr.Markdown(f"# Sammie-AI\n{LABEL} • Private text assistant for Sammie-MD. Please don't enter private or sensitive information.")
    instruction = gr.Textbox(label="Instruction", value="Answer helpfully and concisely.", max_lines=3)
    prompt = gr.Textbox(label="Message", placeholder="Ask Sammie-AI something", lines=4)
    submit = gr.Button("Send", variant="primary")
    answer = gr.Textbox(label="Sammie-AI", lines=8, interactive=False)
    submit.click(chat, inputs=[instruction, prompt], outputs=answer, api_name="chat", concurrency_limit=1)

if __name__ == "__main__":
    demo.queue(max_size=8, default_concurrency_limit=1).launch(show_error=False)
