#!/usr/bin/env python3
"""Fetch real HD video footage (cutscenes / B-roll) and apply Sahi unified filmic grade.

Zero-key sources:
  - wikimedia : Wikimedia Commons original video clips (.webm / .mp4 / .ogv)
  - nasa      : NASA Image & Video Library original HD MP4 clips
Optional key sources (auto-loaded from GenStudio/.env if set):
  - pexels    : Pexels HD/4K vertical & horizontal B-roll (PEXELS_API_KEY)
  - pixabay   : Pixabay HD/4K video B-roll (PIXABAY_API_KEY)

Also provides `grade` subcommand to unify heterogeneous real-world clips/photos
under one cohesive Sahi cinematic look (matte lifted blacks, subtle warm-mineral /
cool-shadow split tone, organic 35mm film grain, subtle optical vignette).
"""
import argparse
import json
import os
import re
import subprocess
import sys
import urllib.parse
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from env_loader import load_genstudio_env

HEADERS = {
    "User-Agent": "GenStudio-FootageFetch/1.0 (https://github.com/unrealistone/GenStudio; open-source video tool)",
    "Accept": "application/json, video/*, */*;q=0.8",
}


def http_json(url: str, extra_headers: dict | None = None, timeout: int = 20) -> dict:
    hdrs = dict(HEADERS)
    if extra_headers:
        hdrs.update(extra_headers)
    req = urllib.request.Request(url, headers=hdrs)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))


def download_file(url: str, dst: str, timeout: int = 60) -> None:
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=timeout) as r, open(dst, "wb") as f:
        while True:
            chunk = r.read(131072)
            if not chunk:
                break
            f.write(chunk)


def safe_slug(text: str, max_len: int = 44) -> str:
    s = re.sub(r"[^a-zA-Z0-9_-]+", "_", text).strip("_").lower()
    return s[:max_len] or "clip"


def search_nasa_video(query: str, limit: int) -> list[dict]:
    q = urllib.parse.quote(query)
    data = http_json(f"https://images-api.nasa.gov/search?q={q}&media_type=video")
    items = (data.get("collection") or {}).get("items") or []
    out = []
    for it in items:
        if len(out) >= limit:
            break
        meta = (it.get("data") or [{}])[0]
        href = it.get("href")
        if not href:
            continue
        try:
            assets = http_json(href)
            mp4s = [u for u in assets if isinstance(u, str) and u.lower().endswith(".mp4") and "~mobile" not in u.lower()]
            best = next((u for u in mp4s if "~orig" in u.lower() or "~large" in u.lower()), mp4s[0] if mp4s else None)
            if not best:
                continue
            if best.startswith("http://"):
                best = "https://" + best[7:]
            out.append({
                "source": "nasa",
                "title": meta.get("title") or "nasa_video",
                "url": best,
                "license": "Public Domain (NASA)",
                "author": meta.get("center") or "NASA",
            })
        except Exception:
            continue
    return out


def search_wikimedia_video(query: str, limit: int) -> list[dict]:
    params = urllib.parse.urlencode({
        "action": "query",
        "generator": "search",
        "gsrsearch": f"{query} filetype:video",
        "gsrnamespace": "6",
        "gsrlimit": str(limit * 3),
        "prop": "imageinfo",
        "iiprop": "url|size|mime|extmetadata",
        "format": "json",
    })
    data = http_json(f"https://commons.wikimedia.org/w/api.php?{params}")
    pages = (data.get("query") or {}).get("pages") or {}
    out = []
    for p in pages.values():
        if len(out) >= limit:
            break
        infos = p.get("imageinfo") or []
        if not infos:
            continue
        inf = infos[0]
        url = inf.get("url") or ""
        w = int(inf.get("width") or 0)
        if not url or w < 640:
            continue
        ext = inf.get("extmetadata") or {}
        lic = ((ext.get("LicenseShortName") or {}).get("value") or "Wikimedia Commons").strip()
        artist = re.sub(r"<[^>]+>", "", ((ext.get("Artist") or {}).get("value") or "Wikimedia Contributor")).strip()
        out.append({
            "source": "wikimedia",
            "title": p.get("title", "wikimedia_video").replace("File:", ""),
            "url": url,
            "width": w,
            "height": int(inf.get("height") or 0),
            "license": lic,
            "author": artist[:80],
        })
    return out


def search_pexels_video(query: str, limit: int, orientation: str = "portrait") -> list[dict]:
    load_genstudio_env()
    key = os.environ.get("PEXELS_API_KEY", "").strip()
    if not key:
        return []
    q = urllib.parse.quote(query)
    url = f"https://api.pexels.com/videos/search?query={q}&per_page={limit * 2}&orientation={orientation}"
    data = http_json(url, extra_headers={"Authorization": key})
    out = []
    for v in data.get("videos") or []:
        if len(out) >= limit:
            break
        files = sorted(v.get("video_files") or [], key=lambda x: int(x.get("width") or 0), reverse=True)
        hd = next((f for f in files if 720 <= int(f.get("width") or 0) <= 2160 and f.get("link")), files[0] if files else None)
        if not hd:
            continue
        out.append({
            "source": "pexels",
            "title": f"pexels_{v.get('id')}",
            "url": hd["link"],
            "width": int(hd.get("width") or 0),
            "height": int(hd.get("height") or 0),
            "license": "Pexels License",
            "author": (v.get("user") or {}).get("name") or "Pexels Creator",
        })
    return out


def apply_sahi_film_grade(in_path: str, out_path: str, aspect: str = "9:16", max_dur: float = 8.0, style: str = "editorial") -> None:
    """Conform any real video/photo to 30fps 1080x1920 (or 1920x1080) with Sahi's unified matte 35mm film grade."""
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    tw, th = (1080, 1920) if aspect == "9:16" else (1920, 1080)

    # Sahi cohesive film grade: desaturated natural chroma, lifted matte obsidian shadows,
    # subtle warm-stone highlight / deep-slate shadow split, fine organic 35mm temporal grain, soft vignette.
    if style == "mystic":
        grade = (
            "eq=contrast=1.07:brightness=-0.02:saturation=0.76,"
            "colorbalance=rs=-0.03:gs=-0.01:bs=0.04:rh=0.05:gh=0.03:bh=-0.03,"
            "curves=m='0/0.045 0.25/0.23 0.75/0.77 1/0.96',"
            "noise=c0s=8:c0f=t+u,vignette=PI/4.5"
        )
    else:
        grade = (
            "eq=contrast=1.05:brightness=-0.01:saturation=0.84,"
            "colorbalance=rs=-0.02:gs=0.00:bs=0.03:rh=0.04:gh=0.02:bh=-0.02,"
            "curves=m='0/0.035 0.22/0.21 0.78/0.79 1/0.97',"
            "noise=c0s=6:c0f=t+u,vignette=PI/5"
        )

    vf = f"scale={tw}:{th}:force_original_aspect_ratio=increase,crop={tw}:{th},fps=30,format=yuv420p,{grade}"
    is_img = bool(re.search(r"\.(?:jpg|jpeg|png|webp)$", in_path, re.I))
    cmd = ["ffmpeg", "-y", "-v", "error"]
    if is_img:
        cmd += ["-loop", "1", "-t", str(max_dur), "-i", in_path]
    else:
        cmd += ["-t", str(max_dur), "-i", in_path]
    cmd += ["-vf", vf, "-an", "-c:v", "libx264", "-crf", "18", "-preset", "fast", "-movflags", "+faststart", out_path]
    subprocess.run(cmd, check=True)


def main() -> None:
    p = argparse.ArgumentParser(description="GenStudio Real Video Cutscene Fetcher & Sahi Film Grade CLI.")
    sub = p.add_subparsers(dest="cmd", required=True)

    pf = sub.add_parser("fetch", help="Search and download real HD video B-roll / cutscenes")
    pf.add_argument("query", help="English search query (e.g. 'semiconductor cleanroom', 'server room')")
    pf.add_argument("out_dir", help="Destination folder")
    pf.add_argument("--sources", default="pexels,nasa,wikimedia")
    pf.add_argument("--limit", type=int, default=2)
    pf.add_argument("--grade", choices=["none", "editorial", "mystic"], default="editorial")
    pf.add_argument("--aspect", choices=["9:16", "16:9"], default="9:16")
    pf.add_argument("--max-dur", type=float, default=6.0)

    pg = sub.add_parser("grade", help="Unify any real video clip or photo under Sahi's 35mm filmic grade")
    pg.add_argument("input", help="Input video or image")
    pg.add_argument("output", help="Output graded .mp4")
    pg.add_argument("--style", choices=["editorial", "mystic"], default="editorial")
    pg.add_argument("--aspect", choices=["9:16", "16:9"], default="9:16")
    pg.add_argument("--max-dur", type=float, default=6.0)

    args = p.parse_args()
    if args.cmd == "grade":
        apply_sahi_film_grade(args.input, args.output, args.aspect, args.max_dur, args.style)
        print(json.dumps({"status": "ok", "output": os.path.abspath(args.output), "style": args.style}))
        return

    os.makedirs(args.out_dir, exist_ok=True)
    srcs = [s.strip().lower() for s in args.sources.split(",") if s.strip()]
    found = []
    if "pexels" in srcs:
        found.extend(search_pexels_video(args.query, args.limit, "portrait" if args.aspect == "9:16" else "landscape"))
    if "nasa" in srcs and len(found) < args.limit:
        found.extend(search_nasa_video(args.query, args.limit - len(found)))
    if "wikimedia" in srcs and len(found) < args.limit:
        found.extend(search_wikimedia_video(args.query, args.limit - len(found)))

    manifest = []
    for idx, item in enumerate(found[: args.limit]):
        ext = os.path.splitext(urllib.parse.urlparse(item["url"]).path)[1] or ".mp4"
        raw_p = os.path.join(args.out_dir, f"{idx+1:02d}_{safe_slug(item['title'])}_raw{ext}")
        download_file(item["url"], raw_p)
        final_p = raw_p
        if args.grade != "none":
            graded_p = os.path.join(args.out_dir, f"{idx+1:02d}_{safe_slug(item['title'])}_sahi.mp4")
            apply_sahi_film_grade(raw_p, graded_p, args.aspect, args.max_dur, args.grade)
            final_p = graded_p
        item["local_raw"] = os.path.abspath(raw_p)
        item["local_file"] = os.path.abspath(final_p)
        manifest.append(item)

    man_path = os.path.join(args.out_dir, "footage_manifest.json")
    with open(man_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
    print(json.dumps({"fetched": len(manifest), "manifest": os.path.abspath(man_path), "items": manifest}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
