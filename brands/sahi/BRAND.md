# Marka Profili — Sahi

## 1. Kimlik ve Hedef Kitle
- **Kanal / Müşteri:** Sahi
- **Ana Konular:** Geniş editoryal konu yelpazesi (bilim, tarih, teknoloji, kültür, güncel anlatılar vb. — her video kendi konusuna göre özgün görsel dünya kurar)
- **Hedef Kitle:** Görsel kalitesi yüksek, yalın, zeki ve akıcı anlatım bekleyen izleyici
- **Varsayılan Formatlar:** Öncelikle 9:16 `1080x1920` (30/60fps) dikey editoryal video; proje brifine göre 16:9 `1920x1080`

## 2. Görsel Kimlik ve Esnek Stil İlkesi
- **Tek bir renk paleti, yazı tipi veya tema kilitlenmez.** Sahi'de sabit olan şey *stil şablonu* değil, **stüdyo seviyesi görsel zanaat kalitesidir.**
- Her yeni konu ve metin için sıfırdan, o konunun ruhuna ve dönemine uygun özgün bir renk paleti, tipografi eşleşmesi ve kadraj dili kurulur.
- Önceki Sahi videolarının paleti, fontu, animasyon kalıbı veya sahne iskeleti yeni bir konuya kopyalanmaz.
- **Marka varlığı:** Sahi logosu/işareti (projenin Drive klasöründeki güncel onaylı marka varlıkları) zorlama filigran gibi her kareye basılmaz; giriş, geçiş veya kapanışta kompozisyonun doğal parçası olarak temiz kullanılır.

## 3. Zorunlu Görsel Kalite Tabanı (Tüm Ajanlar İçin Bağlayıcı)
Hangi model veya araç kullanılırsa kullanılsın (Claude, Codex, Antigravity vb.), Sahi için üretilen her videoda şu görsel taban zorunludur:

1. **Birebir anlatım–görsel eşleşmesi:** Her cümle veya anlam birimi, o anda söylenen zaman, mekân, ışık, ölçek ve nesne karşılığıyla doğrudan örtüşür. Eldeki bir arşiv fotoğrafı veya klip sırf hazır diye ilgisiz bir cümleye konmaz; kliplerin başındaki/sonundaki anlatımla çelişen kareler kırpılır.
2. **AI slayt şablonu yasağı:** Tam ekran sabit görsel + dev sayı + küçük teknik üst etiket + altta altyazı kalıbı arka arkaya dizilmez. Aynı karede birbiriyle yarışan çoklu metin blokları yerine her anda tek bir baskın odak noktası seçilir.
3. **Gerçek görüntü ve motion dengesi:** Gerçek görüntünün/arşivin tek başına güçlü olduğu anlarda ekran grafikle boğulmaz; soyut, sayısal veya mekanik kavramlarda ise anlamı ilk bakışta veren yalın ve zeki görsel karşılaştırmalar kurulur.
4. **Hareket sürekliliği ve kadraj çeşitliliği:** Sahneler kopuk slayt kesmeleri gibi değil; çıkış ve giriş hareketleri aynı eksen/yönde, hareket ortasında (gerektiğinde hız-bağlı seçici motion blur ile) bağlanır. Tekdüze tam ekran yerine açık–koyu yüzey geçişleri, bölünmüş kadrajlar ve tipografi–obje derinliği (ön plan kesimleri veya 3B nesneler) anlatıma hizmet edecek şekilde bilinçli kullanılır.
5. **Kompozisyon ve nefes alanı:** Çerçevenin en az %30–40'ı temiz boşluk veya sakin zemin olarak bırakılır; bilinçli asimetri ve güçlü tipografik hiyerarşi kurulur.
6. **Kültürel ve sinematik atmosfer:** Konuya özgü atmosfer klişe süsleme veya yapay motiflerle değil; ışık-gölge, negatif alan, tempo ve kadraj disipliniyle hissettirilir.
7. **Ses ritmiyle görsel doğrulama:** Tasarım ve hareket hızı yalnız sessiz karelerden değil, aktif ses/anlatım ritmiyle birlikte oynatılarak harf aralığı, nesne çakışması, geçiş zamanlaması ve cümle–görsel uyumu üzerinden doğrulanır.

## 4. Geçici Seslendirme Profili (Yeni Temiz Ses Kaydı Alınana Kadar)
> **Durum: GEÇİCİ.** Bu bölüm kalıcı marka kuralı değildir. Kullanıcı daha kaliteli bir mikrofonla yeni ses kaydı / klon alana kadar Sahi videolarında geçici varsayılan olarak uygulanır; yeni kayıt alındığında bu bölüm güncellenir veya kaldırılır.

- **Ses klonu ve API:** Gemini `gemini-3.8-flash-tts` + `voice_gemv7je3ywc2`, `POST https://generativelanguage.googleapis.com/v1beta/interactions` (`input[]` içinde `type: "user_input"` `step_list` şeması, `max_output_tokens: 4096`, `response_format: {"type": "audio"}`, `store: false`; anahtar `tools/env_loader.py` ile Drive `GenStudio/.env` dosyasından okunur). Paid Tier gerektirdiği için üretim öncesi ücretli çağrı onayı alınır.
- **Metin sarımı ve kesim:** Baş ve sona kısa yardımcı cümle + `<short pause>` eklenip tamamı tek çağrıda okutulur; stil yönergesi metne değil yalnızca `speech_metadata.style` alanına yazılır. Yardımcı cümleler `-100 dB` RMS sessizlik tabanından kesilir (`15–25 ms` fade); ses hızlandırılmaz, video klonun doğal temposuna oturtulur.
- **Geçici düşük-mikrofon ön işleme (48 kHz stereo `pcm_s24le`):** Mevcut klon referans kaydı kısık olduğundan ham sesin `input_i` LUFS değeri ölçülüp `-18,0 LUFS` hedefine sabit ön kazanç (`pre_gain = -18.0 - input_i`) uygulanır; ardından tek FFmpeg zinciri çalışır:
  `highpass=f=85, lowpass=f=11200, afftdn=nr=15:nf=-40:tn=1, agate=threshold=-42dB:ratio=2.8:attack=6:release=160:range=0.12, equalizer=f=240:t=q:w=1.2:g=-1.5, equalizer=f=3000:t=q:w=1.4:g=1.4, acompressor=threshold=-20dB:ratio=2.4:attack=12:release=140:makeup=1.5, alimiter=limit=-1.5dB:attack=5:release=50` (tiz boost/`highshelf` uygulanmaz).
- **Miksaj ve teslim:** Temizlenen vokal `-15,0 LUFS`, müzik `-33,0 LUFS`, SFX `-31,0 LUFS` seviyesine sabitlenir; ardından `tools/audio_master.py` (`--music-db -3`, `--target-lufs -14.0`, `48 kHz` stereo) ile master alınır. Teslim öncesi hem ses kanalı hem son video dinlenerek dip gürültüsü ve telaffuz doğrulanır.

## 5. Referans ve Bilgi Kaynakları
- **GenStudio üretim kuralları:** `.agents/skills/genstudio-motion-craft/SKILL.md`, `.agents/skills/genstudio-visuals/SKILL.md`, `.agents/skills/genstudio-audio-edit/SKILL.md` ve `.agents/skills/genstudio-critic/SKILL.md`
- **Uzmanlık notları (AI Brain):** `wiki/Video Üretimi/Motion Graphics/Dikey editoryal video tasarımı ve görsel-anlatım eşleşmesi.md` ve `wiki/Video Üretimi/Ses Tasarımı/Doğal Türkçe bulut seslendirme ve telaffuz doğrulaması.md` (karar desteği; proje bazlı kararlar ilgili Drive proje klasöründeki `PROJECT.md` içinde tutulur)
- **Referans kullanımı:** Dış referans videolardan renk, font veya görsel motif kopyalanmaz; yalnızca ağırlıklı hareket eğrileri, geçiş mantığı, ritim ve boşluk disiplini alınır.

## 6. Kesin Yasaklar ("Asla Yapma" Listesi)
- Aynı slayt iskeletini (fotoğraf + büyük rakam + küçük üst etiket) tüm videoya tekrarlamak
- Konuşulan cümleyle çelişen veya sırf dolgu olsun diye konmuş ilgisiz stok/arşiv görüntüsü
- Gerçek varlık yerine ilkel geometrik çizimler veya düşük çözünürlüklü büyütülmüş görseller
- Boş yuvarlak kartlar, gereksiz neon parlamalar, mor-mavi yapay zekâ gradyanları, cam efekti
- Düz sabit hızlı (`linear`) girişler, ruhsuz `opacity` açılışları ve kopuk sahne geçişleri
- Önceki bir Sahi videosunun stilini/şablonunu bambaşka bir konuya birebir kopyalamak
