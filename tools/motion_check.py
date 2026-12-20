#!/usr/bin/env python3
"""Check an HTML/JS motion composition against the genstudio-motion-craft / visuals rules.

Checks: deterministic (no Date.now / Math.random / performance.now / setTimeout-driven animation,
no tl.call DOM mutation), GSAP timelines paused (seekable), weighted easing (not mostly linear),
staggered entrances when many elements animate, no plain opacity-only text reveals as the only motion.
Usage: python tools/motion_check.py <composition.html|.js>
"""
import re
import sys


def main() -> int:
    if len(sys.argv) < 2:
        print("Kullanım: python tools/motion_check.py <kompozisyon.html|.js>")
        return 2
    path = sys.argv[1]
    try:
        text = open(path, encoding="utf-8-sig").read()
    except (OSError, UnicodeDecodeError) as e:
        print(f"FAIL: dosya okunamadı: {e}")
        return 1
    code = re.sub(r"/\*[\s\S]*?\*/|//[^\n]*", "", text)
    problems = []
    for pat, why in [(r"\bDate\.now\s*\(", "Date.now()"), (r"\bMath\.random\s*\(", "Math.random()"),
                     (r"\bperformance\.now\s*\(", "performance.now()"), (r"\bsetTimeout\s*\(|\bsetInterval\s*\(", "setTimeout/setInterval")]:
        if re.search(pat, code):
            problems.append(f"deterministik değil: {why} kullanılmış (sabit tohum ve seek edilebilir zaman çizelgesi kullan)")
    if re.search(r"\.call\s*\(", code) and re.search(r"\btl\b|timeline", code):
        problems.append("tl.call() ile DOM değişikliği yasak; zaman çizelgesi tween'leri kullan")
    timelines = re.findall(r"gsap\.timeline\s*\(([^)]*)\)", code)
    if timelines and not all(re.search(r"paused\s*:\s*true", t) for t in timelines):
        problems.append("gsap.timeline paused:true değil (render için seek edilebilir olmalı)")
    tweens = re.findall(r"\.(?:to|from|fromTo)\s*\(", code)
    eases = re.findall(r"ease\s*:\s*[\"']([^\"']+)[\"']", code)
    if len(tweens) >= 3:
        flat = [e for e in eases if e in ("linear", "none", "power0.inOut", "power0.out", "power0.in")]
        if not eases or len(flat) > len(eases) / 2:
            problems.append(f"hareketlerin çoğu düz/linear ({len(flat)}/{max(len(eases), 1)} ease); giriş-çıkışlarda power3.out/expo.out gibi ağırlıklı eğri kullan")
    if len(tweens) >= 6 and not re.search(r"stagger\s*:", code) and not re.search(r"maskedWordReveal|maskedClipWipe", code):
        problems.append("çok sayıda öğe var ama kademeli giriş (stagger) yok; öğeler aynı anda belirmesin")
    only_opacity = re.findall(r"\{\s*opacity\s*:\s*[01](?:\.0)?\s*\}", code)
    if len(only_opacity) >= 3 and not re.search(r"maskedWordReveal|maskedClipWipe|clipPath|clip-path|\by\s*:|yPercent|scale", code):
        problems.append("yazılar yalnız opacity ile açılıyor; maskeli giriş (maskedWordReveal/maskedClipWipe) kullan")
    for x in problems:
        print("FAIL: " + x)
    if not problems:
        print("PASS: " + path)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
