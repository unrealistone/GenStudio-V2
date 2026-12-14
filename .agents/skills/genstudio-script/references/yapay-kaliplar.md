# Yapay metin kalıpları (mekanik kontrol için)

Bu dosya `tools/script_check.py`'nin dayanağıdır; metin bu listeye bakılarak yazılmaz. Liste yalnız bariz izleri yakalar, metni iyi yapmaz. Yazarken asıl başvuru `kullanici-itirazlari.md` ve `turkce-cumle-kurulusu.md`. Konuşmada tek seferlik bir soru, kısa bir cümle veya "bak" gibi bir giriş insandır; sorun aynı numaranın kalıp hâlinde tekrar etmesidir.

Kaynaklar: [yucezerey/turkish-anti-ai-skill](https://github.com/yucezerey/turkish-anti-ai-skill) (MIT), [tahiryildiz/insanca](https://github.com/tahiryildiz/insanca) (MIT), [ThomasPraun/spoken-script](https://github.com/ThomasPraun/spoken-script) (MIT), [NousResearch autonovel ANTI-SLOP](https://github.com/NousResearch/autonovel/blob/master/ANTI-SLOP.md), Mervin Block. Liste bu kaynaklardan seçilip Türkçe seslendirme için yeniden yazılmıştır; birebir kopya değildir.

## Kesin (tek görülmede düzelt)

- **Olumsuz paralellik:** "Sadece X değil, aynı zamanda Y", "Bu bir X değil, Y", "X'le kalmayıp". Kimsenin söylemediği X'i çürütme. Y'yi söyle.
- **Şişirme:** dönüm noktası, çığır açan, devrim niteliğinde, oyunun kurallarını değiştiren, kritik rol oynuyor, yadsınamaz, âdeta, derinlemesine.
- **Yazı dolgusu:** söz konusu, bahsi geçen, bu bağlamda, bu doğrultuda, belirtmek gerekir ki, unutulmamalıdır ki, sonuç olarak, özetle.
- **Anons:** "Bu videoda", "hadi başlayalım", "mesele şu ki", "işin asıl ilginç tarafı şu", "bakın ne olmuş".
- **Sahte tepki ve gerilim:** "Düşünsenize", "Bana tuhaf gelen şu", "İnanılmaz ama gerçek", "Kemerlerinizi bağlayın", "Şok eden".
- **Kanal artığı:** "Yorumlara yazın", "abone olmayı unutmayın", "bir sonraki videoda görüşmek üzere".
- **Belirsiz otorite:** "Uzmanlar diyor ki", "araştırmalar gösteriyor ki". Kaynak adı söylenir ya da iddia çıkar.

## Kümelenince (iki ve üstü düzelt)

- **İki noktayla açılış:** "En iyi tarafı: bedava." Seste noktayla söyle.
- **Kendi sorup kendi cevaplama zinciri:** "Sonuç? Harika. Maliyet? Sıfır."
- **Üçlü sıralama:** İçerik gerçekten üç değilse iki ya da dört söyle.
- **Aynı uzunlukta cümleler (metronom).**
- **Art arda aynı kelimeyle başlayan cümleler.**
- **Her cümlede "-mış/-miş" ile anlatma.** Kullanıcı tamamı "-miş" ile anlatılan metni reddetti; düz şimdiki zaman ("oluyor, diyor") onaylanan örneklerde var.
- **Tire ve parantez.** Seste duyulmaz; nokta ya da virgül.

## Seste yazı kalıbı

- Öznesi ve fiili arasında uzun yan cümle. Önce kim, ne yaptı; ayrıntı sonra.
- Alıntıyla başlamak. Dinleyici tırnağı görmez; kim söylediyse önce o söylenir.
- Bir cümlede birden fazla sayı. Sayıyı yuvarla, tek sayı bırak.
- "Eski, ikincisi, sırasıyla" gibi geri gönderme. Adını tekrar söyle.
- Haberi ajans gibi sıkıştırmak: "Reuters'e göre Nasdaq yüzde 3 düştü. Finansman 2027'nin başında bekleniyor." (Kullanıcının reddettiği 12 Aralık metni.)

## Kalıp sayılmaz

- Tek bir soru. Kullanıcının kendi örneği soruyla açılıyor ve izleyiciye bir soruyla bitiyor. Soru gerçekten haberden doğuyorsa insandır; "siz ne düşünüyorsunuz" türü genel yorum çağrısı değilse.
- Gündelik söyleyiş: "bi", "gerekiyodu", "veriyosun". Kullanıcının kendi metninde var.
- Kısa, düz cümle. Sade olan yapay değildir.
