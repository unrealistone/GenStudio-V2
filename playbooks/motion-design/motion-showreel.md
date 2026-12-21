# Motion Design Showreel

Bu rota ürün, marka ve tasarım portfolyosu showreel’leri içindir. Konu ve kategori brief için yeterlidir. Mevcut profil ve proje kararlarına bak. Belirtilmeyen rutin kararları konuya göre al. Varsayılan format 9:16, 1080 × 1920, 30 fps. İlk kurgu için 15–25 saniye uygun bir başlangıç aralığıdır. İçerik, yayın mecrası veya marka profili gerektirirse bu değerleri ayarla.

GenStudio’nun yetki kapsamı ve proje klasörü kuralları yürürlükte. Bir referans verilmediyse kullanıcıdan referans, teknik tarif, araç listesi veya örnek kompozisyon isteme. Dokümanlardaki örnek sahneleri değil, bu rotadaki yöntemi kullan.

## Önce filmi tarif et

1. Konuyu taşıyan gerçek malzemeyi bul. Ürün varsa resmi görsel ve doğrulanmış özellikleri, portfolyo varsa gerçek işleri kullan. Üçüncü taraf görsellerin kime ait olduğu anlaşılır olmalı. Kaynak URL’si, lisans ve işleme bilgisini proje klasöründe kaydet.
2. Üç kısa hareket fikrini kendi içinde karşılaştır. Hangisi konuya özgü bir eylemi ilk saniyede gösteriyor, ikinci sahneye görsel bağ kuruyor ve finalde okunabilir bir sonuca varıyor? Seçtiğin fikri proje brief’ine tek cümleyle yaz. Açılış, gelişme ve kapanışın görsel işini belirle.
3. Varlıkları ve tipografiyi sabit ana karelerde denetle. En yakın kadrajda detay kaybı, kesim izi ve uyumsuz ışık görünüyorsa kaynağa dön. Marka profiline veya bu iş için lisanslı fonta göre gerçek aile ve ağırlıkları yükle. Font dosyası taşınabilir değilse lisansın izin verdiği yerel render yolunu kullan. Glifler, satır araları, ürün ve marka işaretinin görsel ağırlığı ile 9:16 güvenli alanı kontrol et. Alt bölümün boş kalması veya bir köşenin yığılması, düzeni yeniden kurma sebebidir.
4. Müzik seçildikten sonra başlangıç ofsetini ve ana vurguları bul. Kesme, hareketin yön değiştirdiği an, ana dönüşüm ve kapanışın karelerini ortak listede tut. Daha küçük tipografik vurgularla bölüm değişikliklerini aynı ağırlıkta kullanma. Gerçek ve lisanslı SFX’e olay, dosya, kare ve seviye ata. Kapanışın okunmasına zaman ver.

Her sahne için `sahne / izleyicinin göreceği değişim / varlık ve katman / odak noktası / geçişteki ortak öğe / ses vurgusu` yaz. Bu plan proje klasörüne aittir ve konu değiştikçe yeniden yapılır.

## Geçişi hareketin parçası yap

- Ardışık kadrajları önce aynı eksende planla. Bakılan öğenin çıkış ve giriş konumunu, hareket yönünü ve ölçeğini birlikte kur. Dönüşüm varsa son pozdan önce biçim değişikliğini görünür kıl.
- Yeni görüntü ortak bir çizginin, işaretin veya nesnenin içinden açılıyorsa tek SVG geometrisini sahnelerin üst katmanında tut. Görünen nesneyi ve açılım maskesini aynı yolu referans alarak çiz. Uygun bir geçişte ana öğeyi değiştirmek yerine o öğenin geometrisini MorphSVG ile dönüştür. Maskeyi tüm kadrajı kapladıktan sonra bırak. Sonraki sahnede öğeye yeni ve anlamlı bir iş ver. Geçişlerin hepsini aynı genişleyen maskeye çevirmek kendi başına bir tasarım değildir.
- İlk dahili önizlemeye filmin en zor iki bağlı sahnesini al. Sessiz izlerken geçişin geometrisi ve anlamı okunmalı. Müzikle izlerken ana pozların ve kesmelerin etkisini değerlendir. Aradaki kareleri kontrol et. Bir pozdan diğerine atlama, bağımsız örtü, unutulan katman veya yanlış hız varsa tam renderdan önce düzelt.

`engine/motion-kit/showreel-carrier.js` aynı SVG yolu için görünür öğe ve clip-path üretir. GSAP ve MorphSVG’yi yerel npm paketinden kompozisyona ekle. SVG `viewBox` değeri kompozisyonla aynı olmalı. Yolun noktaları ve şekil yönü geçiş boyunca izlenebilir olmalı.

```js
gsap.registerPlugin(MorphSVGPlugin);
const timeline = gsap.timeline({ paused: true });
const carrier = GenStudioShowreel.createShowreelCarrier({
  svg: document.querySelector("#motion-layer"),
  id: "subject-mark",
  shape: initialPath,
  color: accentColor,
});
// Açılış pozundan belirlediğin karede film içindeki bir sonraki sahneye geç.
timeline.to(carrier.ink, { attr: { "fill-opacity": 0 }, duration: .2 }, handoff);
carrier.reveal(timeline, "#next-shot", "#current-shot", handoff, revealDuration);
carrier.morph(timeline, nextPath, handoff + revealDuration, settleDuration);
window.__timelines = { reel: timeline };
```

## Kurulum, kontroller ve teslim

- Motor: GiveMotion, HyperFrames+GSAP, FT-Motion, ReelForge GPU veya yerelde kurulu Motionsmith arasından sahneye uygun kayıtlı aracı seç. `showreel_check.cjs` HTML/GSAP sahneleri içindir; native motorlarda kendi örnekleme ve denetim yöntemlerini kullan. [Beat-senkron reçeteler](motion-reel-recipes.md), ortak zaman sistemi ve kayıtlı operator kontratlarını açıklar.
- Yerel hazırlıkta Python, Node ve FFmpeg’i kontrol et. HyperFrames ve tarayıcı için `python tools/setup_env.py --with-showreel --skip-pip`. Görsel kapısı ve önizleme için Pillow eksikse `python -m pip install "pillow>=10.0.0"`. Hazır ortamda tekrar kurma. Motion-Kit ve GSAP eklentileri için repo bağımlılıklarını kullan. HyperFrames’in yerel çalıştırılabilir dosyası `.genstudio/showreel-tools/node_modules/hyperframes/bin/hyperframes.mjs` altında. Yerel projeye ağdan yüklenen font veya animasyon ekleme.
- Açık veya izinli varlıkları `tools/asset_gate.py` ile, çıktıyı `tools/critic_pack.py` ile denetle. Müzik ve gerçek ses efektleri ayrı izler olarak düzenlensin. Konuşmasız bir miks için süreye kesilmiş müzik gövdesini ve efekt planını `audio_master.py` ile birleştirebilir ya da FFmpeg ile eşdeğer iki geçişli seviye kontrolü yapabilirsin. Hedef yaklaşık −14 LUFS ve 48 kHz stereo. Kurgu kaynaklarını ve kredileri çıktı ile sakla.
- `node tools/showreel_check.cjs <composition/index.html> <checks.json>` fontu, glif komşuluklarını ve ortak geçiş geometrisini seçilen kare aralıklarında denetler. Chrome’u varsayılan olarak kurulu HyperFrames içinden bulur. Gerekirse `SHOWREEL_CHROME` ile yerel yol ver. Ölçülecek metinler tek x/y noktası olan SVG text düğümleri veya çizgiye dönüştürülmüş SVG glifleri olmalı. Ayrıklık ölçüsü aynı satırda yan yana durması gereken öğeler içindir. Boşluk sınırı, seçilen font, ağırlık ve o kadrajın optik kararıyla belirlenir.

```json
{
  "timeline": "reel",
  "width": 1080,
  "height": 1920,
  "fps": 30,
  "fonts": [{ "selector": "#title", "postScriptName": "ActualFont-Weight" }],
  "separations": [{ "left": "#numeral", "right": "#subject-mark-ink", "from": 15, "through": 45, "minPx": 18 }],
  "transitions": [{ "carrier": "#subject-mark", "visible": "#subject-mark-ink", "aperture": "#next-shot", "clipFragment": "#subject-mark-mask", "from": 46, "through": 59, "maxStepPx": 150 }]
}
```

Ölçüm aralıklarını gerçek zamanda görünür olan öğelere göre doldur. Geçiş aralığının sonu maskenin bırakıldığı kareden önce olmalı. `maxStepPx` değerini test sonucunu gördükten sonra gevşetmek yerine önceden belirlenen hareket bütçesinden çıkar. Bu kontrol eğriyi veya kompozisyonu estetik açıdan onaylamaz. İncelenen kareleri ayrıca renderdan kontrol et.

Başlıca teslim ölçütleri: konuya özgü açılış, okunabilir tipografi, dengeli kadraj, nesne sürekliliği, bölümlere göre değişen tempo, gerçek ses vurguları ve yeterli kapanış süresi. En az iki geçişi gerçek çıktıdan ardışık karelerle kontrol et. Normal hızda sesli inceleme mevcut ortamda yapılamıyorsa bu sınırı teslimde belirt. Teknik raporun temiz çıkması tek başına yaratıcı kabul değildir.

## Denenmiş yöntemler (tek deney; kesin kural değil)

Bunlar 30 saniyelik dikey bir tribün/tezahürat showreel'inde (Motionsmith, kişisel test) işe yaradı. Başka konu ve motorda yeniden ölç; bulgu yoksa uygulama diye zorlama. Ayrıntı ve sınırlar için AI Brain: `wiki/Video Üretimi/Motion Graphics/Tribün tezahürat showreel deneyi ses-görüntü kayması ve taşıyıcı çizgi`.

- **Taşıyıcı çizgi:** Filmi boydan boya bağlayan tek bir öğe (çizgi, işaret) sahneden sahneye ona yeni iş vererek devam etsin. Yoğun/patlama sahnelerinde kaybolursa bağ koptu; hepsinde görünür tut. Dikey bir şeklin yatay çizgiye geçmesi dönüşüm değil yer değiştirmedir; öyle adlandır.
- **Ses-görüntü kayması ölçümü:** Render alındıktan sonra, çıktı dosyasının sesindeki vuruş anlarını ve karelerdeki karşılığını ölç. Bu deneyde görüntü sesin 1-3 kare gerisinden geldi; vuruşları yaklaşık 1,5 kare (0,05 sn) öne almak 16 vurgunun tümünü ±2 kare içine aldı. Değer kodlama ve oynatma zincirine bağlıdır; kendi çıktında ölç, bu sayıyı kopyalama.
- **Ölü durak denetimi:** Hareketsiz kalan bölümleri bir kare-fark denetimiyle bul. Yavaş bir kamera "itme" katmanı bu bölümleri canlı tuttu.
- **Düz zeminli fotoğraf:** Zemin tek renkse (ör. düz sahaya karşı kalabalık) `tools/chroma_key.py` ile siluet çıkar; yazıyı eller/figürün arkasına yerleştirmeye izin verir. Desenli zeminde sonuç doğrulanmadı.
- **Elde ses yoksa:** Kullanıcı ses vermediyse bulmak ajanın işidir. Kaynağı, lisansı, yazarı ve dosya özetini proje klasörüne kaydet. Lisansı belirtilmemiş veya belirsiz kayıt yalnız kişisel test içindir. Kaydın neyi gösterdiği (hangi tribün, ne bağırıldığı) kulakla doğrulanmadıysa kesin yazma. Kalabalık sesinde konuşma tanıma işe yaramadı; zamanlamayı ses seviyesi eğrisinden çıkar.
- **earshot:** Kuruluysa ses efekti üretimi ve sesi ölçerek dinleme için kullan. Kurulu değilse kurulum, indirme ve kullanıcı onayı gerektirir; onay almadan kurma.

## Başka bir ajanla sınama

Farklı bir konu ve aynı kategori ver. Referans, önceki video, kompozisyon veya teknik tarif verme. Ajanın önce doğru rotayı bulması, sonra yukarıdaki ölçütlere göre özgün film teslim etmesi beklenir. [Ortak proje akışı](../../projects/README.md) ile proje konumunu doğrula. Altyapının çalışmasını ve bitmiş videonun kalitesini ayrı değerlendir. Bir cihazda veya modelle elde edilen sonucu diğerlerine otomatik atfetme.
