#!/usr/bin/env python3
"""GenStudio Zero-Local-GPU Cloud Image Generator (Cross-Device, 16:9 & 9:16).

Engines:
  - cloudflare : Cloudflare Workers AI (flux-2-dev, lucid-origin, flux-1-schnell) via free daily Neurons.
  - gemini     : Google Gemini Native Image Generation (gemini-3.1-flash-image / gemini-2.5-flash-image)
                 with optional --ref-image for Asset Bible style consistency across every shot.

Reads API keys from OS env or Google Drive GenStudio/.env via tools/env_loader.py.
"""
import argparse
import base64
import io
import json
import os
import sys
import urllib.request
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from env_loader import load_genstudio_env
from cost_guard import require_no_extra_cost


def _smart_upscale(im: Image.Image) -> Image.Image:
    """Upscale to broadcast 1080p dimensions matching orientation (1920w landscape, 1080w portrait)."""
    if im.width >= im.height:
        if im.width < 1920:
            target_h = int(round(1920 * im.height / im.width))
            return im.resize((1920, target_h), Image.Resampling.LANCZOS)
    else:
        if im.width < 1080:
            target_h = int(round(1080 * im.height / im.width))
            return im.resize((1080, target_h), Image.Resampling.LANCZOS)
    return im


def generate_gemini_image(
    prompt: str,
    out_path: str,
    model: str = "gemini-3.1-flash-image",
    ref_image: str = "",
    aspect: str = "16:9",
    upscale_1080p: bool = False,
) -> str:
    load_genstudio_env()
    require_no_extra_cost("gemini-api", model)
    api_key = os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY not found in env or Google Drive GenStudio/.env")

    from google import genai
    from google.genai import types

    client = genai.Client(api_key=api_key, http_options={"api_version": "v1beta"})
    contents = []
    if ref_image and os.path.isfile(ref_image):
        contents.append(Image.open(ref_image).convert("RGB"))
        contents.append(
            f"Match the EXACT artistic medium, color palette, lighting, grain, and visual direction of this reference frame. "
            f"No text, no borders, no frames, full-bleed {aspect}.\n\nNew scene:\n" + prompt
        )
    else:
        contents.append(prompt)

    cfg = types.GenerateContentConfig(
        response_modalities=["IMAGE"],
        image_config=types.ImageConfig(aspect_ratio=aspect),
    )
    resp = client.models.generate_content(model=model, contents=contents, config=cfg)

    img_bytes = None
    for cand in getattr(resp, "candidates", []) or []:
        for part in getattr(cand.content, "parts", []) or []:
            inline = getattr(part, "inline_data", None)
            if inline and getattr(inline, "data", None):
                img_bytes = inline.data
                break
        if img_bytes:
            break
    if not img_bytes:
        raise RuntimeError(f"Gemini image generation returned no image: {resp}")

    im = Image.open(io.BytesIO(img_bytes)).convert("RGB")
    if upscale_1080p:
        im = _smart_upscale(im)

    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    im.save(out_path, quality=95)
    print(f"[IMG OK] (gemini:{model}) {out_path} ({im.width}x{im.height})")
    return out_path


def _build_multipart(fields: dict[str, str], files: list[tuple[str, str, bytes, str]] | None = None) -> tuple[bytes, str]:
    boundary = "----GenStudioMultipartBoundary7MA4YWxkTrZu0gW"
    parts: list[bytes] = []
    for k, v in fields.items():
        parts.append(
            f"--{boundary}\r\nContent-Disposition: form-data; name=\"{k}\"\r\n\r\n{v}\r\n".encode("utf-8")
        )
    for field_name, filename, content, ctype in (files or []):
        parts.append(
            f"--{boundary}\r\nContent-Disposition: form-data; name=\"{field_name}\"; filename=\"{filename}\"\r\n"
            f"Content-Type: {ctype}\r\n\r\n".encode("utf-8")
            + content
            + b"\r\n"
        )
    parts.append(f"--{boundary}--\r\n".encode("utf-8"))
    return b"".join(parts), f"multipart/form-data; boundary={boundary}"


def generate_cloudflare_flux(
    prompt: str,
    out_path: str,
    cf_model: str = "@cf/black-forest-labs/flux-2-dev",
    ref_image: str = "",
    width: int = 1280,
    height: int = 720,
    steps: int = 25,
    seed: int | None = None,
    upscale_1080p: bool = False,
) -> str:
    load_genstudio_env()
    require_no_extra_cost("cloudflare-api", cf_model)
    acc_id = os.environ.get("CLOUDFLARE_ACCOUNT_ID", "").strip()
    token = os.environ.get("CLOUDFLARE_API_TOKEN", "").strip()
    if not token or not acc_id:
        raise RuntimeError("CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN must be set in env or Drive .env")

    url = f"https://api.cloudflare.com/client/v4/accounts/{acc_id}/ai/run/{cf_model}"
    if "flux-2-" in cf_model:
        fields = {
            "prompt": prompt,
            "width": str(width),
            "height": str(height),
            "steps": str(steps),
        }
        if seed is not None:
            fields["seed"] = str(seed)
        files = []
        if ref_image and os.path.isfile(ref_image):
            im_ref = Image.open(ref_image).convert("RGB")
            im_ref.thumbnail((512, 512))
            buf = io.BytesIO()
            im_ref.save(buf, format="PNG")
            files.append(("input_image_0", "ref.png", buf.getvalue(), "image/png"))
        body_bytes, ctype_hdr = _build_multipart(fields, files)
        headers = {"Authorization": f"Bearer {token}", "Content-Type": ctype_hdr, "User-Agent": "GenStudio/1.0"}
    elif "flux-1-schnell" in cf_model:
        payload = {"prompt": prompt, "steps": max(1, min(8, steps))}
        if seed is not None:
            payload["seed"] = seed
        body_bytes = json.dumps(payload).encode("utf-8")
        headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json", "User-Agent": "GenStudio/1.0"}
    else:
        payload = {"prompt": prompt, "width": width, "height": height, "num_steps": steps}
        if seed is not None:
            payload["seed"] = seed
        body_bytes = json.dumps(payload).encode("utf-8")
        headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json", "User-Agent": "GenStudio/1.0"}

    req = urllib.request.Request(url, data=body_bytes, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=120) as resp:
            raw = resp.read()
            ctype = resp.headers.get("Content-Type", "")
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"Cloudflare AI HTTP {exc.code}: {body}") from exc

    if "application/json" in ctype:
        data = json.loads(raw.decode("utf-8"))
        res = data.get("result") or {}
        if isinstance(res, dict) and "image" in res:
            img_bytes = base64.b64decode(res["image"])
        else:
            raise RuntimeError(f"Unexpected Cloudflare JSON response: {data}")
    else:
        img_bytes = raw

    im = Image.open(io.BytesIO(img_bytes)).convert("RGB")
    if upscale_1080p:
        im = _smart_upscale(im)

    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    im.save(out_path, quality=95)
    print(f"[IMG OK] (cloudflare:{cf_model}) {out_path} ({im.width}x{im.height})")
    return out_path


def main() -> None:
    p = argparse.ArgumentParser(description="Generate consistent 16:9 or 9:16 cloud visuals (Cloudflare Flux / Gemini).")
    p.add_argument("--engine", choices=["cloudflare", "gemini"], default="cloudflare")
    p.add_argument("--model", default="gemini-3.1-flash-image")
    p.add_argument("--cf-model", default="@cf/black-forest-labs/flux-2-dev")
    p.add_argument("--width", type=int, default=1280)
    p.add_argument("--height", type=int, default=720)
    p.add_argument("--steps", type=int, default=25)
    p.add_argument("--seed", type=int, default=None)
    p.add_argument("--prompt", required=True)
    p.add_argument("--ref-image", default="", help="Optional Asset Bible reference image for style lock")
    p.add_argument("--aspect", default="16:9")
    p.add_argument("--out", required=True)
    p.add_argument("--upscale", action="store_true", help="Optional delivery resizing; does not recover original detail")
    p.add_argument("--no-upscale", action="store_true", help=argparse.SUPPRESS)
    args = p.parse_args()

    width, height = args.width, args.height
    if args.aspect == "9:16" and width == 1280 and height == 720:
        width, height = 720, 1280

    if args.engine == "gemini":
        generate_gemini_image(args.prompt, args.out, args.model, args.ref_image, args.aspect, args.upscale and not args.no_upscale)
    else:
        generate_cloudflare_flux(
            args.prompt,
            args.out,
            cf_model=args.cf_model,
            ref_image=args.ref_image,
            width=width,
            height=height,
            steps=args.steps,
            seed=args.seed,
            upscale_1080p=args.upscale and not args.no_upscale,
        )


if __name__ == "__main__":
    main()
