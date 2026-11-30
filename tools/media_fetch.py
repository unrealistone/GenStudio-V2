#!/usr/bin/env python3
"""Fetch verified high-resolution public-domain / CC0 original images (zero API keys).

Verified reliable live sources:
  - cleveland : Cleveland Museum of Art Open Access (CC0 full/print 3000px+ JPEGs)
  - wikimedia : Wikimedia Commons (original full-res file, NEVER low-res thumbs)
  - nasa      : NASA Image & Video Library (public domain original)
  - loc       : Library of Congress (historical photos & maps)
"""
import argparse
import json
import os
import re
import sys
import urllib.parse
import urllib.request
from PIL import Image

HEADERS = {
    "User-Agent": "GenStudio-MediaFetch/1.0 (https://github.com/unrealistone/GenStudio; open-source video tool)",
    "Accept": "application/json, image/*, */*;q=0.8",
}


def http_json(url: str, timeout: int = 15) -> dict:
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))


def download_file(url: str, dst: str, timeout: int = 30) -> None:
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        with open(dst, "wb") as f:
            while True:
                chunk = r.read(65536)
                if not chunk:
                    break
                f.write(chunk)


def safe_slug(text: str, max_len: int = 48) -> str:
    s = re.sub(r"[^a-zA-Z0-9_-]+", "_", text).strip("_").lower()
    return s[:max_len] or "asset"


def search_cleveland(query: str, limit: int) -> list[dict]:
    q = urllib.parse.quote(query)
    url = f"https://openaccess-api.clevelandart.org/api/artworks/?q={q}&has_image=1&cc0=1&limit={limit * 3}"
    data = http_json(url)
    out = []
    for item in data.get("data") or []:
        if len(out) >= limit * 2:
            break
        imgs = item.get("images") or {}
        # Prefer high-res 'print' (~3400px JPEG) over web thumbnail
        best = imgs.get("print") or imgs.get("web") or {}
        img_url = best.get("url")
        if not img_url:
            continue
        out.append({
            "source": "cleveland",
            "title": item.get("title") or f"cma_{item.get('id')}",
            "url": img_url,
            "width_hint": int(best.get("width") or 0),
            "height_hint": int(best.get("height") or 0),
            "license": "CC0 (Cleveland Museum of Art)",
            "page": item.get("url", ""),
        })
    return out


def search_wikimedia(query: str, limit: int) -> list[dict]:
    params = urllib.parse.urlencode({
        "action": "query",
        "generator": "search",
        "gsrsearch": f"{query} filetype:bitmap",
        "gsrnamespace": "6",
        "gsrlimit": str(limit * 4),
        "prop": "imageinfo",
        "iiprop": "url|size|mime|extmetadata",
        "format": "json",
    })
    data = http_json(f"https://commons.wikimedia.org/w/api.php?{params}")
    pages = (data.get("query") or {}).get("pages") or {}
    out = []
    for p in pages.values():
        infos = p.get("imageinfo") or []
        if not infos:
            continue
        info = infos[0]
        mime = info.get("mime", "")
        if mime not in ("image/jpeg", "image/png", "image/webp"):
            continue
        w, h = int(info.get("width") or 0), int(info.get("height") or 0)
        ext = info.get("extmetadata") or {}
        lic = (ext.get("LicenseShortName") or {}).get("value", "Check Wikimedia license")
        out.append({
            "source": "wikimedia",
            "title": p.get("title", "wikimedia_file").replace("File:", ""),
            "url": info.get("url", ""),
            "width_hint": w,
            "height_hint": h,
            "license": lic,
            "page": info.get("descriptionurl", ""),
        })
    return out


def search_nasa(query: str, limit: int) -> list[dict]:
    q = urllib.parse.quote(query)
    data = http_json(f"https://images-api.nasa.gov/search?q={q}&media_type=image")
    items = ((data.get("collection") or {}).get("items") or [])[: limit * 3]
    out = []
    for it in items:
        if len(out) >= limit * 2:
            break
        href = it.get("href")
        title = ((it.get("data") or [{}])[0]).get("title") or "nasa_image"
        if not href:
            continue
        try:
            assets = http_json(href, timeout=10)
            orig = next((u for u in assets if u.lower().endswith(("~orig.jpg", "~large.jpg", "~orig.png"))), None)
            if orig:
                out.append({
                    "source": "nasa",
                    "title": title,
                    "url": orig,
                    "license": "Public Domain (NASA)",
                    "page": orig,
                })
        except Exception:
            continue
    return out


def search_loc(query: str, limit: int) -> list[dict]:
    q = urllib.parse.quote(query)
    data = http_json(f"https://www.loc.gov/photos/?q={q}&fo=json&c={limit * 3}")
    out = []
    for it in data.get("results") or []:
        if len(out) >= limit * 2:
            break
        imgs = it.get("image_url") or []
        best = next((u for u in reversed(imgs) if isinstance(u, str) and u.startswith("http")), None)
        if best:
            out.append({
                "source": "loc",
                "title": it.get("title") or "loc_item",
                "url": best,
                "license": "Library of Congress (verify rights statement on page)",
                "page": it.get("url", ""),
            })
    return out


SEARCHERS = {
    "cleveland": search_cleveland,
    "wikimedia": search_wikimedia,
    "nasa": search_nasa,
    "loc": search_loc,
}


def main() -> None:
    p = argparse.ArgumentParser(description="Fetch verified high-resolution public-domain images.")
    p.add_argument("query", help="Search keywords (English gives best museum archive coverage)")
    p.add_argument("out_dir", help="Target directory for downloaded images and manifest.json")
    p.add_argument("--sources", default="cleveland,wikimedia,nasa", help="Comma-separated: cleveland,wikimedia,nasa,loc")
    p.add_argument("--limit", type=int, default=4, help="Max accepted images total")
    p.add_argument("--min-width", type=int, default=1920, help="Reject images narrower than this (default 1920)")
    p.add_argument("--min-height", type=int, default=1080, help="Reject images shorter than this (default 1080)")
    p.add_argument("--dry-run", action="store_true", help="List candidate URLs without downloading")
    args = p.parse_args()

    os.makedirs(args.out_dir, exist_ok=True)
    sources = [s.strip().lower() for s in args.sources.split(",") if s.strip() in SEARCHERS]
    if not sources:
        print("No valid sources selected.", file=sys.stderr)
        sys.exit(2)

    candidates = []
    per_src = max(2, args.limit)
    for src in sources:
        try:
            found = SEARCHERS[src](args.query, per_src)
            candidates.extend(found)
        except Exception as e:
            print(f"[WARN] Source '{src}' error: {e}", file=sys.stderr)

    if args.dry_run:
        print(json.dumps(candidates[: args.limit * 2], indent=2, ensure_ascii=False))
        return

    accepted = []
    rejected = []
    for idx, c in enumerate(candidates, 1):
        if len(accepted) >= args.limit:
            break
        wh = int(c.get("width_hint") or 0)
        hh = int(c.get("height_hint") or 0)
        if wh and wh < args.min_width:
            rejected.append({"title": c["title"], "reason": f"width_hint {wh} < {args.min_width}"})
            continue
        if hh and hh < args.min_height:
            rejected.append({"title": c["title"], "reason": f"height_hint {hh} < {args.min_height}"})
            continue
        ext = ".png" if c["url"].lower().endswith(".png") else ".jpg"
        fname = f"{idx:02d}_{c['source']}_{safe_slug(c['title'])}{ext}"
        dst = os.path.join(args.out_dir, fname)
        try:
            download_file(c["url"], dst)
        except Exception as e:
            rejected.append({"title": c["title"], "reason": f"download_failed: {e}"})
            continue
        try:
            with Image.open(dst) as im:
                w, h = im.size
        except Exception:
            os.remove(dst)
            rejected.append({"title": c["title"], "reason": "invalid_image"})
            continue

        if w < args.min_width or h < args.min_height:
            os.remove(dst)
            rejected.append({"title": c["title"], "reason": f"too_small ({w}x{h} < {args.min_width}x{args.min_height})"})
            continue

        accepted.append({
            "file": fname,
            "width": w,
            "height": h,
            "source": c["source"],
            "title": c["title"],
            "license": c["license"],
            "page": c["page"],
            "url": c["url"],
        })
        print(f"[PASS] {fname} ({w}x{h}) - {c['license']}")

    manifest = {
        "query": args.query,
        "min_width": args.min_width,
        "min_height": args.min_height,
        "accepted": accepted,
        "rejected": rejected,
    }
    manifest_path = os.path.join(args.out_dir, "manifest.json")
    with open(manifest_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(manifest, f, indent=2, ensure_ascii=False)
    print(f"\nSaved {len(accepted)} verified high-res assets (rejected {len(rejected)} low-res/broken). Manifest: {manifest_path}")
    if not accepted:
        sys.exit(1)


if __name__ == "__main__":
    main()
