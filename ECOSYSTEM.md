# GenStudio Ekosistem, Motor ve Risk/Fayda Matrisi

GenStudio tek bir motora, tek bir video türüne, tek bir bilgisayara veya tek bir yapay zekâ modeline kilitlenmez. Her video projesinde `python tools/route_project.py --genre <tür>` önerileri, gerçek kurulu yetenekler ve görev gereksinimleriyle karşılaştırılır. Yönlendirici motorları kilitlemez.

## 1. Çekirdek Yığın (Cihazda Kurulu Olduğu ve Çalıştığı Doğrulanır)

| Katman | Proje / Repo | Lisans | Ne İçin Kullanılır | Risk & Koruma |
|---|---|---|---|---|
| **2D Motion & Web Video** | `heygen-com/hyperframes` + `GSAP` + `Rough.js` + `D3` | Apache-2.0 / MIT / ISC | Hareketli tipografi, 2D katmanlı sahneler, el çizimi vurgular, harita, veri grafikleri, şeffaf overlay | `tl.call()` DOM mutasyonu paralel render'ı bozar; sadece seek-safe `fromTo/to` kullanılır (`engine/motion-kit/`). Telemetri/bulut çağrıları temizlendi. |
| **Kurgu & Senkron Backbone** | `FFmpeg` + `PySceneDetect` + `faster-whisper` (CPU `int8`) | LGPL/BSD/MIT | Ekran kaydı sahne analizi, kelime-hizalı seslendirme senkronu, hızlandırma/dondurma, birleştirme | `loudnorm` 96kHz'e çıkarıp sesi bozabilir -> `tools/audio_master.py` sonunda zorunlu `aresample=48000` kilitlidir. |
| **Otomatik Kesim & NLE Köprüsü** | `WyattBlue/auto-editor` + `OpenTimelineIO` | Unlicense / Apache-2.0 | Konuşma/ekran kaydı boşluk kesimi ve MCP gerektirmeden **DaVinci Resolve Free (`.fcpxml`) / Premiere (`.xml`) / `.otio`** aktarımı | Belgesel/hikâyede agresif sessizlik kesimi nefesi bozar; yalnızca uygun türde ve güvenli boşluk (`--margin`) ile kullanılır. |
| **Yayın Ses İşleme** | `spotify/pedalboard` + FFmpeg `sidechaincompress` & `loudnorm` | GPL-3.0 / LGPL | CPU üzerinde temiz vokal EQ/kompresyon, konuşma altı otomatik müzik kısma, kesin `-14 LUFS / 48kHz` master | Kodla sinüs dalgası SFX üretmek **yasaktır**; Google Drive'daki gerçek ticari güvenli SFX/müzik kütüphanesi kullanılır (`tools/init_drive_library.py`). |
| **Referans İnceleme** | `yt-dlp/yt-dlp` | Unlicense | Kullanıcının verdiği referans videoların kare/ritim/kompozisyon analizi | Sadece eğitim/analiz ve izinli medya için kullanılır; telifli içeriği videoda kullanma. |
| **Yüksek Çözünürlüklü Açık Arşivler** | Cleveland Museum of Art (CC0 3000px+), Wikimedia (orijinal), NASA, LoC | CC0 / Public Domain | API anahtarı olmadan tam çözünürlüklü (`>=1920px`) tarihi/bilimsel/sanatsal kaynaklar (`tools/media_fetch.py`) | Pikselli küçük görsel büyütmeyi önlemek için `tools/asset_gate.py` gerçek yerleşim boyutu verilirse düşük çözünürlüklü kaynakları reddeder; küçük katmanlar tam ekran standardına zorlanmaz. |
| **Altyazı Motoru** | `engine/subtitle-kit/make_ass.py` | GenStudio | 9:16 Shorts/Reels kelime vurgulu kinetik `.ass` (güvenli alan korumalı) ve 16:9 temiz `.srt`/`.ass` | 9:16 videoda alt %22 UI alanına yazı konmaz. |
| **Uzmanlık Kılavuzları (50 Playbook)** | `iart-ai/*` (10), `jakubkrehel/skills` (4), `heygen-com/hyperframes` (9), `video-use` (1), `Orkas-VideoStudio` (2), `claude-remotion-skill` (1), `video-shotcraft` (1), `ViMax` (2), `aimvgg` / `OpenMontage` (3) | MIT / Apache-2.0 | `playbooks/` içinde kurulu; her turda bağlam şişirmez, sadece `route_project.py` seçtiğinde okunur | `playbooks/THIRD_PARTY_LICENSES.md` altında tam lisans kaydı tutulur. |

## 2. İhtiyaca Göre Açılan İkincil / Opsiyonel Motorlar (Bloat Önleme)

Her bilgisayarı gereksiz 2–4 GB bağımlılıkla doldurmamak için bu motorlar **yalnızca o video türü gerektiğinde** tek komutla kurulur:

| Motor / Repo | Lisans | Ne Zaman Seçilir | Nasıl Kurulur | Bilinmesi Gereken Risk |
|---|---|---|---|---|
| **Manim Community** (`ManimCommunity/manim`) | MIT | Matematik, geometri (örn. Türk/İran geometrik oranları), algoritma, fizik anlatımları | `python tools/setup_env.py --with-optional manim` | `MathTex` için LaTeX (~2GB) gerekir; `Text`/Pango + geometrik `VMobject` ile LaTeX'siz çalışır (`engine/manim-kit/`). |
| **Remotion** (`remotion-dev/remotion` + `remotion-dev/skills`) | Source-Available (3 kişiye kadar ücretsiz) | React/Tailwind bileşenli SaaS, UI, dinamik veri/dashboard videoları | `npx create-video@latest` / `npx skills add remotion-dev/skills` | **Lisans sınırı:** 4+ kişilik şirket/ticari ölçekte ücretli lisans ister. |
| **Motion Canvas** (`motion-canvas/motion-canvas`) | MIT | Seslendirmeye bağlı teknik kod/mimari diyagram animasyonları + görsel önizleme | `npm init @motion-canvas@latest` | Proje kurulumu HyperFrames'ten biraz daha ağırdır. |
| **OpenFilm** (`openfilm/openfilm`) | MIT | Görsel zaman çizelgesi / screening / renk önizleme stüdyosu istendiğinde | `npx -y openfilm@latest` | Ayrı stüdyo arayüzü açar; sade CLI hatlarında HyperFrames daha hızlıdır. |
| **PyCaps** (`francozanardi/pycaps`) | MIT | Gelişmiş CSS animasyonlu dikey Reels/TikTok altyazıları | `python tools/setup_env.py --with-optional pycaps` | Ek tarayıcı/render yükü getirir; hafif işler için `engine/subtitle-kit/make_ass.py` yeterlidir. |
| **Stable-TS** (`jianfch/stable-ts`) | MIT | Zor/gürültülü konuşmalarda daha hassas kelime hizalaması | `python tools/setup_env.py --with-optional stable-ts` | Çoğu temiz kayıtta kurulu `faster-whisper` yeterlidir. |
| **MapLibre GL JS** (`maplibre/maplibre-gl-js`) | BSD-3 | 3D binalı/vektör karolu etkileşimli coğrafi harita uçuşları | HTML/CDN veya proje `npm install maplibre-gl` | Headless bulut ortamında WebGL desteğine dikkat edilmeli; garantili offline çözüm `engine/map-kit/` (D3/SVG) şablonudur. |
| **build123d + OpenCASCADE** (`gumyr/build123d`, opsiyonel `bd_warehouse`) | Apache-2.0 | Ürün-bağımsız katı B-Rep CAD modelleme (Fusion/FreeCAD/3B baskı için native `.step` + `tools/cad_verify.py`) | `python tools/setup_env.py --with-optional cad` (veya izole yerel SSD venv) | `venv` kesinlikle Google Drive veya Git içine kurulmaz; `brep_valid=True` tek başına yetmez, `cad_sheet.png` + birincil referans görsel denetimi zorunludur. |
| **Video-Shotcraft** (`Vincentwei1021/video-shotcraft`) | Apache-2.0 | 124 hazır sinematik sahne tarifi, beat-sync ve tarayıcı Motion Workbench (ürün tanıtımı / showreel) | `npx skills add Vincentwei1021/video-shotcraft` | Node.js 18+ ve Remotion/Chromium gerektirir; hafif kılavuzu `playbooks/motion-design/video-shotcraft-guide.md` içinde hazırdır. |
| **VideoLingo** (`Huanshere/VideoLingo`) | Apache-2.0 | Netflix seviyesinde altyazı bölme, bağlam-duyarlı video çeviri ve CosyVoice2/GPT-SoVITS çok dilli dublaj | Ayrı çalışma klasöründe `git clone https://github.com/Huanshere/VideoLingo` | Yerel ses klonlama/dublaj için NVIDIA GPU (CUDA) veya bulut GPU (Modal) önerilir; sadece çeviri/dublaj işinde açılır. |
| **NarratoAI** (`linyqh/NarratoAI`) | MIT | Film/dizi/video özet ve yorumlama (*recap / commentary*) otomatik kurgusu | Ayrı çalışma klasöründe `git clone https://github.com/linyqh/NarratoAI` | Sadece recap/yorumlama videoları için opsiyoneldir. |

## 3. Bilinçli Olarak Hariç Tutulanlar ve Sınırlar (Risk / Maliyet Analizi)
- **AGPL-3.0 repolar (örn. `OpenMontageInc/OpenMontage`):** GenStudio kişisel video üretimi için kullanılır; `OpenMontage`'ın tamamı şişkinlik ve ücretli API bağımlılıkları nedeniyle kopyalanmaz, yalnızca referans video üretim akışı gibi seçili ücretsiz kalıplar uyarlanır.
- **Ücretli API ve bulut render servisleri (Runway, ElevenLabs API kredisi, HeyGen Cloud Render vb.):** Ek ücret yasağı gereği kapalı; seslendirme/görsel yalnızca kullanıcının mevcut abonelikleri veya ücretsiz kaynaklarla yapılır.
- **Yerel GPU modelleri:** Çekirdek sisteme zorunlu bağımlılık olarak eklenmez. Mevcut uygun cihazda kurulu, ücretsiz ve doğrulanmışsa kullanılabilir.
- **BBC Sound Effects ücretsiz sitesi:** Ticari/gelirli YouTube videolarına izin vermeyen RemArc lisansı nedeniyle hariç tutuldu.

## 4. Çoklu Cihaz ve Bulut Çalışma Modeli
- **GitHub (`GenStudio`):** Yalnızca kurallar, 9 çekirdek beceri, 35 uzmanlık kılavuzu, `tools/`, `engine/`, `brands/` ve `.devcontainer/` bulunur (hafif ve temiz).
- **Google Drive (Resmi Drive for Desktop):** Tüm video projeleri (`PROJECT.md`, ham kayıtlar, sesler, onaylı görseller, çıktılar) ve ortak `SFX / Music / Fonts / LUTs` kütüphanesi.
- **Ev PC / İş PC kurulumu:** `git pull` + `python tools/setup_env.py` (tek komut).
- **PC kapalıyken / iPad'den devam:** GitHub Codespaces (`.devcontainer/devcontainer.json` hazır — Node 22, Python 3.12, FFmpeg, Cairo/Pango otomatik kurulur).
