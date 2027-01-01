"""Sammie-Media: private, bounded, independent media inference."""
import os
os.environ.setdefault("GRADIO_ANALYTICS_ENABLED", "False")
os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")
os.environ.setdefault("OMP_NUM_THREADS", "2")

import base64
import binascii
import io
import wave
import warnings
from functools import lru_cache

import spaces
import torch
import gradio as gr
from PIL import Image, ImageOps, ImageFilter
from diffusers import StableDiffusionPipeline, StableDiffusionImg2ImgPipeline

MODEL = "Lykon/dreamshaper-8"
REVISION = "a7e52b98680b1ba8ff7bce97c7f9f2e2e5337917"
MAX_BYTES = 4 * 1024 * 1024
Image.MAX_IMAGE_PIXELS = 4_000_000
torch.set_num_threads(2)

# ZeroGPU requires GPU placement at startup. Keep the model's safety checker.
pipe = StableDiffusionPipeline.from_pretrained(
    MODEL, revision=REVISION, torch_dtype=torch.float16,
    use_safetensors=True,
).to("cuda")
edit_pipe = StableDiffusionImg2ImgPipeline(**pipe.components)

def decode_bytes(data):
    if not isinstance(data, str) or not data or len(data) > (MAX_BYTES * 4 // 3 + 8):
        raise gr.Error("File is missing or too large.")
    try:
        buf = base64.b64decode(data, validate=True)
    except (ValueError, binascii.Error):
        raise gr.Error("Invalid file encoding.") from None
    if not buf or len(buf) > MAX_BYTES:
        raise gr.Error("File is too large.")
    return buf

def decode_image(data):
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(decode_bytes(data)), formats=["PNG", "JPEG", "WEBP"]) as im:
                if im.width * im.height > Image.MAX_IMAGE_PIXELS:
                    raise ValueError("too many pixels")
                image = ImageOps.exif_transpose(im).convert("RGB")
                image.thumbnail((1024, 1024), Image.Resampling.LANCZOS)
                return image
    except (ValueError, OSError, Image.DecompressionBombError, Image.DecompressionBombWarning):
        raise gr.Error("Provide an ordinary PNG, JPEG or WebP image.") from None

def encode_image(im):
    result = io.BytesIO()
    im.save(result, "PNG")
    if result.tell() > MAX_BYTES:
        raise gr.Error("Generated image exceeds four MiB.")
    return base64.b64encode(result.getvalue()).decode("ascii")

def prompt_value(prompt):
    if not isinstance(prompt, str) or not prompt.strip() or len(prompt) > 1000:
        raise gr.Error("Enter a prompt of 1–1,000 characters.")
    return prompt.strip()

def checked_image(result):
    if not result.images or any(result.nsfw_content_detected or []):
        raise gr.Error("The model did not return an available image.")
    return encode_image(result.images[0])

@spaces.GPU(duration=45)
def generate(prompt):
    prompt = prompt_value(prompt)
    with torch.inference_mode():
        result = pipe(prompt=prompt, width=512, height=512, num_inference_steps=22,
                      guidance_scale=7.0, num_images_per_prompt=1)
    return checked_image(result)

@spaces.GPU(duration=45)
def anime(data, prompt):
    im = ImageOps.fit(decode_image(data), (512, 512), method=Image.Resampling.LANCZOS)
    prompt = prompt_value(prompt or "Hand-drawn anime illustration, expressive linework, vibrant colors")
    with torch.inference_mode():
        result = edit_pipe(prompt=prompt, image=im, strength=0.60, num_inference_steps=24,
                           guidance_scale=7.0, num_images_per_prompt=1)
    return checked_image(result)

@lru_cache(maxsize=1)
def background_session():
    from rembg import new_session
    return new_session("u2netp", providers=["CPUExecutionProvider"])

def remove_background(data):
    from rembg import remove
    im = decode_image(data)
    out = remove(im, session=background_session())
    return encode_image(out)

def upscale(data):
    im = decode_image(data)
    im = im.resize((min(im.width * 2, 1600), min(im.height * 2, 1600)), Image.Resampling.LANCZOS)
    return encode_image(im.filter(ImageFilter.UnsharpMask(radius=1.2, percent=85, threshold=3)))

@lru_cache(maxsize=1)
def whisper_model():
    from faster_whisper import WhisperModel
    from huggingface_hub import snapshot_download
    local = snapshot_download("Systran/faster-whisper-tiny",
                              revision="d90ca5fe260221311c53c58e660288d3deb8d356")
    return WhisperModel(local, device="cpu", compute_type="int8", cpu_threads=2, num_workers=1)

def transcribe(data):
    raw = decode_bytes(data)
    try:
        with wave.open(io.BytesIO(raw), "rb") as wav:
            if (wav.getnchannels() != 1 or wav.getframerate() != 16000
                    or wav.getsampwidth() != 2 or wav.getnframes() > 16000 * 31):
                raise ValueError("unsupported audio")
    except (wave.Error, EOFError, ValueError):
        raise gr.Error("Provide a mono, 16 kHz PCM WAV of at most 30 seconds.") from None
    segments, _ = whisper_model().transcribe(io.BytesIO(raw), beam_size=1, vad_filter=True, condition_on_previous_text=False)
    return " ".join(s.text.strip() for s in segments).strip()[:5000] or "No speech detected."

with gr.Blocks(title="Sammie-Media") as demo:
    gr.Markdown("# Sammie-Media\nPrivate image and speech tools for Sammie-MD. Only submit media you have permission to process.")
    with gr.Tab("Generate"):
        p = gr.Textbox(label="Image prompt")
        generate_out = gr.Textbox(label="PNG base64 (API response)", interactive=False)
        gr.Button("Generate", variant="primary").click(generate, p, generate_out, api_name="generate", concurrency_limit=1)
    with gr.Tab("Image editing"):
        data = gr.Textbox(label="PNG/JPEG/WebP base64")
        edit_prompt = gr.Textbox(label="Anime style prompt (optional)")
        image_out = gr.Textbox(label="PNG base64", interactive=False)
        gr.Button("Anime style").click(anime, [data, edit_prompt], image_out, api_name="anime", concurrency_limit=1)
        gr.Button("Remove background").click(remove_background, data, image_out, api_name="removebg", concurrency_limit=1)
        gr.Button("Upscale").click(upscale, data, image_out, api_name="upscale", concurrency_limit=1)
    with gr.Tab("Transcribe"):
        audio = gr.Textbox(label="Mono 16 kHz PCM WAV base64")
        transcript = gr.Textbox(label="Transcript", interactive=False)
        gr.Button("Transcribe").click(transcribe, audio, transcript, api_name="transcribe", concurrency_limit=1)
    status = gr.Textbox(label="Service", interactive=False)
    gr.Button("Check service").click(lambda: "Sammie-Media • DreamShaper 8 • ready", None, status, api_name="health")

if __name__ == "__main__":
    demo.queue(max_size=8, default_concurrency_limit=1).launch(show_error=False)
