---
name: sahi-canvas
description: Sahi ana markası için deterministik (seek-safe) Canvas 2D hareket dili (`brands/sahi/canvas-kit/sahi-canvas-kit.js`). Kopuk slaytlar yerine tek kesintisiz akışta harf içi maske, fırça şeridi, kesik yarık, araştırmacı masaüstü kamera gezintisi ve taşıyıcı şerit uygular.
---

# Sahi Canvas & Motion Sistemi

`brands/sahi/canvas-kit/sahi-canvas-kit.js` bir **şablon listesi değil, hareket araç kutusudur**. `brands/sahi/` içinde bitmiş HTML örneği tutulmaz; her sahne konuya özel sıfırdan kurulur.

## Kullanım Yöntemi
1. Önce yalnız `brands/sahi/references/` içindeki tam çözünürlüklü referans görsellere (`ref_01`–`ref_37`) bak; o videonun konusuna özgü **2–3 farklı kısa görsel yön** çıkar ve en uygununu seç.
2. Yalnız konunun gerçekten ihtiyaç duyduğu hareket araçlarını seç (hepsini zorla bir videoya tıkıştırma; gerçek video klibin güçlü olduğu anları grafikle boğma):
   - Kesik yarık açılışı (`clip()`)
   - Harf içi portre/görüntü maskesi (`drawMaskedLetterPortrait`) + organik fırça bandı (`drawBrushBand`)
   - Araştırmacı masaüstü kamera gezintisi (`drawRoughLine`, `drawRoughBox`, `drawRoughCircle`)
   - Sürekli taşıyıcı şerit (`drawCarrierRibbon`)
   - Heykelsi kapanış (`tintLogo` + `drawDiamond`)
3. **Teknik ilkeler:**
   - Renkler `readSahiTokens()` ile `palette.css`'ten okunur.
   - Fontlar `document.fonts.ready` sonrası yerel `typography.css` foundry havuzundan gelir.
   - `Math.random()` / `Date.now()` yasak; daima `mulberry32(seed)` ve `window.__gsSeek(timeSec, frameIdx)` kullanılır.
   - Render: `node tools/render_webcodecs.mjs --html <sahne.html> --out <mp4> --sheet <2x2.png> --fps 30 --duration <sn> --width 1080 --height 1920`.

## Reel yapı taşları
Vuruş saati, sözle kilitli yazı, sahne seçimi ve taşıyıcı çizgi `brands/sahi/motion-kit/sahi-reel-kit.js` içinde hazır. Sahnede bir `<script>` içine `/*@sahi-reel-kit*/` yaz; yürütücü dosyayı render öncesi içine gömer ve `sahiReel.*` ile kullanırsın. Bunlar şablon değil, yapı taşıdır.

## Uygulama kontrolü
Bu skill'i uygularken kendine sor. Bir maddeye "hayır" diyorsan devam etmeden düzelt.
- Referans görsellere bakıp konuya özgü yönü sen mi seçtin?
- Canvas kitinden en az iki mekanik sahnede gerçekten çalışıyor mu?
- Rastgelelik ve saat yerine tohumlu rastgele ve mutlak zaman mı kullanıyorsun?
