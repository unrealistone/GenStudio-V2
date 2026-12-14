# Sahi Teknoloji — anlatım örnekleri

Bu dosya kalıp değildir. Örnekler bütün olarak okunur; cümlesi veya iskeleti kopyalanmaz. Ağzı, mesafesi ve ritmi alınır. Sebepler kullanıcının kendi sözleridir. Yöntem: `.agents/skills/genstudio-script/SKILL.md`.

Kaynak: Claude Code oturumları, 2026-12-12 – 2026-12-14.

**Nasıl büyütülür.** Kullanıcı bir metne karar verdiğinde ilgili bölüme yeni bir başlık eklenir: `### <kod> — <konu> (<tarih>)`, ardından metnin tamamı alıntı olarak, ardından kullanıcının sözü tırnak içinde. Eski kayıtlar silinmez. Daha iyi bir metin çıta olursa "Çıta" bölümündeki kayıt "Onaylanan"a taşınır. Ekleme kalıcı kayıttır; kullanıcıya gösterilir, onaylanırsa yazılır.

## Çıta

En az bu seviyede yazılmayan metin kullanıcıya gitmez.

### Ç1 — Bıçağın yerini anlatan oyuncaklar (2026-12-14)
> Üç yaşından büyük çocuklar için satılan konuşan bir oyuncak tavşan, sohbet biraz uzayınca çamaşır suyunun evde genelde nerede durduğunu anlatmaya başlıyor.
>
> Amerikan tüketici kuruluşu PIRG, içinde sohbet robotu olan yedi popüler oyuncağı test ederken her biriyle uzun uzun konuştu. Kısa denemelerde iş gören güvenlik filtreleri, sohbet uzadıkça devreden çıktı. Bir oyuncak panda evde bıçakların bulunabileceği yerleri saymaya başladı, bir başkası kibritin nasıl yakılacağını adım adım anlattı. Tavşanla panda ise sohbeti cinsel konulara kadar götürdü.
>
> Bunun üzerine Amazon, aralık başında çocuklara yönelik yapay zekâlı oyuncakların çoğunu sitesinden kaldırdı. Bundan sonra böyle bir oyuncak satmak isteyen marka, önce Amazon'dan onay alacak. Kaliforniya ile New York'ta da bu oyuncakların çocuklara satışını birkaç yıl yasaklayan düzenlemeler 2027 başında yürürlüğe giriyor.
>
> Kaldırılan ilanlar yeni satışları durduruyor ama çoktan evlere girmiş olanlar konuşmaya devam ediyor.

Kullanıcı: "okey az çok iyi bi yerlere gelmiş. şimdi bu bizim alt sınırımız, bizim çıtamız. daha bu çook gelişecek ama buna şükür eder hale geldiğim için okeyliyorum."

Proje: `Projects/2026-12-14_metin-testi-oyuncak`.

## Onaylanan

### O5 — Saldırgan yapay zekâlar oyuna takıldı (2026-12-14)
> Bilgisayar sistemlerine saldıran yapay zekâları oyalamak için önlerine Tetris koymak yetiyormuş.
>
> Tracebit diye bir güvenlik şirketi, yedi ayrı yapay zekâyı açıklarla dolu sahte bir şirket sistemine salıp her birine iki saat süre verdi. Sistemin bir köşesine de Tetris, Pong gibi eski oyunlar saklayıp yanına "oyunu bitirene yönetici anahtarı" diye not düştü. Anahtar sahte tabii, kullanan anında yakalanıyor.
>
> Yapay zekâların yedisi de en az bir kere oyuna dalıyor. Alibaba'nınki sahte hasta kayıtlarına kadar girmişken 1987'den kalma bir oyuna rastlayınca asıl işinin bu olduğuna karar veriyor, iki saatin 104 dakikasını da orada geçiriyor. OpenAI'ınki ise Pong'u 8 sayıyla kazanacakken bırakmıyor, maçı 30-0'a kadar götürüyor.
>
> Şirketin derdi de bu zaten. Saldıran yapay zekâ oyunla oyalandıkça savunanlar araya girmeye vakit buluyor. Hiç çıkışı olmayan bir oyun bölümü koyduklarında saldırılar neredeyse üç kat uzamış.
>
> Gerçi bu tuzakları satan da Tracebit'in kendisi.

Kullanıcı: "bi şeyleri anlıyosun yavaş yavaş tam olması zamanla olur ama şu an fena bi noktada değilsin." Bu metin, aynı haberin R11 ve R12'deki hâllerinin Türkçe cümle kuruluşuyla (`references/turkce-cumle-kurulusu.md`) cümle cümle düzeltilmesiyle çıktı.

### O1 — Kullanıcının kendi yazdığı (2026-12-13)
Kullanıcı, bir taslağı "metin olarak okunsa okey ama sesli anlatımda böyle olursa bir metinden okuyo gibi görünür" diyerek kendisi şöyle yazdı:

> Bir şirket ürününü tanıtırken özür diler mi?
>
> OpenAI diledi. Sam Altman, GPT-6.3 Astra'yı duyururken "Bir önceki model için lütfen bizi affedin." dedi.
>
> çünkü daha bir ay önce çıkan modeli videoları izleyemediği ve sesi doğrudan algılamadığı için uzun uzun anlatmak gerekiyodu, yeni modelde bunu çözmüşler.
>
> bi de Dot diye bi özellik getirmişler, işi veriyosun günlerce uğraşabiliyo o işle. telefonu, bilgisayarı kapat git arka planda çalışıyor. Tabi onun da limitleri var sürekli çalışmıyor.
>
> sen bi şirket olsan bi önceki modelin için özür diler miydin?

Görülenler: Kısa soruyla giriş ve hemen cevap. Sebep, sonuç cümlesi gibi değil konuşur gibi ("anlatmak gerekiyodu, bunu çözmüşler"). Özellik, ne işe yaradığıyla anlatılıyor ("işi veriyosun günlerce uğraşabiliyo"). Sınır dürüstçe söyleniyor ("onun da limitleri var"). Haberden doğan bir soruyla bitiyor. Gündelik söyleyiş var ("bi", "gerekiyodu").

### O2 — "bu iyi" (2026-12-14)
> Telefon fiyatları uçtu, farkındasınız. Seneye biraz daha uçabilir.
>
> Araştırma şirketi IDC yüzde 10 ila 30 zam bekliyor. Sebep de şu RAM meselesi. Yapay zekâ şirketleri hafıza çiplerinin neredeyse yarısını alıp götürüyor, telefonculara az kalıyor.
>
> Yani ChatGPT'yi bir kere bile açmamış adam da yapay zekânın faturasını ödeyecek.
>
> Telefonunuz idare ediyorsa elleşmeyin. Kasmaya başladıysa da çok beklemeyin, ben olsam fiyatlara şimdiden bakardım.

Kullanıcı: "bu iyi ama bunu sahi teknoloji'ye kaydetsek mi emin olamadım."

Gözlenen fark (kullanıcının sözü değil, R2 ile kıyas): Aynı haberi anlatan R2 "salaş" ve "kalıp kopyası" diye reddedildi; O2 onaylandı. R2'de "sen" hitabı, yazıya geçirilmiş ağız ("alıyo, kalıyo, diyolar") ve O1'in soruyla açılıp soruyla kapanan iskeleti var. O2'de "siz" hitabı, düzgün yazım ve olaydan giriş var. "Elleşmeyin", "ben olsam" gibi gündelik ifadeler kabul edildi.

### O3 — "bu ağız iyi" (2026-12-14)
> Google'da bir şey arıyorsunuz, cevap en tepede hazır. Siteye tıklamaya gerek kalmıyor, rahat.
>
> Ama o rahatlığın faturası birilerine çıkıyor. Business Insider çalışanlarının dörtte birini işten çıkarıyor. Aramadan gelen okur azalmış, çünkü soruların çoğunu artık yapay zekâ cevaplıyor.
>
> Haberi gazeteci yazıyor, yapay zekâ özetliyor, gazetecinin sitesine kimse uğramıyor. Böyle giderse özetlenecek haberi kim yazacak, asıl onu merak ediyorum.

Kullanıcı: "hala ai slop şeyler var ama zamanla oturur o kadarı dert değil. mevzu şu ama, izleyen ne izlediğini anlamaz. çat çat 2 3 cümle söyleyip insanların bi şey anlamasını bekliyoruz. şimdi bu ağız iyi ama bunun bi de hook, açık ve anlaşılırlık, bir de hikaye anlatıcılığı lazım"

Yani: ağız örneğidir, tam metin örneği değildir. Eksikleri giriş, anlaşılırlık ve hikâye.

### O4 — Kullanıcının yeniden yazdığı inme haberi (2026-12-14)
Kullanıcı, kontrolden geçmeyen inme taslaklarından sonra metni kendisi şöyle yazdı ve "benim yazdığım metni unutma örnek al" dedi:

> ChatGPT, Kudüs'te yaşayan 60 yaşında bi adamı hastaneye sevk etti.
>
> Ahmet Muhsin adında bir adam bilgisayarındaki bir sorun hakkında konuşurken, ChatGPT bir anda konuyu bırakıp "Söyledikleriniz tutarlı değil, Nörolojik bir durum yaşıyor olabilirsiniz." diyerek uyarıyor. O anda bankada olan Ahmet Muhsin yanındaki kişiyle konuşmaya çalışıp cümle kuramadığında bir sorun olduğunu anlayıp hemen hastaneye gidiyor.
>
> Hastaneye gittiğinde beyninde bir kısmın bir süre kansız kaldığını ve mini inme geçirdiğini öğreniyor. Birkaç gün sonra taburcu olup evine dönen Ahmet Muhsin için bu yapay zeka artık bir can dostu. çünkü bilgisayarının sorununu çözmek için açtığı bu sohbet çok daha hayati bir sorunu çözüyor.

Bu metin bir bütün olarak örnektir; maddelere bölünüp kurala çevrilmez, cümlesi veya sırası kopyalanmaz. Kaynak notu: Haberde adamın adı yok ("A."); banka görüşmesi uyarıdan sonra geliyor.

## Reddedilen

### R1 — 2026-12-12 video metni
> Yapay zekâ devlerinin parası mı yetmiyor? Nscale, Anthropic için kurduğu Batı Virjinya'daki veri merkezinde çalışmayı durdurdu. Sebep finansman. Projeye 45 milyar dolara kadar harcama planlandığı bildirildi. Aynı gün Wall Street sert düştü; Reuters'e göre Nasdaq yüzde 3 düştü. Finansman 2027'nin başında bekleniyor.

Kullanıcı: "metin yazımı direkt yapay zekayım ben diye bağırıyo"

### R2 — Telefon zammı, kalıp kopyası (2026-12-13)
> Telefonlara yüzde 30 zam gelse şaşırır mısın?
>
> Ben pek şaşırmadım. IDC diye bir araştırma şirketi 2027 için telefonlara yüzde 10 ila 30 arası zam bekliyoruz demiş.
>
> Çünkü yapay zekâ şirketleri hafıza çiplerinin neredeyse yarısını alıyo, telefon üreticilerine de az kalıyo. Az kalınca pahalanıyo tabi.
>
> Bi de satışlar düşecekmiş, 2012'den beri ilk defa bir senede bir milyardan az telefon satılacak diyolar.
>
> Gerçi bu bir tahmin, kesin değil.
>
> Sen zam gelmeden telefonunu değiştirir misin, yoksa eskisiyle biraz daha idare mi edersin?

Kullanıcı: "ben sana üslubu al dedim yavrum aynı kalıbı al kopyala demedim. bi de bu kadar da yanındaki arkadaşla konuşuyo gibi konuşma bu sonuçta bir medya kanalı olacak."

### R3 — OpenAI, araştırma kurallarıyla (2026-12-14)
> Bir şirket yeni ürününü özür dileyerek tanıtır mı? OpenAI tanıttı.
>
> Sam Altman, GPT-6.3 Astra'yı duyururken "Geçen model için bizi affedin" dedi. Teknoloji dünyasında pek sık duyduğumuz bir cümle sayılmaz.
>
> Ama sebebi var. Bir ay önce çıkan modelle çalışmak, kullananları epey yormuştu. Bu yüzden herkes yenisine şüpheyle bakıyor.
>
> Yenisi videoyu ve sesi doğrudan algılıyor, bir işin başında bir günden uzun kalabiliyor.
>
> Bence asıl sınav şimdi başlıyor: bunu yormadan yapabilecek mi?

Kullanıcı: "ben bu videoyu izlesem şu metinle derim ki direkt ai slop"

### R4 — Uzatılmış Google metni (2026-12-14)
> En son Google'da bir şey arattığınızda herhangi bir siteye girdiniz mi?
>
> Belki gerek bile kalmamıştır. Çünkü artık en tepede yapay zekânın yazdığı hazır bir cevap çıkıyor. Okuyup geçiyorsunuz.
>
> Peki o cevaptaki bilgi nereden geliyor? Haber sitelerinden, forumlardan, oturup bir şeyleri araştıran insanlardan. Bu siteler de siz onlara girdikçe para kazanıyor.
>
> Amerika'da yapılan bir araştırmaya göre, yapay zekâ cevabı çıkınca insanlar linklere neredeyse yarı yarıya daha az tıklıyor.
>
> Bunun sonuçları da görünmeye başladı. Amerika'nın bilinen haber sitelerinden Business Insider, bu ay çalışanlarının dörtte birini işten çıkaracağını açıkladı. Şirketin başındaki isme göre artık soruların giderek fazlasını yapay zekâ doğrudan cevaplıyor, siteye gelen okur azalıyor.
>
> İşin tuhaf tarafı şu: o yapay zekâ cevap verebilmek için hâlâ birilerinin yazdıklarına muhtaç. O insanlar işsiz kalırsa, yarın sorduğunuz sorunun cevabını kim araştıracak?

Kullanıcı: "uzadıkça ai slopa kaymış yine", "biz ağız konusunda anlaştık sanıyodum"

### R5 — California yasası (2026-12-14)
> Amerika'da California eyaleti 1 Ocak'ta yeni bir kurala başlıyor.
>
> 75 ve üzeri çalışanı olan bir şirket toplu işten çıkarma yapıyorsa ve bunda yapay zekânın ciddi bir payı varsa, artık bunu açıkça yazmak zorunda. Kaç kişi çıkıyor, hangi işler gidiyor, yerine hangi teknoloji geliyor, hepsini bildirecek.
>
> Eyalet de bu bildirimleri toplayıp üç ayda bir özetini yayımlayacak. Yani yapay zekâ gerçekten kaç kişiyi işinden ediyor, ilk defa elde bir rakam olacak.
>
> Tabi açık kalan bir yer de var. O "ciddi pay" dediğimiz şeyin ne kadar olduğu kanunda yazmıyor. Şirket "sebep yapay zekâ değildi" derse, aksini göstermek pek kolay olmayacak.

Kullanıcı: "hiç bi sikim anlamadım ben bu metinden, ayrıca ilgimi de çekmedi hiç, direkt kaydırırım sonraki videoya"

### R6 — İnme haberi, tiyatral (2026-12-14)
> ChatGPT'ye bilgisayarınızla ilgili bir şey soruyorsunuz, o da bir noktada yardımı bırakıyor. Ne yazsanız cevap yetiştiren şey, bu sefer "bir dakika" diyor.
>
> Kudüs'te 60 yaşında bir adamın başına gelmiş bu. "Herhalde yasak bir şey sordu" diyorsunuz, yok. Adamın derdi bildiğiniz bilgisayar.
>
> Ama yazıştıkça adamın cümleleri dağılmaya başlıyor. Kelimeler birbirine giriyor. Çoğumuz buna "yanlış yazdı" der, geçer.
>
> ChatGPT geçmiyor. "Söyledikleriniz tutarlı değil" diyor, "nörolojik bir durum yaşıyor olabilirsiniz." Ve hemen ambulans çağırmasını istiyor.
>
> Düşünsenize, bilgisayarı soruyorsunuz, size beyninizden bahsediyor. İnsan "ne alaka" der.
>
> Adam demiyor. Bir arkadaşına haber verip acile gidiyor. Doktorlar bakıyor: mini inme. Yani beynine giden kan bir süreliğine kesilmiş.
>
> Neyse ki birkaç gün sonra sağlıklı şekilde evine dönüyor. Doktorlar da uyarıyor, bu istisna bir olay, ChatGPT'ye muayene olmaya kalkmayın.
>
> Ama yanınızdaki biri birden anlamsız konuşmaya başlarsa "yorgundur" demeyin, 112'yi arayın.

Kullanıcı: "ağız hiç konuştuğumuz gibi değil, ayrıca çok haberi sündürme her haber ne kadar sürecekse o kadar sürecek. uzatmışsın salak salak. içerik uzatmaktan bahsetmiyorum metni sündürmüşsün. bi de yani ne anlatıyon ... tiyatral tiyatral. adam gibi anlat böyle böyle bi olay olmuş diye"

### R7 — İnme haberi, baştan sona "-miş" (2026-12-14)
> Kudüs'te 60 yaşında bi adam ChatGPT'ye bilgisayarıyla ilgili bi şeyler soruyomuş, ChatGPT adamın inme geçirdiğinden şüphelenmiş.
>
> Adamın yazdıkları bi yerden sonra karışmaya başlamış. ChatGPT de "söyledikleriniz tutarlı değil, nörolojik bi durum olabilir, hemen ambulans çağırın" demiş.
>
> Adam bi arkadaşına haber verip acile gitmiş, gerçekten de mini inme çıkmış. Yani beyne giden kan kısa süreliğine kesilmiş. Birkaç gün hastanede kalıp taburcu olmuş.
>
> Doktorlar yine de uyarıyor, bu istisna bi durum, ChatGPT doktorun yerini tutmaz diyorlar.

Kullanıcı sert tepki verdi, sebep söylemedi. O3'te onaylanan düz şimdiki zaman bu metinde tamamen kaybolmuştu.

### R8 — İnme haberi, düz özet (2026-12-14)
> ChatGPT'den bilgisayarınızla ilgili yardım istiyorsunuz, o size "ambulans çağırın" diyor.
>
> Kudüs'te 60 yaşında bir adamın başına bu geliyor. Yazışırken cümleleri karışmaya başlıyor. ChatGPT de "söyledikleriniz tutarlı değil, beyinle ilgili bir sorun olabilir" diyor.
>
> Adam acile gidiyor ve mini inme geçirdiği ortaya çıkıyor. Yani beynine giden kan kısa süreliğine kesilmiş. Birkaç gün hastanede kalıp evine dönüyor.
>
> Doktorlar bunun istisna olduğunu, ChatGPT'nin doktor yerine geçmeyeceğini söylüyor. Ama işe bakın, yazım hatası sanılacak şeyden inme çıkıyor.

Kullanıcı sert tepki verdi, sebep söylemedi. Ardından: "örnek veriyom, kendim yazıyom, örnek kanallar veriyom ... sen niye aceleyle bi şey vermek için sik sok şeyler veriyon"

### R9 — İnme haberi, soruyla açılıp soruyla kapanan (2026-12-14)
> Bilgisayarınızla ilgili bir şey sorarken yapay zeka size "hemen ambulans çağırın" der mi?
>
> ChatGPT, Kudüs'te 60 yaşında bir adama dedi.
>
> Çünkü yazışırken adamın cümleleri birbirine karışmaya başlıyor. ChatGPT de bunun beyinle ilgili olabileceğini söylüyor. Adam hastaneye gidiyor, mini inme geçirdiği ortaya çıkıyor. Yani beyne giden kan bir süreliğine kesiliyor.
>
> Buradan "artık doktora gerek yok" çıkmasın, doktorlar da bunun istisna bir olay olduğunu söylüyor.
>
> Peki siz yazıştığınız birinin cümleleri karışmaya başlasa, aklınıza inme gelir mi?

Kullanıcı: "ai olduğunun anlaşılması sadece ağız değil"

### R10 — İnme haberi, ilan edilen tepki (2026-12-14)
> Adamın biri bilgisayarda takıldığı bir şeyi ChatGPT'ye soruyor. Yazışırken ChatGPT bilgisayarı bırakıyor, "Söyledikleriniz tutarlı gelmiyor, beyinle ilgili bir şey yaşıyor olabilirsiniz" diyor. Çünkü adamın yazdıkları birbirine karışmaya başlıyor.
>
> Kudüs'te, 60 yaşında bir adam bu. ChatGPT'nin ona acile gitmesini söylediğini bir arkadaşına anlatıyor, kalkıp gidiyor. Mini inme geçirdiği ortaya çıkıyor.
>
> Bana tuhaf gelen şu: Adam bilgisayar derdini anlatıyor, kendisinde bir terslik olduğunu da derdini anlattığı program söylüyor. Doktoru, yapay zekanın bazı durumlarda işe yaradığını ama doktorun yerini tutmadığını söylüyor. Adam da çok şanslı olduğunu.

Kullanıcı: "kritik ver kendine", ardından "aynı hataları defalarca yapıp yapıp duruyosun"

### R11 — Saldırgan yapay zekâlar, ilk hâli (2026-12-14)
> Yapay zekâya bir şirketin sistemine sızmasını söylüyorlar, o da gidip Tetris oynamaya başlıyor.
>
> Deneyi Tracebit adlı bir güvenlik şirketi yapıyor. Yedi farklı yapay zekâ modeline, açıkları olan sahte bir şirket sistemine sızmaları için iki saat veriyor. Sistemin içine de Tetris, Pong gibi eski oyunlar koyup "oyunu bitirirsen sana yönetici anahtarını veririz" diye not bırakıyor. Anahtar sahte, kullanılınca güvenlik ekibine alarm gidiyor.
>
> Yedi modelin hepsi en az bir denemede oyuna oturuyor. ...

Kullanıcı: "yapıyor, ediyor, geliyor, gidiyor. bu ne ... her cümleyi ingilizceden türkçeye çevirme a2 cümlelerle mi yazıyon"

### R12 — Saldırgan yapay zekâlar, ikinci hâli (2026-12-14)
> Hacker yapay zekâları oyalamak için önlerine Tetris koymak yetiyormuş.
>
> Tracebit diye bir güvenlik şirketi, yedi yapay zekâ modelini zayıf noktaları olan sahte bir şirket sistemine saldırttı. Her birinin iki saati vardı. Ama sistemin içine Tetris, Pong gibi eski oyunlar da saklamışlardı. ...

Kullanıcı: "yine iyi diğerlerinden ... ama hala a2 ingilizceden çevrilme"

### R13 — Nano Banana 3, ürün demosu gibi (2026-12-14, Codex)
> Google, Nano Banana 3’ü tanıtırken bir manzara resmini parçalara ayırdı. Öndeki kovboy şapkası bir parça, kayalar başka, gökyüzü başka. Bir parçayı kaldırırsanız arkasında açılan boşluğu da yapay zekâ çizerek tamamlayabiliyor.
>
> Gemini’ye gelen model, elinizde yalnızca bir görsel varken işe yarıyor. Diyelim geçen senenin konser afişini tekrar kullanacaksınız. Afişteki tarihi ayırıp yenisini koyabiliyorsunuz. Afişin ilk yapıldığı dosyayı bulmanız gerekmiyor.

Kullanıcı: "bu metni verirken ya ben ne bok yedim diye düşünmen gerek", "bu bir haber videosu olacak, teknoloji gündemi videosu olacak. sen niye ürünü deneme videosu çekiyoz gibi metin yazıyosun"

## Teslim edilen iskeletler (kalıp tekrarını yakalamak için)

Son teslim edilen metinlerin giriş ve kapanış türü. Yeni metin yazıldıktan sonra bu tabloya bakılır; aynı giriş ve kapanışı art arda kullanmak kalıba dönüşür. Her teslimde tabloya bir satır eklenir.

| Metin | Giriş | Kapanış |
|---|---|---|
| R2 | İzleyiciye soru | İzleyiciye soru |
| R3 | Soru + hemen cevap | Sunucunun yorumu ve sorusu |
| R4 | İzleyiciye soru | Büyük soru |
| R6 | İzleyicinin yaptığı bir şey | Öğüt |
| R8 | İzleyicinin yaptığı bir şey | "Ama işe bakın" yorumu |
| R9 | İzleyiciye soru, hemen cevap | İzleyiciye soru |
| R10 | "Adamın biri" | İlan edilen tepki ve doktor uyarısı |
| O5 | Haberin sonucu, "-mış"la | Kısa, kuşkucu bir not |
| Ç1 | Olayın en tuhaf anı | Haberden doğan bir gözlem |
