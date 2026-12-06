# Marka Profili — UNREALISTONE

## 1. Kimlik ve Hedef Kitle
- **Kanal / Müşteri:** UNREALISTONE (Ana Kanal)
- **Ana Konular:** Teknoloji, tasarım, sanat, tarih/belgesel, hikâye anlatımı, yapay zekâ ve ekran kayıtlı derin anlatımlar (çoklu video türü)
- **Hedef Kitle:** Meraklı, görsel zevki olan, yüzeysel içerikten sıkılmış Türkçe (ve gerektiğinde uluslararası) izleyiciler
- **Varsayılan Formatlar:** 16:9 `1920x1080` (30/60fps) uzun YouTube, 9:16 `1080x1920` Shorts/Reels

## 2. Görsel Kimlik (Kilitli Çerçeve)
İlham kaynağı: **Türk ve İran halı dokusunun yapısal oranları ile İran mimarisinin çağdaş geometrik ilkeleri** — temiz modüler ızgaralar, dengeli sınır çizgileri, bilinçli asimetri ve güçlü mimari boşluk. Süsleme amaçlı klişe desenler değil, *yapısal geometri* kullanılır.

| Rol | Hex / Değer | Kullanım Kuralı |
|---|---|---|
| Ana zemin (açık / sıcak taş-kireç) | `#F2ECE1` | Editoryal, illüstrasyon, açıklayıcı ve hikâye sahneleri |
| Ana zemin (koyu / derin gece taşı) | `#16181A` | Sinematik, belgesel, ekran kaydı çerçevesi ve yüksek kontrastlı sahneler |
| İkincil yüzey | `#E5DCCB` (açık) / `#212529` (koyu) | İnce katman ayrımı, harita/grafik zemini |
| Ana metin (mürekkep) | `#1B1A18` (açıkta) / `#F0EAE0` (koyuda) | Saf `#000000` / `#FFFFFF` yerine göz yormayan yüksek kontrast |
| Tek ana vurgu (kök boya / pişmiş toprak) | `#A83E2B` | Yalnızca kritik kelime, çizgi, rota veya ana odak için (abartma) |
| İkincil mimari vurgu (çini / lapis) | `#244C66` | Yalnızca veri grafiği, harita, karşılaştırma veya teknik ayrım gerektiğinde |
| Yumuşak destek metin | `#5E584E` (açıkta) / `#A7A196` (koyuda) | Kaynak notu, tarih, ikincil açıklama |

- **Hazır CSS değişken dosyası:** `brands/unrealistone/tokens.css`
- **Başlık yazı tipi (Display):** `Playfair Display` (yedek: `Georgia`, serif) — keskin, editoryal karakter
- **Gövde / ekran yazısı (UI):** `Inter` (yedek: `Segoe UI`, sans-serif) — yüksek okunurluk, sıfır süs
- **Kod / tarih / teknik veri (Mono):** `JetBrains Mono` (yedek: `Consolas`, monospace)
- **Kompozisyon ve geometri mantığı:**
  - Çerçevenin en az %30–40'ı sakin nefes alanı olarak bırakılır.
  - Her sahnede tek ana odak; ince sınır çizgileri (`1–2px`), modüler bölünmeler ve asimetrik hiyerarşi.
  - İran/Türk mimari oranları yalnızca ızgara, çerçeve dengesi ve soyut geometrik vurgular olarak hissedilir.
- **Doku ve atmosfer:** Sabit tohumlu (`seed="17"`) hafif taş/kâğıt greni (`opacity: 0.04`), yumuşak vinyet; kareler arasında titreme yapmayan deterministik doku.

## 3. Referans Görsel Rehberi (Asset Bible)
- **Görsel stil vs. hareket/kurgu zanaatı ayrımı:** Görsel dil (renk, tema, malzeme) marka profilinden ve videonun konusundan gelir; animasyon, motion graphics, kamera geçişleri ve kurgu kalitesi ise tüm konularda stüdyo seviyesinde tutulur (referans videolardaki kalite beklentisi hareket/kurgu zanaatıdır, tek bir temayı kopyalamak değildir).
- **Görsel üretim dili:** Video türüne ve konusuna göre seçilir — tarihi/arşiv konularda 1920px+ açık arşiv + harita, modern konularda (şirket, finans, teknoloji vb.) resmi/doğrulanmış medya + veri grafikleri + bulut görsel üretimi (`tools/image_cloud.py`), hikâye anlatımında referans zincirli özgün 2D/sinematik görseller, eğitimde temiz ekran kaydı + şeffaf vurgular, geometrik anlatımda Manim / SVG.
- **Tutarlılık kuralı:** Aynı videoda üretilen her yeni özgün görsel, ilk onaylı stil görseli (Asset Bible) referans verilerek üretilir.

## 4. Anlatım ve Ses Tonu
- **Konuşma dili:** Doğal, zeki, meraklı, samimi gündelik Türkçe. "Bu videoda sizlerle...", "Hadi birlikte keşfedelim" gibi yapay zekâ/kurumsal kalıplar kullanılmaz.
- **Mizah / kültür dozu:** Yerinde, zeki ve doğal; zorlama şaka veya yapay heyecan yok.
- **Seslendirme ve müzik karakteri:** Öncelikle kullanıcının kendi sesi veya ücretsiz doğal Türkçe bulut TTS (`tools/tts_natural.py` — Google AI Studio Gemini TTS, anahtar Google Drive `GenStudio/.env` içinden otomatik okunur). Robotik TTS veya ek ücretli API kullanılmaz; üretilen Türkçe ses teslim öncesi mutlaka dinlenip telaffuz açısından doğrulanır. Gerçek enstrümanlı/sinematik/editoryal müzik (`sidechaincompress` ile konuşma altında yumuşakça kısılır), kesin `48kHz / -14 LUFS`.

## 5. Kesin Yasaklar ("Asla Yapma" Listesi)
- Oryantalist/Ramazan TV klişeleri (altın varak, parlak kandil, rastgele süsleme kubbe/arabesk kalabalığı)
- Boş yuvarlak HTML/Canva kartları, PowerPoint slayt düzenleri
- Konuyla ilgisiz neon parlamalar, mor-mavi yapay zekâ gradyanları, cam efekti (glassmorphism)
- Gerçek kullanım boyutunda pikselli/yetersiz görüntüleri büyütüp kaliteliymiş gibi sunmak
- Kodla sinüs dalgası/ıslık ses efekti üretmek veya robotik TTS kullanmak
- Her şeyi ortaya hizalayan hiyerarşisiz kompozisyonlar ve mekanik tekrar eden düz `opacity` geçişleri
