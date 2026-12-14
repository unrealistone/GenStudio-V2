# Kullanıcının itirazları ne anlama geliyor

Bu dosya kural listesi değildir. Kullanıcının (Sahi'nin sahibi) metinlere yaptığı itirazların ne demek olduğunu, gerçek örnekleriyle anlatır. Amaç bir ajanın yeni bir sohbette aynı tartışmayı baştan yaşamaması. Maddeleri tek tek uygulayarak metin yazılmaz; metni yazdıktan sonra "bu itirazlardan biri bu metne de söylenir mi?" diye bütüne bakılır.

Kaynak: Claude Code oturumları, 2026-11-22 – 2026-12-14. Tırnak içindekiler kullanıcının kendi sözleri. Örnek metinlerin tamamı: `brands/sahi/anlatim-ornekleri.md`.

## "Bu bir metinden okuyo gibi görünür"
Yazıda iyi duran cümle seste yazı gibi duruyor. Kullanıcı bunu düzeltirken cümleleri kısaltmadı; tersine, olayları fiilimsilerle tek akışta bağladı ("konuşurken ... bırakıp ... diyerek uyarıyor"). Sorun cümle uzunluğu değil, konuşan birinin kurmayacağı cümle düzeni.

## "İngilizceden çevrilme", "A2 cümleler"
En inatçı sorun. Kelimeler Türkçe, cümlenin iskeleti İngilizce. Kaynak İngilizce olunca model önce İngilizce cümleyi kurup kelimeleri değiştiriyor. Görülen izler:
- "Hacker yapay zekâlar", "zayıf noktaları olan sahte bir sistem" (İngilizce isim tamlaması kalıbı)
- "Her birinin iki saati vardı." (Each had two hours.) Türkçesi: "her birine iki saat süre verdi"
- "Bir noktada oyuna dalmış" (at some point), "kendini inandırmış" (convinced itself)
- Her cümlenin tek bilgi taşıyıp bir sonrakine bağlanmaması; bu da metni A2 seviyesinde gösteriyor.

Çözüm kaynağın dilini değiştirmek değildir; kullanıcı "İngilizce kaynaklara bakma" önerisini saçma buldu, haklı olarak. Çözüm, metni Türkçenin kendi cümle kuruluşuyla yazmaktır: `turkce-cumle-kurulusu.md` (sağa dallanma yerine sola dallanma, "ve" yerine fiilimsi, odak, "-mış", parçacıklar). Bu yolla yazılan metin kullanıcının onayını aldı.

## "yapıyor, ediyor, geliyor, gidiyor"
Her fiilin "-iyor" olması. Onaylanan bir örnekte düz şimdiki zaman vardı; ajan bunu her cümleye kalıp gibi uyguladı ve metin tekerlemeye döndü. Kullanıcının kendi metninde zaman doğal olarak değişiyor: "sevk etti" ile başlıyor, "uyarıyor, gidiyor" ile ilerliyor, "artık bir can dostu" ile bitiyor. Kurulum geçmiş zamanla, olayın anı şimdiki zamanla, duyulan sonuç "-mış"la anlatılabilir; hangisi gerekiyorsa o.

## Tamamı "-mış" (sert tepki, sebep söylenmedi)
Ters uç: Her cümlenin "soruyomuş, demiş, gitmiş" diye bitmesi dedikodu anlatır gibi duruyor. "-mış" yalnız gerçekten duyulmuş, sonradan öğrenilmiş bilgide yerinde.

## "Tiyatral tiyatral", "yüzük kardeşliğinin yolculuğu"
Sahte gerilim ve ilan edilen tepki: "Düşünsenize", "Adam demiyor", "Bana tuhaf gelen şu", "Herhalde yasak bir şey sordu diyorsunuz, yok". Kullanıcının istediği: "adam gibi anlat, böyle böyle bi olay olmuş diye." Merak, olayın kendisinden gelmeli.

## "Haberi sündürme", "uzadıkça ai slopa kaymış"
Metni uzatmak için köprü cümleler ("Peki o bilgi nereden geliyor?", "Bunun sonuçları da görünmeye başladı", "İşin tuhaf tarafı şu"). Kullanıcı içeriğin uzamasına değil metnin şişirilmesine itiraz ediyor: "her haber ne kadar sürecekse o kadar sürecek."

## "Hiç bi sikim anlamadım", "direkt kaydırırım"
İki ayrı sorun: konuyu bilmeyen anlamıyor (California yasası metni) ve ilk cümle tutmuyor. Haberin kendisi ilgi çekici değilse metin kurtarmaz: "haber içeriği ilgi çekici yoksa hiç izlenecek bi video olmamış."

## "Üslubu al dedim, kalıbı kopyala demedim"
Onaylanan bir metnin iskeletini (soruyla açılış, soruyla kapanış) başka habere giydirmek. Örnek bir bütün olarak ağzı, mesafeyi ve ritmi gösterir; cümlesi ya da sırası taşınmaz. Kullanıcı aynı uyarıyı yöntem için de yaptı: "belli kalıplara sokarsan o kalıpta şablon şablon gidersin", "bırak şu kalıpçılık kafasını."

## "Yanındaki arkadaşla konuşuyo gibi konuşma, bu bir medya kanalı"
"Sen" diye seslenip "alıyo, kalıyo, diyolar" diye yazmak salaş kaçıyor. Öte yandan "elleşmeyin", "ben olsam" gibi gündelik ifadeler onaylanan metinde var. Sorun gündelik kelime değil, arkadaş sohbeti hitabı.

## "Ai olduğunun anlaşılması sadece ağız değil"
Soruyla açılıp, "çünkü, yani" ile ilerleyip doktor uyarısıyla ve izleyiciye soruyla kapanan metin: her cümle sırasını bekleyip görevini yapıyor. Doğal ağızla yazılmış olsa da iskelet yapay. Malzemeyi madde sırasıyla metne dökmek de aynı izi bırakır.

## "Niye ürünü deneme videosu çekiyoz gibi metin yazıyosun"
Codex, 2026-12-14'te Nano Banana 3 haberini Google'ın tanıtım demosu üzerinden yazdı: "Öndeki kovboy şapkası bir parça, kayalar başka..." ve uydurma bir konser afişi örneği. Kullanıcı: "bu bir haber videosu olacak, teknoloji gündemi videosu olacak." Haberi seçerken "ekranda ne kadar kolay gösteririm" diye düşünmek metni ürün kılavuzuna çeviriyor. Gündem metni bir özelliğin nasıl kullanıldığını değil, ne olduğunu ve neyi değiştirdiğini anlatır.

## Kopuk bilgi sıralaması
Aynı haberin ikinci hâli üç ayrı bilgiyi art arda dizdi: bir Reddit şikâyeti, yeni özellik, bir inceleme sitesinin karşılaştırması. Girişteki kişi bir daha geçmedi, metin bir yerde bitmeden kesildi. Kalp olmayınca metin haber değil, kaynak özeti oluyor. Çıta metninde (`anlatim-ornekleri.md` Ç1) her cümle bir öncekinden doğuyor.

## Doğruluk
Kullanıcı kendi yeniden yazımında adama isim verdi ("Ahmet Muhsin"); haberde isim yok. Yayın metninde uydurma isim, kaynağın söylemediği zaman ilişkisi ("o anda bankada") ya da düşürülmüş bir çekince ("bildiğimiz kadarıyla") olmaz. Bu kontrol kullanıcının değil ajanın işidir.
