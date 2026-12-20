---
name: genstudio-script
description: >-
  GenStudio seslendirme metni yazımı (haber Shorts'u, kısa ve uzun anlatım, her kanal).
  Bir konu araştırılıp metin, senaryo, seslendirme metni, hook ya da haber anlatımı
  yazılacağı her işte, seslendirme ve görselden ÖNCE kullan. Birincil kaynaktan malzeme,
  doğrulanmış iddialar, Türkçenin kendi cümle kuruluşu, kanalın onaylı örnekleri,
  doğruluk kontrolü ve tools/script_check.py teslim kapısı.
---

# Seslendirme metni

Bu skill bir şablon değildir. Her haber kendi akışıyla anlatılır. Skill, metnin hangi yoldan geçtiğini ve neyin nerede durduğunu tarif eder. Yol, kullanıcının 2026-12-14'te "bu bizim alt sınırımız, çıtamız" dediği metni çıkaran yoldur.

## Okunacaklar (yazmadan önce, bu sırayla)

1. `brands/<marka>/BRAND.md` anlatım bölümü ve `brands/<marka>/anlatim-ornekleri.md`. Önce "Çıta" bölümü. Örnekler yalnız ses, mesafe ve ritim duygusu için bütün olarak okunur; hiçbir örneğin cümlesi, girişi, sırası veya kapanış kalıbı yeni metne taşınmaz. Örneği şablona çevirmek kullanıcının en çok itiraz ettiği hatadır.
2. [references/anlatim-ve-izleyici-tutma.md](references/anlatim-ve-izleyici-tutma.md): İzleyici psikolojisi, kulak için yazım, *Ama / Bu yüzden* akışı, ilk 3 saniye, konuşma Türkçesi ve bağlaç ekonomisi, gerçek samimiyet, jargon, tek kalp / ürün videosu zanaatı ve ödül kapanışı. Sonradan düzeltmek için değil, **en baştan bunları bilerek yazmak için** okunur.
3. [references/turkce-cumle-kurulusu.md](references/turkce-cumle-kurulusu.md): Türkçe kelimelerle İngilizce cümle kurmayı kıran bölüm. Yalnız düzeltmede değil, ilk taslağı kurarken de buna göre yazılır.
4. [references/kullanici-itirazlari.md](references/kullanici-itirazlari.md): Kullanıcının itirazları ne demek. Aynı tartışmayı yeniden yaşamamak için.

## Yol

**0. Proje.** Metin sohbette istense bile Drive'daki proje klasöründen geçer (`projects/README.md`): `plan.json`, `claims.json`, `script/material.md`. Platformun kendi onay sistemi Drive'a yazmayı engelliyorsa, bu izin işin en başında kullanıcıdan istenir (RULES.md madde 1). Controller tarafından bu iş için açılmış gerçek `job.json` kayıtlı aktarım alanı, tam kaynak ve kanıtları koruyarak kullanılabilir. Kısaltılmış ya da uydurma malzemeyle `script_check.py` çalıştırmak kontrolü atlatmaktır; yapılmaz. Proje klasörü açılamıyorsa metin "yöntemden geçmedi" diye bildirilir.

**1. Haber.** Kullanıcı haber vermediyse adaylar çıkarılır. Her biri için sorulur: Teknolojiyle ilgisi olmayan biri bunu arkadaşına "bak ne olmuş" diye anlatır mı? Haber ilgi çekici değilse metin videoyu kurtarmaz. Seçim ölçütü, haberin ekranda ne kadar kolay gösterileceği değil, anlatmaya değer bir şey olmasıdır. Gündem videosu bir ürünün nasıl kullanıldığını tarif etmez; ne olduğunu, neyin değiştiğini, kimi etkilediğini anlatır. Güncellik kontrol edilir; iki hafta önceki haber gündem kanalı için eskidir.

**2. Malzeme.** Birincil kaynak ve en az iki bağımsız kaynak sonuna kadar okunur; arama özeti yetmez. `script/material.md` içine yazılır:
- Olay: hiç bilmeyen birine tek cümlede ne oldu
- Sıra
- Somut ayrıntılar: kişinin kendi sözü, isimler, sayılar, tuhaf küçük ayrıntılar
- Kalp: haberi anlatmaya değer kılan şey
- Bilmeyene açıklanacaklar
- Çıkarılanlar

İki kaynakla doğrulanamayan iddia `claims.json` içinde `excluded` olur ve metne girmez.

**3. Haberi kurmak (yazmadan önce).** `material.md`'nin sonuna `## Haber` bölümü yazılır:
- **Haber cümlesi:** Kim, kime ya da neye ne yaptı, sonunda ne değişti. Teknolojiden anlamayan birine söylenir gibi tek cümle. Bir ürünün ne işe yaradığı ya da teknik özellik listesi haber cümlesi değildir.
- **Neden umursasın:** İzleyiciye "bak ne olmuş" dedirten şey, gerçek insani dert ya da Türkiye'deki izleyiciyi doğrudan ilgilendiren yanı.
- **Giriş anı ve 3 açı:** Malzemedeki en çarpıcı, somut anı bul. Tek seferde akla gelen ilk güvenli girişe çökmemek için zihninde ya da `material.md`'de **3 farklı giriş açısı** kur (ör. somut çelişki, beklenmedik sonuç, tuhaf tasarım/olay detayı) ve en diri, en sahici olanı seç. İzleyiciye boş soru, izleyicinin yaptığı bir şey ("WhatsApp'tan mesaj atıyorsunuz...") ya da basın bülteni anonsu giriş anı değildir.
- **Kırılma ve kapanış:** Olayın "Ama / Bu yüzden" döndüğü yer neresi ve izleyici videonun sonunda hangi net tatminle çıkacak?

Bu satırlar net yazılamıyorsa konu henüz anlaşılmamıştır: kaynaklara dönülür ya da konu değiştirilir. 2026-12-14'te Codex'in WhatsApp metni yöntemin bütün kontrollerini geçti ama "Meta rakip yapay zekâları WhatsApp'tan atıyor, Türkiye'de Rekabet Kurumu buna izin vermedi" cümlesi metinde hiç kurulmadı; metin ürün tanıtımıyla açıldı, faili gizleyen "kaldırılacak" ile ilerledi, "tedbir yürürlükte" diye resmî bir cümleyle bitti.

**4. Yazım (en baştan kulak için, doğal Türkçeyle).** Yönetilen yaratıcı protokolde 3. adımın gerçek giriş seçeneklerini ve konuya özel anlatım akışını, `control/CREATIVE-WORK.md` içindeki `part` çağrısında üretim girdisi yap. Seçilen ilk cümle ve sıralı anlatım parçaları `execute` ile gerçek `01_story_radio.json` metnini oluşturur; ayrı üslup puanı, örnek kopyalama veya ikinci tam taslak döngüsü yoktur. Doğrudan başka bir metin yazıp seçimi yalnız rapor olarak bırakma.  Malzeme kapatılır; konuyu gerçekten anlamış biri olarak, seçilen giriş açısından başlayıp tek nefeste anlatılır. `anlatim-ve-izleyici-tutma.md` ve `turkce-cumle-kurulusu.md` ilk taslak bittikten sonra değil, **ilk cümleyi kurarken** uygulanır. Hiçbir eski örneğin iskeleti kopyalanmaz; her konu kendi doğal sırasıyla akar. Her metne uyan temel ilkeler:
- **Tek kalp seç, geri kalanını at:** Kısa metinde bir ürünün ya da olayın bütün özelliklerini sığdırmaya çalışma; en güçlü tek insani gerilimi seç, yan özellikleri ve broşür sayılarını dışarıda bırak.
- **"Ve sonra..." değil, "Ama / Bu yüzden":** Her cümle ve paragraf bir öncekinin çelişkisi ya da zorunlu sonucu olarak doğar. Birbirine bağlanmayan bilgiler art arda sıralanırsa hikâye değil özet olur.
- **Bülten/rapor dilini kır, açık fail kullan:** *"hedefliyor, sunuyor, imkân tanıyor"* gibi bülten fiillerini ve kaynaktaki teknik tamlamaları kopyalama; günlük konuşma karşılığıyla anlat. Kimin kime ne yaptığı açıkça söylenir; öznesiz edilgen ("kaldırılacak", "kısıtlandı") faili saklar. Sebep sonuçtan önce gelir.
- **Gerçek samimiyet, sıfır kılavuz:** Konu ürün olsa bile teknik broşür/özellik listesi okunmaz; ürünün çözdüğü insani dert, tasarım ödünü ve sınırı dürüstçe anlatılır. Gerekli teknik terim önce günlük karşılığıyla hissettirilir.
- **Sıfır şişirme ve güçlü kapanış:** Uzunluğu konu belirler (Shorts'ta genellikle 120–165 kelime). Boğaz temizleme, köprü/dolgu cümle, sahte gerilim ("düşünsenize", "bana tuhaf gelen şu"), öğüt, resmî özet, orta yol komite kapanışı ve cilalı simetrik slogan girmez; metin ya baştaki çelişkiye doğal biçimde bağlanır ya da malzemeden çıkan sade bir gözlemle durur.

**5. Türkçe cümle ve sesli okuma geçişi.** İlk taslak yüksek sesle okunur gibi `turkce-cumle-kurulusu.md` gözüyle son kez taranır:
- İsim tamlamasında İngilizce dizilişi var mı?
- "Ve" zinciri ya da tek bilgilik kopuk cümleler var mı? Türkçesi çoğu zaman "-ıp, -ınca, -dıkça" ile bağlanır.
- Çeviri deyimi var mı? ("bir noktada", "kendini inandırdı", "her birinin X'i vardı")
- Bütün fiiller aynı zamanda mı?
- Duyulan olay "-mış"la mı anlatılıyor?

Bölümün son kısmındaki uyarı geçerli: bu araçlar kota doldurur gibi serpiştirilmez.

**6. Çıtayla yan yana.** Taslak, `anlatim-ornekleri.md`'deki Ç1 ve O5'in yanına konup sesli okunur gibi okunur. Üç şey sorulur: Giriş Ç1'inki kadar olayın içinden mi? Konuyu hiç bilmeyen biri her cümlede neyin olduğunu anlıyor mu? Her cümle bir öncekinden doğuyor mu? Sonra `kullanici-itirazlari.md`'deki itirazlardan biri bu metne de söylenir mi diye bakılır. Madde madde puanlanmaz; zayıf olan yer düzeltilir.

**7. Okuma kontrolü.** Metni yazmayan ayrı bir ajan önce yalnız metni okur ve ondan ne anladığını yazar. Sonra malzemedeki haber cümlesiyle karşılaştırır: [references/okuma-kontrolu.md](references/okuma-kontrolu.md). Okuyucunun anladığı haber, haber cümlesi değilse metin yeniden yazılır. Bu kontrol üslubu puanlamaz; yalnız haberin metinden anlaşılıp anlaşılmadığına bakar.

**8. Doğruluk.** Metni yazmayan adım 7’deki aynı bağımsız okuyucu, ilk anlama kaydını değiştirmeden ikinci geçişte metni yalnız doğruluk için kaynaklarla karşılaştırır: [references/dogruluk-kontrolu.md](references/dogruluk-kontrolu.md). Kesinliği değişmiş ifadeler ("teklif"in "anlaşma" olması, düşürülmüş "bildiğimiz kadarıyla") burada yakalanır.

**9. Mekanik kontrol ve kapı.** Metin `01_story_radio.json` içindeki `radio_cut_text` alanına yazılır, sonra:
```bash
python tools/script_check.py <proje> --final
```
Araç şunları denetler:
- Kaynakta olmayan sayı
- [references/yapay-kaliplar.md](references/yapay-kaliplar.md)'deki kesin kalıplar
- Nefesi aşan cümle ve tamamı "-mış" anlatım
- `material.md`'nin (Haber bölümü dahil) ve `claims.json`'ın dolu olması
- Okuma ve doğruluk kayıtlarının bu metne ait ve PASS olması

Sonra `critic/script_pass.json` yazılır. Tam video istenmişse bu son teslim değil, ses ve görsel üretime geçiştir; metin için ayrıca kullanıcı onayı beklenmez. Bu kayıt olmadan seslendirme çağrısı ve teslim kapısı geçmez. Aracın geçmesi metnin iyi olduğunu göstermez; yalnız atlanan adımı, bariz hataları ve uydurma sayıyı yakalar.

**10. Teslim.** Kullanıcıya tek, bitmiş metin gider; yanında haber cümlesi, kısa kaynak notu ve metne alınmayan tek kaynaklı bilgiler. Taslak listesi, puan tablosu, rapor gitmez. Sohbette verilen metin de bu yoldan geçmiş olmalıdır; `script_pass.json` yoksa metin "yöntemden geçmedi" notuyla verilir.

**11. Kullanıcı kararı.** "Olmuş / olmamış, şu yüzden" dediğinde karar kendi sözleriyle `anlatim-ornekleri.md` dosyasına eklenir. Ekleme kalıcı kayıttır; eklenecek satır gösterilir, onaylanırsa yazılır.

## Neden bu yol

Ayrıntılı araştırma ve deneyler AI Brain'de: `wiki/Video Üretimi/Metin ve Anlatım/`. Kısa özeti ve kaynakları: [references/kanitlar.md](references/kanitlar.md).

## Bu skill nasıl geliştirilir

Her bilgi tek bir yerde durur; değişiklik o dosyada yapılır, başka yere yama yapılmaz.

| Değişen şey | Dosya |
|---|---|
| Kullanıcının yeni itirazı ya da bir itirazın anlamı | `references/kullanici-itirazlari.md` |
| Onaylanan / reddedilen metin, yeni çıta | `brands/<marka>/anlatim-ornekleri.md` |
| Yeni kanal | `brands/<kanal>/anlatim-ornekleri.md` (Sahi dosyasının biçimiyle) |
| Yolun kendisi (adım ekleme, çıkarma) | Bu dosya |
| Video anlatım, izleyici tutma, konuşma Türkçesi, samimiyet ve jargon | `references/anlatim-ve-izleyici-tutma.md` |
| Türkçe cümle bilgisi | `references/turkce-cumle-kurulusu.md`, kaynak repodan güncellenir; başlıktaki commit değiştirilir |
| Kodla yakalanan kalıp | `references/yapay-kaliplar.md` + `tools/script_check.py` (`FAIL` / `FLAG` listeleri). Değişiklikten sonra onaylı örneklerin hâlâ geçtiği denenir |
| Doğruluk kontrolünün kapsamı | `references/dogruluk-kontrolu.md` |
| Haberin metinden anlaşılıp anlaşılmadığı kontrolü | `references/okuma-kontrolu.md` |
| Seslendirme / teslim kapısı | `tools/script_check.py --final`, `control/stage-gate.cjs` (`scriptProblems`), `tools/production_gate.py` (`check_script`); testler `control/test.cjs` |
| Yeni araştırma veya deney bulgusu | AI Brain notu, ardından `references/kanitlar.md` özeti |

Kalıcı her değişiklik kullanıcı onayı ve `-go` ister (RULES.md madde 8). Değişiklik geçmişi git'tedir.

## Denenip bırakılanlar

- **10 maddelik üslup eleştirmeni:** Hiçbir metni geçirmedi, aynı metne farklı turlarda farklı karar verdi, kullanıcının onayladığı metni düşürdü.
- **Kalıp listeleri ve madde madde kurallar:** Metni yeni bir şablona soktu.
- **"İngilizce kaynağa bakma":** Kaynağın dili sorun değil.
- **Türkçe "humanizer" skill'lerini olduğu gibi kurmak:** Yazı metni için yapılmışlar.

Ayrıntı AI Brain deney notunda.

## Uygulama kontrolü
Bu skill'i uygularken, her adımdan önce ve adımı yaptıktan hemen sonra kendine sor. Bir maddeye "hayır" diyorsan devam etmeden o anda düzelt.
- Marka anlatım bölümünü, `anlatim-ornekleri.md`'yi ve `references/` dosyalarını yazmadan önce okudun mu?
- Birincil kaynak ve en az iki bağımsız kaynak sonuna kadar okundu, `script/material.md` ve `claims.json` dolu mu?
- `material.md` içinde haber cümlesi, "neden umursasın" ve 3 farklı giriş açısı var mı; ilk güvenli girişe çökmedin mi?
- Tek kalp, "Ama / Bu yüzden" akışı, bülten dili yok, açık özne-fiil, dolgu/öğüt/sahte gerilim yok mu; uzunluk konuya göre (Shorts'ta çoğunlukla 120–165 kelime)?
- Türkçe cümle kuruluşu (`turkce-cumle-kurulusu.md`) ve `yapay-kaliplar.md` gözüyle tarandı mı; kaynakta olmayan sayı yok mu; `script_check.py --final` geçiyor mu?
