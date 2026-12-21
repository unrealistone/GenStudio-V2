---
name: genstudio-color
description: Sahi ana markası ve GenStudio video projeleri için içeriğe, kanala, sahne rolüne (hook/context/tension/data/quote/resolution/outro) göre algısal olarak doğru, APCA ve H.264 4:2:0 güvenli renk sistemi üretir ve sahneleri otomatik denetler.
---

# GenStudio Color — İçeriğe ve Sahneye Göre Renk Mühendisliği

Ajan kafasından hex renk uydurmaz. Renk kararını **anlam** olarak ajan verir (`domain`, `mood`, `theme`, varsa konu görseli/rengi ve her sahnenin `data-beat` rolü); tüm renk matematiğini, kontrastı, video güvenliğini ve sahne denetimini `tools/color_palette.py` ile `tools/color_check.py` yürütür.

## 1. Üretim Akışı (Zorunlu Sıra)

1. **Sahne yazmadan ÖNCE paleti üret:**
   ```bash
   python tools/color_palette.py --domain <alan> --mood <duygu> --out-dir <proje_klasörü>
   ```
   - Videonun merkezinde belirgin bir renk taşıyan gerçek konu varsa (kulüp forması, şirket logosu, bayrak, ana fotoğraf):
     `--extract-from <görsel_yolu>` veya `--subject-hex "#RRGGBB"` ekle.
   - Gündüz/belgesel/kağıt hissi gereken videolarda `--theme light` kullan (varsayılan `dark`).
   - Çıktı: `<proje_klasörü>/color_script.json` ve `<proje_klasörü>/palette.css`.

2. **Sahne HTML'lerini `palette.css` + `data-beat` ile yaz:**
   - Her sahne HTML'inde `<link rel="stylesheet" href="../palette.css">` bağla ve `<html>` veya ana kapsayıcıya o sahnenin anlatım rolünü yaz:
     - `data-beat="hook"` — Açılış / dikkat toplama (ana vurgu aktif, yüksek kontrast)
     - `data-beat="context"` — Arka plan / bağlam (sakin nötr yüzey, yumuşatılmış vurgu)
     - `data-beat="tension"` — Kırılma / çatışma / kritik dönüm (gerilim vurgusu)
     - `data-beat="data"` — Veri / karşılaştırma (CVD güvenli ikincil seri devrede)
     - `data-beat="quote"` — Alıntı / tanıklık (editoryal kart yüzeyi)
     - `data-beat="resolution"` — Sonuç / toparlama (dengeli ana vurgu)
     - `data-beat="outro"` — Sahi kapanış / `sahi-logo-v2.svg` (saf Sahi DNA'sına dönüş)
   - CSS'te kafadan hex yazma; `--beat-bg`, `--beat-surface`, `--beat-headline`, `--beat-accent`, `--beat-accent-alt`, `--text-high`, `--text-mid`, `--border` değişkenlerini kullan.

3. **Altyazı ve gerçek görüntüyü aynı `color_script.json`'a bağla:**
   - **Altyazı (`make_ass.py` (genstudio-subtitles)):** `color_script.json` içindeki `subtitle_colors.primary_hex`, `highlight_hex`, `outline_hex` değerlerini `--primary-hex`, `--highlight-hex`, `--outline-hex` olarak ver.
   - **Gerçek görüntü (`footage_fetch.py` (genstudio-footage)):** `color_script.json` içindeki `footage_grade.preset` (`editorial` / `mystic`) ayarını kullan; motion + B-roll + altyazı tek renk dünyasında birleşsin.

## 2. Alan (`--domain`) ve Duygu (`--mood`) Seçim Tablosu

| `--domain` | Kullanım | Varsayılan Atmosfer |
|---|---|---|
| `tech` | Sahi Teknoloji (YZ, donanım, tüketici elektroniği) | Çelik kobalt + sıcak kehribar veri |
| `news` | Sahi Gündem (güncel haber, kriz, politika) | Editoryal kiremit + doğrulama laciverti |
| `doc` | Sahi Belgesel (uzun anlatım, arşiv, portre) | Sıcak aşıboyası/okre + derin petrol |
| `finance` | Sahi Ekonomi (piyasa, şirket, para) | Mat zümrüt + dingin altın |
| `sports` | Sahi Futbol / Spor (kulüp yoksa saha yeşili; varsa `--extract-from`) | Saha zümrütü + stadyum kehribarı |
| `science` | Sahi Bilim | Derin camgöbeği + güneş okresi |
| `culture` | Sahi Kültür & Tarih | Anadolu kiremidi + lapis arduvaz |
| `general` | Sahi Ana Marka / karma konular | Sıcak kehribar + serin arduvaz |

- `--mood`: `analytical` | `urgent` | `cinematic` | `energetic` | `investigative` | `calm`
- `--harmony` (isteğe bağlı): `monochromatic` | `analogous` | `split-complementary` | `complementary` | `triadic`

## 3. Bilimsel Dayanak ve Otomatik Kapılar

`checks.json` her sahne HTML yazımından önce `color_palette.py` çalıştırılmasını, her sahne yazımından sonra da `tools/color_check.py` kontrolünü otomatik zorlar. Detaylı renk bilimi referansı: `references/color-science.md`.

## Uygulama kontrolü
- Sahne yazmadan önce `tools/color_palette.py` çalıştırılıp `color_script.json` ve `palette.css` üretildi mi?
- Her sahne HTML'inde anlatımdaki yerine uygun `data-beat` rolü tanımlı mı ve videonun tamamı tek bir sabit beat'e kilitlenmekten kaçındı mı?
- CSS'te palet dışı kafadan hex veya saf `#FFFFFF` / `#000000` çifti kullanılmadı mı?
- Altyazı (`make_ass.py`) ve gerçek görüntü (`footage_fetch.py`) `color_script.json` değerlerine bağlandı mı?
