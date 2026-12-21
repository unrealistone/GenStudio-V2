# GenStudio: sorunlar ve çözüm planı (21 Aralık 2026)

## Kök neden
Sistem, işin **çıktısını** değil ajanın **davranışını** denetliyor: hangi dosyayı okudu, komut satırında hangi kelime geçti. Bunun iki sonucu var:
- Kötü video geçebiliyor.
- Doğru iş takılıyor.

## Ölçülen durum (bugünkü Sahi videosu)
- 42,8 dakika, 152 araç çağrısı, 8 hata, 5 kez sistem engeli.
- Ön koşullar tek tek, ancak engele çarpınca ortaya çıktı (Brain notu, tür rotası, ses stili, canvas kiti, görsel skill'i).

## Sorunlar

### A. Kurallar asıl yolda çalışmıyor (en ağır)
1. Sahne kontrolleri (renk, yazı tipi, Sahi, hareket) yalnız ajan dosyayı **Write aracıyla** yazarsa tetikleniyor (`checks.json` → `after.write`). Resmi yol `production_run.py part/execute` sahneyi kendisi yazıyor, yani **bu kontrollerin hiçbiri çalışmıyor**.
2. Sahi zorunluluğu `givemotion_render`, `assemble`, `finish` komutlarını yakalıyor, `production_run.py execute` komutunu yakalamıyor (`guard.cjs`, `visualProductionStep`).
3. Sahi sahne kontrolü metinde tek bir kelime arıyor: `clip-path` veya `<video` yazması yeterli. Tekrar kontrolü yalnız ayrı HTML dosyalarını sayıyor, tek dosyadaki 12 sahneyi görmüyor.
4. Teslim kapısı yeni işlerde yalnız teknik ölçüm yapıyor (ses, çözünürlük). Tasarıma bakan hiçbir şey yok (`production_gate.py:273-278`).
5. Kapanışta teslim denetlenmiyor: `finishIssues`, `stage-gate.cjs` ve `preTool` hook'tan hiç çağrılmıyor.

### B. Doğru iş engelleniyor
6. Komut metni regex ile taranıyor. Bugün `voice_pipeline.py` dosyasını `cat` ile okumak "araç çalıştırma" sayılıp engellendi. İçinde bir komut adı geçen zaman ölçüm betiği de "stilsiz seslendirme" sayıldı.

### C. Ses hattı
7. Doğrulama varsayılan olarak küçük `base` modeliyle yapılıyor. Yazım farkı doğru sesi reddettiriyor.
8. Ret mesajında **hangi sözcüğün tutmadığı yazmıyor** (`voice_integrity.py:187-188` hata listesini atıyor). Ajan kör deniyor. Bugünkü oyalanmanın ana nedeni bu.
9. Hat önce sessizlikleri kısaltıyor, sonra kalan sessizlikte dip gürültüsü arıyor. Ham kayıt yaklaşık -80 dB iken işlenmiş kayıt -60 dB ölçüldü ve -65 sınırında kaldı.
10. Gürültü kapısı kalınca master ve sözcük kaydı hiç üretilmiyor. Tek sorun teslimde iki hata olarak görünüyor.
11. Hat iç durakları kesiyor, `voice_integrity.py` ise "iç sessizlik kesilmez" diyor. Brain'deki onaylı yöntem de farklı ayarlar kullanıyor. Üç ayrı doğru var.

### D. Gürültü ve ölü parçalar
12. `lessons.jsonl`: 89 kaydın 67'sinde hata yalnız "İşlem başarısız", "düzelten" komut çoğu zaman alakasız. Bunlar her işin başına ekleniyor.
13. Aday araç önerisi kelime eşleştirmesi. Bu planlama işine yazı tipi, metin yazımı ve Sahi stili önerdi.
14. İki denetim katmanı üst üste duruyor (hook ile `stage-gate`, `phase-contract`, `managed/`). İkincisi normal sohbette büyük oranda çalışmıyor.
15. `RULES.md` madde 9 "atlanamaz yürütücü" diyor. Hook'lar bunu sağlayamaz.

### E. Repo durumu (ilk bu düzelmeli)
16. Bu klasör dalsız (detached HEAD). 23 değişmiş dosya ve yeni renk, yazı tipi, motion-reel, Sahi skill'leri **commit edilmemiş**. Başka sohbet veya bulut bunları görmüyor. `main` geride.
17. `projects/` yaklaşık 1,1 GB ve dışlanmamış (1063 izlenmeyen dosya).
18. 11 test takımından 3'ü kalıyor:
    - `control/test.cjs`: altyazı öz-kontrolü.
    - `native-evidence-test`: Windows yol biçimi.
    - `input_contract_test`: ana checkout'taki skill bu klasöre sızıyor.
19. `npm test` Sahi, renk, yazı tipi ve yürütücü testlerini çalıştırmıyor. `production_gate.py:196` başka klasöre sabit yol veriyor.

## Çözüm planı (sırayla)

### 0. Sağlamlaştır
- Mevcut işi bir dala commit et. `projects/` medya ve ara dosyalarını dışla.
- 3 testi düzelt, bütün testleri `npm test` altında topla, sabit yolu kaldır.
- **Bitti sayılır:** temiz checkout'ta tek komutla bütün testler geçiyor.

### 1. Kontrolleri yürütücünün içine al
- `execute`, `assemble`, `finish` ürettikleri veya aldıkları dosyayı kendileri denetlesin. Sahne nasıl yazılmış olursa olsun aynı kontrol çalışsın.
- Hook'ta yalnız yetki, korunan dosyalar ve geri alınamaz işlemler kalsın. Komut metninden tahmin yürüten ön koşullar silinsin.
- **Bitti sayılır:** aynı kötü sahne her yoldan reddediliyor. Dosya okumak hiç engellenmiyor.

### 2. Tek hazırlık adımı
- `-go` anında sistem tür rotasını, paleti, yazı sistemini ve gerekli not ile marka dosyalarının listesini kendisi hazırlasın.
- Ajanın yapması gereken her şey başta tek listede gelsin.
- **Bitti sayılır:** bir video işinde sonradan ön koşul engeli çıkmıyor.

### 3. Ses: tek kayıt, tek komut
- Bir metin için tek Gemini çağrısı. İkincisi yalnız kullanıcı isterse.
- Doğrulama daha büyük modelle yapılsın. Uyuşmazsa ses atılmasın, şüpheli sözcükler zaman damgasıyla raporlansın ve iş devam etsin. Yalnız eksik cümle gibi ağır hata durdursun.
- Gürültü, durak kısaltmadan önce ölçülsün. Kısaltma tek yerde ve tek ayarla yapılsın.
- Müzik aynı komutta karışsın. Master her durumda üretilsin, kayıt sonucu dürüstçe yazsın.
- Ses arka planda üretilsin, görsel iş beklemesin.
- **Bitti sayılır:** bugünkü ham kayıt yeni hattan yeniden TTS çağırmadan geçiyor.

### 4. Sahi kalitesini videodan ölç
- Bitmiş videoda ölçülecekler:
  - en uzun durağan süre,
  - kesimlerin vuruşa oturması,
  - yazının söze uyumu,
  - art arda aynı yerleşim,
  - boş alan ve güvenli bölge.
- `brands/sahi` içine hazır hareket parçaları konsun (vuruş saati, sözcük kilidi, taşıyıcı çizgi, geçişler). Bunlar şablon değil yapı taşı olsun, ajan sıfırdan yazmasın.
- Teslimde kare çizelgesi otomatik üretilip kullanıcıya gösterilsin.
- **Bitti sayılır:** ilk attığım slayt taslağı reddediliyor, ikinci reel geçiyor.

### 5. Temizlik
- `lessons.jsonl` boşaltılsın. Yalnız hata nedeni ve gerçek düzeltmesi belli kayıtlar tutulsun.
- Aday önerisi iş türünün sabit listesine insin.
- Kullanılmayan katman (`stage-gate`, `phase-contract`, `managed/`) kaldırılsın veya tek yola bağlansın.
- Teslim edilmeden kapanan üretim işi "teslim edilmedi" diye işaretlensin.
- `RULES.md` gerçekte zorlanabilenle eşitlensin.

## Başarı ölçüsü
Aynı türde bir Sahi videosu:
- 15 dakikanın altında,
- 40 çağrının altında,
- tek TTS çağrısıyla,
- ön koşul engeli olmadan,
- `finish` geçerek teslim edilmeli.

Bunlar hedef, henüz ölçülmedi.

## Sınırlar
- Zevk otomatik ölçülemez. Ölçümler en kötü hataları kapatır, son karar sende.
- Süre hedefinin ne kadarının tutacağı ancak 1-3. adımlardan sonra deneme işiyle anlaşılır.
- Ayrıntısı okunmayan yerler: `managed/` kodu, motorların içi, skill metinlerinin çoğu.
