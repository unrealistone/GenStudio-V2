---
name: genstudio-motion-craft
description: >-
  Studio-grade motion design, kinetic typography, layout hierarchy, easing,
  pacing, and anti-slop craft principles distilled from open-source motion and
  design skill repositories. Read alongside genre-specific playbooks in playbooks/.
---

# Hareket Tasarımı, Tipografi ve Slop-Karşıtı Zanaat

Yeni motion sahnesinde GiveMotion, FT-Motion, ReelForge GPU ve mevcut diğer motorları kaynak biçimi ve sahnenin ihtiyacına göre karşılaştır. GenStudio araştırmasını, kanalın görsel dilini, AI Brain notlarını ve temizlenmiş sesin gerçek zamanlarını koru. GiveMotion seçildiğinde görsel bağlamdaki givemotion/SKILL.md kurallarını kullan, bir kuralını from_basis ile HTML'e bağla. Paket içindeki ilgili references dosyasına gerektiğinde bak. Bağımsız GiveMotion akışındaki metin, ses ve teslim adımlarını burada tekrarlama.
HTML sahnesi için creative visual içindeki render operatoründe seçilen HTML motorunu belirt. Canvas morfları, grafikleri ve kod tabanlı 3D için `feature=ft-motion`, SDF ve GLSL GPU sahneleri için `feature=reelforge-gpu` JSON kontratlarını incele. Native HTML/GSAP HyperFrames sahnesinde `feature=hyperframes` ve index.html kullan. Seçilebilirliği catalog üzerinden doğrula. Motor rehberleri engine/ft-motion/README.md, engine/reelforge-gpu/README.md ve engine/hyperframes/README.md içindedir; showreel işinde genstudio-motion-reel uzmanlığını kullan. Klipleri koru. GenStudio assemble ile bağlanacak altyazıyı sahnede tekrarlama.

Profesyonel bir videoyu amatör "yapay zekâ slaytı"ndan ayıran şey teknoloji değil, **kompozisyon, ritim, tipografi ve ölçülü harekettir.**

## 1. Kompozisyon ve Görsel Hiyerarşi
- **Tek odak kuralı:** Her anda izleyicinin gözünün gideceği tek bir ana odak noktası olsun; aynı kareye 3 farklı kutu, grafik ve uzun paragraf doldurma.
- **Nefes alanı:** Çerçevenin en az %30–40'ı temiz boşluk veya sakin zemin olsun. Her şeyi ortaya hizalayıp düz kartlara dizme; bilinçli asimetri ve ızgara oranları kur.
- **Kontrast ve renk disiplini:** Marka paletindeki ana vurgu rengi (`--gs-accent`) yalnızca en kritik kelime, çizgi veya veri noktası için kullanılır; tüm ekrana boyanmaz.
- **Tür uyumu:** Görsel öğeler (çizgi, harita, ikon, efekt) o videonun konusuna ve dönemine ait olmalı. Tarihi belgeselde neon radar kullanma; ama modern siber/teknoloji videosunda marka gerektiriyorsa uygun modern dil kullan — kör genel yasaklar değil, bağlamsal uyum esastır.

## 2. Tipografi (Düz `opacity` Girişleri Yerine)
- **Maskeli kelime/satır girişi:** Yazıları sadece `opacity: 0 -> 1` açmak yerine `engine/motion-kit/genstudio-kit.js` içindeki `maskedWordReveal` veya `maskedClipWipe` ile yükselt/aç.
- **Hiyerarşi:** Başlık, alt başlık ve etiket arasında belirgin boyut ve ağırlık farkı kur; ekranda uzun cümle paragrafları yerine kısa, taraması kolay anahtar ifadeler kullan.
- **Optik okunabilirlik:** Fotoğraf/video üzerindeki yazılarda sert siyah kutu yerine yumuşak alttan karartma (gradient scrim) veya ince okuma halkası kullan.

## 3. Fizik, Easing ve Ritim
- **Ağırlıklı hareket:** Sabit hızlı (`linear`) hareket yalnızca sürekli kamera/paralaks kaymasında kullanılır; tüm giriş/çıkışlarda ağırlıklı eğriler (`power3.out`, `expo.out`, `power2.inOut`) kullan.
- **Kademeli akış (stagger):** Öğeler aynı milisaniyede pat diye belirmesin; 40–80ms kademeli sıralamayla gözü yönlendir.
- **Bilinçli durgunluk:** Her saniye her şey hareket etmek zorunda değil; güçlü bir görsel veya cümlede sahnenin nefes almasına izin ver.
- **Derinlik katmanları:** İmkân varsa arka plan + orta katman (obje/harita) + ön plan (tipografi/ince doku) arasında hafif paralaks ve sabit tohumlu hafif gren kullan.
- **Anlatı-hareket uyumu:** Ekrandaki hareket yalnızca süs olmasın; anlatıcının o anda aktardığı eylemi veya mekanizmayı görsel olarak desteklesin.
- **Taşıyıcı geçişler ve seçici hareket bulanıklığı:** Sahneleri kopuk kesmeler yerine konuya uygun akıcı geçişlerle bağla; hareket bulanıklığını yalnızca hızlı geçiş anlarında uygulayıp sakin sahnelerde gereksiz render yükü oluşturma.

## 4. Anlatım–Görsel Eşleşmesi, Süreklilik ve Anti-Şablon Disiplini
- **Birebir anlatım örtüşmesi:** Her cümle veya anlam birimi, o anda söylenenin zaman, mekân, ışık ve nesne karşılığıyla doğrudan örtüşmeli. Eldeki bir arşiv fotoğrafı veya klip sırf hazır diye ilgisiz bir cümleye yerleştirilmez; kliplerin başındaki/sonundaki anlatımla çelişen kareler kırpılır.
- **Cutscene ve motion dengesi:** Gerçek görüntünün tek başına güçlü olduğu anlarda ekran grafikle boğulmaz; soyut, sayısal veya mekanik kavramlarda ise anlamı ilk bakışta veren yalın görsel karşılaştırmalar kurulur.
- **AI slayt şablonunu kırmak:** Tam ekran sabit fotoğraf + dev sayı + küçük teknik üst etiket + altta altyazı kalıbı kullanılmaz; aynı anda birbiriyle yarışan çoklu metin katmanları yerine her anda tek bir baskın odak noktası seçilir.
- **Referans ve atmosfer disiplini:** Referans videolardan renk, font veya görsel motif kopyalanmaz; yalnızca yapısal hareket ilkeleri (ağırlıklı eğri, geçiş yönü, ritim, boşluk) alınır. Kültürel veya sinematik atmosfer klişe motiflerle değil; ışık-gölge, negatif alan, tempo ve kompozisyonla hissettirilir.
- **Hareket ortası geçiş ve gerçek derinlik:** Sahneler kopuk slaytlar gibi değil; çıkış ve giriş hareketleri aynı eksen/yönde, hareket ortasında (ve gerektiğinde hız-bağlı motion blur ile) bağlanır. Tipografi uygun yerlerde 3B nesneler, ön-plan kesimleri veya bölünmüş kadrajlarla gerçek derinlik ilişkisi kurar; tekdüze tam ekran yerine açık–koyu yüzey ve kadraj çeşitliliği bilinçli kullanılır.
- **Sesle birlikte görsel doğrulama:** Görsel ritim ve geçiş hızı sessiz izlendiğinde yanıltıcı olur; tasarım kontrolleri anlatım/efekt ritmiyle birlikte oynatılarak harf aralığı, nesne çakışması ve cümle–görsel uyumu üzerinden yapılır.

## 5. İlgili Uzmanlık Kılavuzları (`playbooks/`)
Projeye göre `route_project.py` yönlendirmesiyle şu kurulu kılavuzları aç:
- `playbooks/motion-design/animation-principles.md`
- `playbooks/motion-design/motion-art-direction.md`
- `playbooks/motion-design/shot-composition.md`
- `playbooks/kinetic-typography/kinetic-typography.md`
- `playbooks/design-craft/better-motion.md` & `better-typography.md`

## Uygulama kontrolü
Bu skill'i uygularken, her adımdan önce ve adımı yaptıktan hemen sonra kendine sor. Bir maddeye "hayır" diyorsan devam etmeden o anda düzelt.
- Her anda tek ana odak ve çerçevede en az %30–40 boşluk var mı?
- Yazı girişleri düz opacity değil, `maskedWordReveal`/`maskedClipWipe` gibi maskeli mi?
- Giriş/çıkışlar ağırlıklı easing (`power3.out`, `expo.out`) ve 40–80 ms stagger ile mi; linear yalnız sürekli kaymada mı?
- Her görsel o anda söylenen cümleyle birebir örtüşüyor mu; tam ekran foto + dev sayı + küçük etiket şablonu yok mu?
- Geçişler aynı eksende hareket ortasında mı bağlanıyor; ses ritmiyle birlikte izleyerek kontrol ettin mi?
