---
name: genstudio-typography
description: Sahi ana markası ve GenStudio video projeleri için yerel foundry font kütüphanesini (`brands/sahi/fonts/`) binary Türkçe glif taramasıyla (`ÇçĞğİıÖöŞşÜü`) yükler, 3 çekirdek + konuya göre 1 konuk display fontunu seçer ve Türkçe aksan/okunabilirlik kapılarını otomatik denetler.
---

# GenStudio Typography — Yerel Foundry Tipografi Motoru

Sahi videolarında Google Fonts varsayılanına kaçılmaz ve Türkçe glifi eksik Trial fontlar kullanılmaz. Tipografi seçimi ve yerel `@font-face` üretimi `tools/type_system.py`, sahne denetimi `tools/type_check.py` ile yürütülür.

## 1. Üretim Akışı (Zorunlu Sıra)

1. **Sahne yazmadan ÖNCE tipografi sistemini üret:**
   ```bash
   python tools/type_system.py --domain <alan> --mood <duygu> --aspect <9:16|16:9> --out-dir <proje_klasörü>
   ```
   - `tools/type_system.py`, `brands/sahi/fonts/` klasörünü otomatik tarar; 12/12 Türkçe OpenType `cmap` doğrulamasından geçen yerel `.otf`/`.ttf` dosyalarını seçer, Trial/eksik fontları otomatik eler.
   - Çıktı: `<proje_klasörü>/type_script.json` ve `<proje_klasörü>/typography.css`.
   - Özel bir konuk font seçmek için `--guest "Trajan Pro 3"` (veya `Optima Nova LT Pro`, `Futura PT`, `PP Formula Condensed`, `FF DIN`, vb.) verilebilir.
   - **Konunun estetiğine göre `--aesthetic` seç (bilimkurgu/sinema üzerine rastgele serif basma!):**
     - `--domain scifi --aesthetic geometric` → `Futura PT` + `Aeonik` (minimalist bilimkurgu, modern sinema, tasarım)
     - `--domain cinema --aesthetic geometric` → `Futura PT` + `Optima Nova LT Pro` / `Aeonik`
     - `--domain news --aesthetic brutalist` → `PP Formula Condensed`
     - `--domain doc --aesthetic editorial` → `GT Sectra`
     - `--aesthetic monumental` → yalnızca epik tarih/mitoloji gibi anıtsal konular (`Trajan Pro 3`)

2. **Sahne HTML'lerini `typography.css` + `lang="tr"` ile yaz:**
   - `<html lang="tr" ...>` zorunludur (OpenType `locl TRK`: `fi` ligatürünün `i` noktasını yutmasını önler ve `i → İ` dönüşümünü korur).
   - `<link rel="stylesheet" href="../typography.css">` bağla ve CSS'te `--font-display`, `--font-serif`, `--font-sans`, `--font-mono`, `--font-data` ile `--type-meta/body/subhead/display/hero` token'larını kullan.
   - Maskeli satır açılımlarında Türkçe `İ, Ğ, Ö, Ü, Ş, Ç` harflerinin kesilmemesi için `.sahi-mask-line` (`padding-block: 0.14em`) ve display başlıklarda minimum `line-height: 1.08` kullan.
   - Tüm sayaç, tarih, skor ve istatistiklerde `.sahi-tabular` (`font-variant-numeric: tabular-nums`) uygula.

3. **Kinetik okuma kuralı (Hold Time):**
   - Giriş animasyonu bittikten sonra metin en az **1.0–1.5 sn** (veya `karakter / 17` sn) tamamen sabit kalır; sürekli hareket eden yazı okunmaz.

## 2. Sahi Yerel Foundry Çekirdeği ve Konuk Havuzu (`brands/sahi/fonts/`)

- **3 Sabit Çekirdek:** `GT Sectra` (Display Serif — `sahi-logo-v2.svg` anatomik kardeşi) + `Aeonik` *(tam Türkçe sürüm eklendiğinde otomatik `Söhne`)* (Editorial Sans) + `GT Pressura Mono` (Veri / Belge / Tarih).
- **Konuya Göre 1 Konuk Font (12/12 Türkçe Doğrulanmış):**
  - Haber / Spor: `PP Formula Condensed` *(tam sürüm eklendiğinde `Druk Condensed`)* + veri için `FF DIN`
  - Epik Tarih / Sinema: `Trajan Pro 3` + `Optima Nova LT Pro`
  - Geometrik Sinema / Bilim: `Futura PT`
  - Teknoloji / Mühendislik: `Aeonik` + `FF DIN`

## Uygulama kontrolü
- Sahne yazmadan önce `tools/type_system.py` çalıştırılıp `type_script.json` ve `typography.css` üretildi mi?
- `<html lang="tr">` tanımlı mı ve `type_check.py` 0 hatayla geçti mi?
- Maskeli açılımlarda Türkçe üst/alt aksanlar (`İ, Ğ, Ş, Ç, Ö, Ü`) için `line-height >= 1.08` ve `.sahi-mask-line` kullanıldı mı?
- Hareketli sayı/metrik alanlarında `tabular-nums` aktif mi?
