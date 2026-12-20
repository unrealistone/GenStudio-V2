---
name: genstudio-script
description: >-
  GenStudio seslendirme metni yazımı (haber Shorts'u, kısa ve uzun anlatım, her kanal).
  Bir konu araştırılıp metin, senaryo, seslendirme metni, hook ya da haber anlatımı
  yazılacağı her işte, seslendirme ve görselden ÖNCE kullan. Birincil kaynaktan malzeme,
  kanalın onaylı örnekleri, Türkçe cümle kuruluşu, doğruluk kontrolü ve teslim kapısı.
---

# Claude Code bağlantısı

Bu dosya yalnız Claude Code'un skill'i bulması içindir. Ortak ve tek kaynak:
`.agents/skills/genstudio-script/SKILL.md` — onu ve `references/` klasörünü oku, oradaki yolu izle.

## Uygulama kontrolü
Bu skill'i uygularken, her adımdan önce ve adımı yaptıktan hemen sonra kendine sor. Bir maddeye "hayır" diyorsan devam etmeden o anda düzelt.
- Marka anlatım bölümünü, `anlatim-ornekleri.md`'yi ve `references/` dosyalarını yazmadan önce okudun mu?
- Birincil kaynak ve en az iki bağımsız kaynak sonuna kadar okundu, `script/material.md` ve `claims.json` dolu mu?
- `material.md` içinde haber cümlesi, "neden umursasın" ve 3 farklı giriş açısı var mı; ilk güvenli girişe çökmedin mi?
- Tek kalp, "Ama / Bu yüzden" akışı, bülten dili yok, açık özne-fiil, dolgu/öğüt/sahte gerilim yok mu; uzunluk konuya göre (Shorts'ta çoğunlukla 120–165 kelime)?
- Türkçe cümle kuruluşu (`turkce-cumle-kurulusu.md`) ve `yapay-kaliplar.md` gözüyle tarandı mı; kaynakta olmayan sayı yok mu; `script_check.py --final` geçiyor mu?
