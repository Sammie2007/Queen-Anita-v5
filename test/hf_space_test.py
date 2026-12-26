"""Offline tests for the HF Space contract. No remote imports, models or GPUs."""
import contextlib
import os
from pathlib import Path
import runpy
import sys
import types
import unittest
from unittest.mock import patch

APP = Path(__file__).resolve().parents[1] / "deploy" / "hf-space" / "app.py"


class Component:
    def __init__(self, *args, **kwargs):
        pass

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        pass

    def click(self, *args, **kwargs):
        pass


class Inputs(dict):
    def __init__(self, count=8):
        super().__init__(input_ids=types.SimpleNamespace(shape=(1, count)))

    def to(self, device):
        return self


class Output:
    def __getitem__(self, key):
        return [1, 2]


class FakeTokenizer:
    eos_token_id = 2

    def apply_chat_template(self, messages, **kwargs):
        return "chat"

    def __call__(self, *args, **kwargs):
        return Inputs()

    def decode(self, *args, **kwargs):
        return " Mock answer "


class FakeProcessor:
    tokenizer = FakeTokenizer()

    def apply_chat_template(self, messages, **kwargs):
        assert messages[1]["content"][0]["type"] == "text"
        assert kwargs == dict(tokenize=True, add_generation_prompt=True, return_dict=True, return_tensors="pt")
        return Inputs()


class FakeModel:
    def eval(self):
        return self

    def to(self, device):
        self.device = device
        return self

    def generate(self, **kwargs):
        assert kwargs["max_new_tokens"] <= 160
        assert "input_ids" in kwargs
        return Output()


def load(device=None, profile=None):
    recorded = []
    def loader(kind, value):
        def get(name, **kwargs):
            recorded.append((kind, name, kwargs))
            return value
        return types.SimpleNamespace(from_pretrained=get)
    torch = types.SimpleNamespace(bfloat16="bf16", float32="fp32", set_num_threads=lambda n: None,
                                  inference_mode=contextlib.nullcontext)
    gradio = types.SimpleNamespace(Blocks=Component, Markdown=Component, Textbox=Component,
                                  Button=Component, Error=ValueError)
    transformers = types.SimpleNamespace(
        AutoProcessor=loader("processor", FakeProcessor()),
        AutoTokenizer=loader("tokenizer", FakeTokenizer()),
        AutoModelForCausalLM=loader("qwen", FakeModel()),
        Gemma3ForConditionalGeneration=loader("gemma", FakeModel()),
    )
    spaces = types.SimpleNamespace(GPU=lambda **kwargs: (lambda fn: fn))
    env = {}
    if device is not None:
        env["SAMMIE_DEVICE"] = device
    if profile is not None:
        env["SAMMIE_MODEL"] = profile
    with patch.dict(sys.modules, {"spaces": spaces, "torch": torch, "gradio": gradio, "transformers": transformers}), \
            patch.dict(os.environ, env, clear=True):
        app = runpy.run_path(str(APP))
    return app, recorded


class TestSpace(unittest.TestCase):
    def test_default_gpu_gemma(self):
        app, recorded = load()
        self.assertEqual(app["MODEL"], "huihui-ai/gemma-3-12b-it-abliterated")
        self.assertEqual([entry[0] for entry in recorded], ["processor", "gemma"])
        self.assertEqual(app["chat"]("Summarize", "Hello"), "Mock answer")
        for _, _, kwargs in recorded:
            self.assertFalse(kwargs["trust_remote_code"])
            self.assertEqual(len(kwargs["revision"]), 40)
        self.assertTrue(recorded[-1][2]["use_safetensors"])
        self.assertEqual(recorded[-1][2]["dtype"], "bf16")

    def test_cpu_and_explicit_qwen_fallback(self):
        for device, profile in (("cpu", None), ("cuda", "qwen")):
            app, recorded = load(device, profile)
            self.assertEqual(app["PROFILE"], "qwen")
            self.assertEqual([entry[0] for entry in recorded], ["tokenizer", "qwen"])
            self.assertEqual(app["chat"]("Translate", "Hello"), "Mock answer")

    def test_validation(self):
        with self.assertRaises(RuntimeError):
            load("cpu", "gemma")
        with self.assertRaises(RuntimeError):
            load("cuda", "arbitrary/repo")
        app, _ = load()
        for instruction, prompt in (("", ""), ("x" * 1001, "hello"), ("", "x" * 2001)):
            with self.assertRaises(ValueError):
                app["chat"](instruction, prompt)


if __name__ == "__main__":
    unittest.main()
