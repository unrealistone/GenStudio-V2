#!/usr/bin/env python3
"""Remove flat chroma-key green/magenta/ivory background with soft edges and despill."""
import argparse
import numpy as np
from PIL import Image


def remove_chroma(src_path: str, dst_path: str, mode: str = "green", crop: bool = True) -> None:
    im = Image.open(src_path).convert("RGB")
    arr = np.asarray(im, dtype=np.float32) / 255.0
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]

    if mode == "green":
        # Green dominance over max(R, B)
        rb_max = np.maximum(r, b)
        green_excess = g - rb_max
        # Smooth ramp between soft edge thresholds
        low, high = 0.08, 0.28
        alpha = 1.0 - np.clip((green_excess - low) / (high - low), 0.0, 1.0)
        # Hard clear strongly green pixels
        alpha = np.where((g > 0.45) & (green_excess > 0.22), 0.0, alpha)
        # Despill green fringe on semi-transparent edge pixels
        g_clean = np.minimum(g, rb_max + 0.02)
        g_out = np.where(alpha < 0.99, g_clean, g)
        rgb = np.stack([r, g_out, b], axis=2)
    elif mode == "ivory":
        mx = np.maximum(np.maximum(r, g), b)
        mn = np.minimum(np.minimum(r, g), b)
        sat = np.where(mx > 1e-6, (mx - mn) / np.maximum(mx, 1e-6), 0.0)
        bg = (sat < 0.20) & (mx > 0.78)
        alpha = np.where(bg, 0.0, 1.0)
        rgb = arr
    else:
        raise ValueError(f"Unsupported mode: {mode}")

    rgba = np.dstack([
        np.clip(rgb * 255.0, 0, 255).astype(np.uint8),
        np.clip(alpha * 255.0, 0, 255).astype(np.uint8),
    ])
    out = Image.fromarray(rgba, "RGBA")
    if crop:
        bbox = out.getbbox()
        if bbox:
            out = out.crop(bbox)
    out.save(dst_path)


def main() -> None:
    p = argparse.ArgumentParser(description="Extract transparent PNG from chroma-key image.")
    p.add_argument("input", help="Source image path")
    p.add_argument("output", help="Target transparent PNG path")
    p.add_argument("--mode", choices=["green", "ivory"], default="green")
    p.add_argument("--no-crop", action="store_true")
    args = p.parse_args()
    remove_chroma(args.input, args.output, mode=args.mode, crop=not args.no_crop)
    print(f"OK: {args.output}")


if __name__ == "__main__":
    main()
