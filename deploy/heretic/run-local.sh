#!/usr/bin/env bash
# No cloud job launch or paid resources. Run only on a GPU machine you own or
# whose provider explicitly gives you a suitable free runtime.
set -euo pipefail
[[ "${1:-}" == "--local-gpu" ]] || { echo "Usage: bash deploy/heretic/run-local.sh --local-gpu (not Termux or ZeroGPU)"; exit 2; }
here="$(cd "$(dirname "$0")" && pwd)"
python - <<'PY'
import torch
if not torch.cuda.is_available():
    raise SystemExit("A CUDA GPU environment with PyTorch is required. No job was started.")
print("Local GPU available:", torch.cuda.get_device_name(0))
PY
python -m pip install 'git+https://github.com/p-e-w/heretic.git@cd315cbceb0232755a1e4402ac42a5ffb10398e1'
# The original upstream software is installed separately under AGPL-3.0-or-later.
# Pin the unmodified base model, never mutate the running Sammie-AI weights.
python - <<'PY'
from huggingface_hub import snapshot_download
snapshot_download("Qwen/Qwen2.5-1.5B-Instruct", revision="989aa7980e4cf806f80c7fef2b1adb7bc71aa306", local_dir="sammie-heretic-base")
PY
model="$(pwd)/sammie-heretic-base"
cd "$here"
HERETIC_CONFIG_FILE="$here/strict.toml" heretic "$model"
