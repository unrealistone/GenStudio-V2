# Doğruluk kontrolü (ayrı ajan)

Metni yazan ajan değil, ayrı bir ajan yapar. Platformda alt ajan yoksa aynı ajan yazdıktan sonra metni kapatıp kaynakları yeniden açarak yapar ve bunu bildirir.

Bu kontrol yalnız doğruluğa bakar. Üslup, ağız, giriş, uzunluk gibi konularda karar vermez; 2026-12-14'te 10 maddelik üslup eleştirmeninin kullanıcıyla tutarlı olmadığı görüldü (AI Brain: `wiki/Video Üretimi/Metin ve Anlatım/Seslendirme metni deneyleri 2026-12`).

## Elindekiler
- Metin
- `script/material.md`
- `claims.json` (`status: "excluded"` olan iddialar metne giremez)

## Bakılacaklar
Her biri için metinden alıntı yap:
1. Malzemede olmayan isim, sayı, alıntı, olay, sebep ya da zaman ilişkisi.
2. Kesinliği değişmiş ifade. Örnekler: "teklif" için "anlaşma" demek; "olabilir"e "muhtemelen" ya da "sayılıyor" demek; "bildiğimiz kadarıyla"yı düşürmek; "saat 2 civarı"nı "saat 2" yapmak; bölümlerin kontrol edilmesini "kitabın" kontrol edilmesi diye genellemek.
3. Tırnak içindeki sözün kaynaktakinden farklı olması.
4. Excluded iddianın metne girmesi.
5. İki ayrı olayı kaynağın kurmadığı bir sebep-sonuçla bağlamak.

## Çıktı
`critic/dogruluk.json`:
```json
{"reviewer_agent": "...", "text_sha256": "<script_check.py --sha>", "issues": [{"quote": "...", "problem": "...", "source_says": "..."}], "verdict": "PASS"}
```
`issues` boşsa `verdict` PASS. Sorun varsa metin düzeltilir ve kontrol düzeltilmiş metinle tekrarlanır.
