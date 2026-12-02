#!/usr/bin/env python3
"""Generate real per-pixel depth maps for 2.5D Three.js WebGL parallax using Depth-Anything-V2 Small ONNX.

Cross-device: uses onnxruntime (CPU or CUDA automatically, zero PyTorch bloat, ~99MB Apache-2.0 model cached once).
"""
import argparse
import os
import cv2
import numpy as np
import onnxruntime as ort
from PIL import Image
from huggingface_hub import hf_hub_download

REPO_ID = "onnx-community/depth-anything-v2-small"
MODEL_FILE = "onnx/model_quantized.onnx"


def get_model_path() -> str:
    try:
        return hf_hub_download(repo_id=REPO_ID, filename=MODEL_FILE)
    except Exception:
        return hf_hub_download(repo_id=REPO_ID, filename="onnx/model.onnx")


def generate_depth(image_path: str, out_path: str) -> str:
    model_path = get_model_path()
    providers = [p for p in ["CUDAExecutionProvider", "CPUExecutionProvider"] if p in ort.get_available_providers()]
    sess = ort.InferenceSession(model_path, providers=providers)

    pil_img = Image.open(image_path).convert("RGB")
    rgb = np.array(pil_img)
    h, w = rgb.shape[:2]
    inp = cv2.resize(rgb, (518, 518), interpolation=cv2.INTER_CUBIC).astype(np.float32) / 255.0
    mean = np.array([0.485, 0.456, 0.406], dtype=np.float32)
    std = np.array([0.229, 0.224, 0.225], dtype=np.float32)
    inp = (inp - mean) / std
    inp = np.transpose(inp, (2, 0, 1))[None, ...]

    input_name = sess.get_inputs()[0].name
    depth = sess.run(None, {input_name: inp})[0].squeeze()
    depth = cv2.resize(depth, (w, h), interpolation=cv2.INTER_CUBIC)
    depth = cv2.GaussianBlur(depth, (15, 15), 0)
    dmin, dmax = float(depth.min()), float(depth.max())
    norm = ((depth - dmin) / max(dmax - dmin, 1e-6) * 255.0).astype(np.uint8)

    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    Image.fromarray(norm, mode="L").save(out_path)
    return out_path


def main() -> None:
    p = argparse.ArgumentParser(description="Generate Depth-Anything-V2 ONNX depth map for 2.5D parallax.")
    p.add_argument("image", help="Input image path")
    p.add_argument("out", help="Output grayscale depth map PNG/JPG")
    args = p.parse_args()
    out = generate_depth(args.image, args.out)
    print(f"[DEPTH OK] {out}")


if __name__ == "__main__":
    main()
