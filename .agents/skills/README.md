# GenStudio Ortak Ajan Yetenekleri (10 Çekirdek Skill + 35 Uzmanlık Kılavuzu)

Bu klasördeki 10 çekirdek beceri Antigravity, Claude Code, Codex ve Kimi tarafından ortak okunur; bağlam şişirmeden her proje için doğru araçları ve `playbooks/` altındaki 35 MIT/Apache uzmanlık kılavuzunu devreye alır.

| Çekirdek Beceri | Görevi |
|---|---|
| `genstudio-director` | Ana yönlendirici: `tools/route_project.py` ile video türüne göre doğru motoru, repoyu ve `playbooks/` kılavuzlarını seçer. |
| `genstudio-script` | Seslendirme metni: birincil kaynaktan malzeme, kanalın onaylı örnekleri (`brands/<marka>/anlatim-ornekleri.md`), Türkçe cümle kuruluşu, ayrı doğruluk kontrolü ve `tools/script_check.py`. Kontrolden geçmeyen metin seslendirilemez. |
| `genstudio-footage` | Ekran kaydı analizi, CPU kelime zaman damgası (`faster-whisper`), `auto-editor`, hassas senkron ve `.otio`/`.fcpxml` export. |
| `genstudio-visuals` | Yüksek çözünürlüklü açık arşivler (`media_fetch.py`), `asset_gate.py` kalite kilidi, referans zinciri, HyperFrames / Manim / Remotion / Map-Kit. |
| `genstudio-motion-craft` | Hareketli tipografi, kompozisyon hiyerarşisi, ağırlıklı easing ve slop-karşıtı zanaat ilkeleri. |
| `genstudio-audio-edit` | `audio_master.py` ile Pedalboard vokal temizliği, gerçek SFX/müzik ducking ve kesin `48kHz / -14 LUFS` yayın çıkışı. |
| `genstudio-subtitles` | `engine/subtitle-kit/make_ass.py` ile 9:16 güvenli alan korumalı kinetik kelime altyazısı ve 16:9 yayın altyazısı. |
| `genstudio-critic` | `asset_gate.py`, `preview_frames.py` ve `critic_pack.py` ile render öncesi/sonrası sert kalite denetimi. |
| `genstudio-3d` | Gerektiğinde bağımsız 3D video sahne üretimi, motor seçimi, gerçek render ve görsel doğrulama. |
| `genstudio-cad` | Ürün-bağımsız, ücretsiz ve MCP'siz katı B-Rep CAD modelleme (`build123d` -> `.step`), `evidence.json` kanıt disiplini ve `tools/cad_verify.py` çoklu açı/kesit doğrulaması. |

Onaylı kapsamlı öğrenme referansları learning-index.json üzerinden seçilir. [Ortak öğrenme akışı](../../knowledge/LEARNING.md). Mevcut skill'ler korunur; indeks yalnız ilgili parça ve sürüme işaret eder.
