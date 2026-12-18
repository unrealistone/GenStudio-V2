# Video-Shotcraft — Sinematik Sahne Tarifleri ve Beat-Sync Kılavuzu

Kaynak: `Vincentwei1021/video-shotcraft` (Apache-2.0 — 124 sahne tarifi, 150 hareket önizlemesi, beat-sync, Motion Workbench).

GenStudio reposunu 1.200+ önizleme dosyasıyla şişirmemek için `video-shotcraft` isteğe bağlı olarak tek komutla kurulur ve ürün tanıtımı / lansman / showreel projelerinde Remotion + beat-sync hattıyla birlikte kullanılır.

## Ne Zaman Kullanılır?
- SaaS / uygulama / ürün tanıtım videoları (promo, launch, feature showcase)
- Müzik vuruşuna (*beat*) tam oturan hızlı tempolu showreel ve reklam kurguları
- Tarayıcıda metin/renk/zamanlama ince ayarı (*Motion Workbench*) gerektiğinde

## İsteğe Bağlı Kurulum (Gerektiğinde)
```bash
npx skills add Vincentwei1021/video-shotcraft
```
Gereksinimler: Node.js 18+, yerel Chromium (Remotion için) ve `FFmpeg`. Ek ücretli API veya GPU gerekmez.

## GenStudio ile Birlikte Çalışma Kuralları
1. **Önce ritim ve sahne planı:** Müziğin beat zamanlarını çıkar; her sahneyi bir *shot recipe* kartıyla eşleştir.
2. **Geçiş sürekliliği:** Sahne geçişlerinde `playbooks/hyperframes-engine/motion-doctrine.md` (Vector Law) kurallarını koru.
3. **Ses ve SFX:** Ücretsiz/yerel SFX kütüphanesini kullan; son ses miksajını daima `python tools/audio_master.py` (-14 LUFS / 48kHz) ile kilitle.
4. **Görsel denetim:** Render sonrası `python tools/critic_pack.py` + `playbooks/design-craft/composition-design-review.md` kapısından geçir.
