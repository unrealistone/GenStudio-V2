# GenStudio Renk Bilimi ve Video Renk Mühendisliği Referansı

Bu doküman `tools/color_palette.py` ve `tools/color_check.py` araçlarının dayandığı doğrulanmış birincil kaynak ilkelerini özetler.

## 1. Renk Psikolojisi (Pop-Psikoloji Yerine Deneysel Veri)
- **Elliot (2015, *Frontiers in Psychology*):** Tek başına renk tonuna (hue) sabit evrensel anlam ("mavi = güven, kırmızı = öfke") atamak bilimsel değildir; anlam **bağlam + açıklık + doygunluk** ile kurulur.
- **Valdez & Mehrabian (1994, PAD modeli):** Duygusal tepkiyi ton değil, öncelikle açıklık ($B$) ve doygunluk ($S$) belirler:
  - Haz (Pleasure): $+0.69B + 0.22S$
  - Uyarılma / Enerji (Arousal): $-0.31B + 0.60S$
  - Hakimiyet / Ağırlık (Dominance): $-0.76B + 0.32S$
  - Bu nedenle `tools/color_palette.py` içinde `--mood` parametresi tonu değil OKLCH doygunluk ve APCA kontrast hedefini ayarlar.

## 2. Algısal Renk Uzayı ve Palet Motoru İlkeleri
- **Björn Ottosson Oklab / OKLCH (2021-01-25 D65):** Algısal eşbiçimli uzay. sRGB gamut dışına çıkan renkler sabit ton ($h$) ve sabit açıklıkta ($L$) kroma ($C$) düşürülerek kırpılır; ton kayması olmaz.
- **Myndex APCA-W3 (0.0.98G-4g):** Polariteye duyarlı (koyu zeminde açık metin vs açık zeminde koyu metin) kontrast ölçümü. Büyük kalın başlıklarda `Lc 90` üst sınırı OLED halation (parlama/göz yorgunluğu) riskini önler; bu yüzden Sahi koyu zeminde saf `#FFFFFF` yerine Warm Stone `#E6E0D5` / `#F2EDE4` kullanılır.
- **Adobe Leonardo (Contrast-First):** Renk önce seçilip kontrast sonradan test edilmez; hedef APCA `Lc` değerine ulaşan OKLCH açıklığı doğrudan çözülür (`solve_for_apca`).
- **Google Material Color Utilities (`dislike`):** Koyu sarı-yeşil/zeytin çamur bölgesi (`h ≈ 85°–122°`, `L < 0.68`, `C >= 0.04`) otomatik tespit edilip yukarı taşınır.
- **Radix UI 12-Step Rol Ayrımı:** Zemin (`bg-canvas`), yüzey (`surface-1/2`), çizgi (`border`), vurgu (`accent-primary/secondary`) ve metin (`text-high/mid/low`) rolleri birbirine karıştırılmaz.

## 3. Video Fiziksel Sınırları ve Erişilebilirlik
- **H.264 `yuv420p` (4:2:0) Kroma Alt-Örnekleme:** Kroma kanalı yarım çözünürlükte saklanır; aşırı doygun kırmızı/mavi metin ve ince çizgiler videoda bulanıklaşır ve kanar. Bu yüzden `tools/color_palette.py` ve `tools/color_check.py` OKLCH kromasını `C <= 0.22` (kırmızı/mavi metinde `C <= 0.18`) ile sınırlar.
- **Okabe–Ito CVD (Renk Körlüğü):** Kırmızı-yeşil karışım bölgesindeki birincil ve ikincil vurgular arasında en az `|ΔL| >= 0.18` açıklık farkı zorunlu tutulur.
- **Goethe / 60-30-10 Alan Dengesi:** Çerçevenin ~%60-70'i Sahi nötr zemini, ~%20-30'u yüzey/ikincil katman, ~%5-15'i sahne vurgu rengidir.
