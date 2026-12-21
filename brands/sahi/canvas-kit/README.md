# Sahi Canvas & Motion Kit (v1)

37 referans görselden süzülen ve 10 saniyelik 9:16 etütte (`examples/ref_study_10s.html`) gözle doğrulanan **deterministik (seek-safe) Canvas 2D hareket kütüphanesi**.

## İçerik
- **`sahi-canvas-kit.js`:** Sıfır bağımlılıklı, `window.SahiCanvasKit` API'si:
  - `readSahiTokens()` — `palette.css` değişkenlerini doğrudan okur (kafadan hex yok)
  - `drawMaskedLetterPortrait()` — Portreyi/görseli dev foundry harflerinin içine gömer
  - `drawBrushBand()` — Kesintisiz, organik fırça darbesi açılımı
  - `drawRoughLine()`, `drawRoughBox()`, `drawRoughCircle()` — Sabit tohumlu (`mulberry32`) araştırmacı el çizimi vurgular
  - `drawCarrierRibbon()` — Sahneler arası gözü koparmadan taşıyan şerit/çizgi
  - `buildGrainTile()`, `applyGrain()`, `tintLogo()`, `drawDiamond()`, `drawCover()`
  - Ağırlıklı easing'ler (`easeOutExpo`, `easeInOutQuart`, `easeOutCubic`, `easeInOutCubic`)
- **`examples/ref_study_10s.html`:** Onaylı 10 sn 9:16 stil ve hareket referansı.
