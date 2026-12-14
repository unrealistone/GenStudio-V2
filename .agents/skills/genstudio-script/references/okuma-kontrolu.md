# Okuma kontrolü (ayrı ajan)

Metni yazan ajan değil, ayrı bir ajan yapar. Platformda alt ajan yoksa bu bildirilir; yazan ajanın kendi okuması bu kontrolün yerine geçmez.

Amaç tek: izleyici bu metni bir kere duyunca haberi anlıyor mu? Üslup, ağız ve kelime seçimi puanlanmaz. 2026-12-14'te 10 maddelik üslup eleştirmeni kullanıcıyla tutarsız çıktı; bu kontrol onun yerine değil, ondan dar bir soruya bakar.

## Sıra (sıra önemli)

1. **Yalnız metni oku.** `01_story_radio.json` içindeki `radio_cut_text`. `material.md`'yi ve kaynakları henüz açma. Konuyu hiç bilmeyen, telefonda kaydırırken bu videoya denk gelmiş biri gibi oku.
2. **Yaz:**
   - `anlasilan`: Metinden ne olduğunu anladın? Tek cümle: kim, kime ya da neye ne yaptı, sonunda ne değişti.
   - `ilk_iki_cumle`: İlk iki cümleden sonra ne olduğunu biliyor musun, izlemeye devam eder miydin? Neden?
   - `anlasilmayan`: Bilmeyen birinin takılacağı yerler: tanıtılmamış isim, açıklanmamış terim, kimin yaptığı belli olmayan fiil, ne anlama geldiği söylenmeyen sayı.
3. **Şimdi `script/material.md`'deki `## Haber` bölümünü aç.** Senin `anlasilan` cümlen haber cümlesiyle aynı olayı mı söylüyor: aynı fail, aynı iş, aynı sonuç?
4. **Karar:** Haber cümlesi metinden anlaşılmıyorsa, ilk iki cümle olayı söylemiyorsa ya da `anlasilmayan` boş değilse `FAIL`. Hepsi tamamsa `PASS`.

## Çıktı

`critic/okuma.json`:
```json
{"reviewer_agent": "...", "text_sha256": "<script_check.py --sha>", "anlasilan": "...", "haber_cumlesi": "...", "ayni_haber": true, "ilk_iki_cumle": "...", "anlasilmayan": [], "verdict": "PASS"}
```
`FAIL` ise metin yeniden yazılır, kontrol yeni metinle ve yeni bir ajanla tekrarlanır. Aynı ajan metni ikinci kez okursa haberi artık bildiği için ölçüm bozulur.
