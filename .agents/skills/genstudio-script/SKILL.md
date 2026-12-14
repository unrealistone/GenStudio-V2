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

1. `brands/<marka>/BRAND.md` anlatım bölümü ve `brands/<marka>/anlatim-ornekleri.md`. Önce "Çıta" bölümü. Örnekler bütün olarak okunur; cümlesi veya sırası kopyalanmaz. Kopyalamak kullanıcının en çok itiraz ettiği şeylerden biri.
2. [references/kullanici-itirazlari.md](references/kullanici-itirazlari.md): Kullanıcının itirazları ne demek. Aynı tartışmayı yeniden yaşamamak için.
3. [references/turkce-cumle-kurulusu.md](references/turkce-cumle-kurulusu.md): Türkçe kelimelerle İngilizce cümle kurmayı kıran bölüm. Çeviri kokusunun asıl çaresi bu.

## Yol

**0. Proje.** Metin sohbette istense bile Drive'daki proje klasöründen geçer (`projects/README.md`): `plan.json`, `claims.json`, `script/material.md`. Platformun kendi onay sistemi Drive'a yazmayı engelliyorsa, bu izin işin en başında kullanıcıdan istenir (RULES.md madde 1). Geçici bir klasörde, kısaltılmış ya da uydurma malzemeyle `script_check.py` çalıştırmak kontrolü atlatmaktır; yapılmaz. Proje klasörü açılamıyorsa metin "yöntemden geçmedi" diye bildirilir.

**1. Haber.** Kullanıcı haber vermediyse adaylar çıkarılır. Her biri için sorulur: Teknolojiyle ilgisi olmayan biri bunu arkadaşına "bak ne olmuş" diye anlatır mı? Haber ilgi çekici değilse metin videoyu kurtarmaz. Seçim ölçütü, haberin ekranda ne kadar kolay gösterileceği değil, anlatmaya değer bir şey olmasıdır. Gündem videosu bir ürünün nasıl kullanıldığını tarif etmez; ne olduğunu, neyin değiştiğini, kimi etkilediğini anlatır. Güncellik kontrol edilir; iki hafta önceki haber gündem kanalı için eskidir.

**2. Malzeme.** Birincil kaynak ve en az iki bağımsız kaynak sonuna kadar okunur; arama özeti yetmez. `script/material.md` içine yazılır:
- Olay: hiç bilmeyen birine tek cümlede ne oldu
- Sıra
- Somut ayrıntılar: kişinin kendi sözü, isimler, sayılar, tuhaf küçük ayrıntılar
- Kalp: haberi anlatmaya değer kılan şey
- Bilmeyene açıklanacaklar
- Çıkarılanlar

İki kaynakla doğrulanamayan iddia `claims.json` içinde `excluded` olur ve metne girmez.

**3. Yazım.** Önce `material.md`'deki kalbe tekrar bakılır. Metin o kalbin etrafında tek bir ip olarak kurulur; birbirine bağlanmayan bilgiler art arda sıralanırsa haber değil özet olur. Malzemeyi okuduktan sonra kapatıp haberi anlamış biri olarak Türkçe anlat. Malzemeyi madde sırasıyla cümleye dökmek, metni hem çeviri gibi hem kalıp gibi yapar; ikisi de reddedildi. Uzunluğu haber belirler, köprü ve dolgu cümle girmez. Gerekirse birkaç farklı girişle denenip en iyisi seçilir.

**4. Türkçe cümle geçişi.** Yazılan metin cümle cümle `turkce-cumle-kurulusu.md` gözüyle okunur:
- İsim tamlamasında İngilizce dizilişi var mı?
- "Ve" zinciri ya da tek bilgilik kopuk cümleler var mı? Türkçesi çoğu zaman "-ıp, -ınca, -dıkça" ile bağlanır.
- Çeviri deyimi var mı? ("bir noktada", "kendini inandırdı", "her birinin X'i vardı")
- Bütün fiiller aynı zamanda mı?
- Duyulan olay "-mış"la mı anlatılıyor?

Bölümün son kısmındaki uyarı geçerli: bu araçlar kota doldurur gibi serpiştirilmez.

**5. Bütüne bakış.** Metin baştan sesli okunur gibi okunur, `kullanici-itirazlari.md`'deki itirazlardan biri bu metne de söylenir mi diye bakılır. Madde madde puanlanmaz.

**6. Doğruluk.** Ayrı bir ajan metni yalnız doğruluk için kaynaklarla karşılaştırır: [references/dogruluk-kontrolu.md](references/dogruluk-kontrolu.md). Kesinliği değişmiş ifadeler ("teklif"in "anlaşma" olması, düşürülmüş "bildiğimiz kadarıyla") burada yakalanır.

**7. Mekanik kontrol ve kapı.** Metin `01_story_radio.json` içindeki `radio_cut_text` alanına yazılır, sonra:
```bash
python tools/script_check.py <proje> --final
```
Araç şunları denetler:
- Kaynakta olmayan sayı
- [references/yapay-kaliplar.md](references/yapay-kaliplar.md)'deki kesin kalıplar
- Nefesi aşan cümle ve tamamı "-mış" anlatım
- `material.md` ile `claims.json`'ın varlığı
- Doğruluk kaydı varsa aynı metne ait olması

Sonra `critic/script_pass.json` yazılır. Bu kayıt olmadan seslendirme çağrısı ve teslim kapısı geçmez. Aracın geçmesi metnin iyi olduğunu göstermez; yalnız bariz hataları ve uydurma sayıyı yakalar.

**8. Teslim.** Kullanıcıya tek, bitmiş metin gider; yanında kısa kaynak notu ve metne alınmayan tek kaynaklı bilgiler. Taslak listesi, puan tablosu, rapor gitmez.

**9. Kullanıcı kararı.** "Olmuş / olmamış, şu yüzden" dediğinde karar kendi sözleriyle `anlatim-ornekleri.md` dosyasına eklenir. Ekleme kalıcı kayıttır; eklenecek satır gösterilir, onaylanırsa yazılır.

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
| Türkçe cümle bilgisi | `references/turkce-cumle-kurulusu.md`, kaynak repodan güncellenir; başlıktaki commit değiştirilir |
| Kodla yakalanan kalıp | `references/yapay-kaliplar.md` + `tools/script_check.py` (`FAIL` / `FLAG` listeleri). Değişiklikten sonra onaylı örneklerin hâlâ geçtiği denenir |
| Doğruluk kontrolünün kapsamı | `references/dogruluk-kontrolu.md` |
| Seslendirme / teslim kapısı | `tools/script_check.py --final`, `control/stage-gate.cjs` (`scriptProblems`), `tools/production_gate.py` (`check_script`); testler `control/test.cjs` |
| Yeni araştırma veya deney bulgusu | AI Brain notu, ardından `references/kanitlar.md` özeti |

Kalıcı her değişiklik kullanıcı onayı ve `-go` ister (RULES.md madde 8). Değişiklik geçmişi git'tedir.

## Denenip bırakılanlar

- **10 maddelik üslup eleştirmeni:** Hiçbir metni geçirmedi, aynı metne farklı turlarda farklı karar verdi, kullanıcının onayladığı metni düşürdü.
- **Kalıp listeleri ve madde madde kurallar:** Metni yeni bir şablona soktu.
- **"İngilizce kaynağa bakma":** Kaynağın dili sorun değil.
- **Türkçe "humanizer" skill'lerini olduğu gibi kurmak:** Yazı metni için yapılmışlar.

Ayrıntı AI Brain deney notunda.
