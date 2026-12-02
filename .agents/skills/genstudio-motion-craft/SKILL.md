---
name: genstudio-motion-craft
description: >-
  Studio-grade motion design, kinetic typography, layout hierarchy, easing,
  pacing, and anti-slop craft principles distilled from open-source motion and
  design skill repositories. Read alongside genre-specific playbooks in playbooks/.
---

# Hareket Tasarımı, Tipografi ve Slop-Karşıtı Zanaat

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
- **Fiili oynat:** Ekrandaki hareket anlatıcının söylediği eylemi fiziksel olarak canlandırır (ör. zincir gerilip gemiyi geri teper, metin fosforlu kalemle çizilir, darbe anında flaş ve kamera sarsıntısı olur).
- **Taşıyıcı geçişler ve seçici motion blur:** Kopuk fade yerine anahtar kelime içinden `zoom-through`, hareket bulanıklıklı `whip-pan` veya perde geçişi kullan; motion blur'ı yalnızca hızlı geçiş pencerelerinde (`5–6` örnek) açıp sakin sahnelerde `1` örnek tut.

## 4. İlgili Uzmanlık Kılavuzları (`playbooks/`)
Projeye göre `route_project.py` yönlendirmesiyle şu kurulu kılavuzları aç:
- `playbooks/motion-design/animation-principles.md`
- `playbooks/motion-design/motion-art-direction.md`
- `playbooks/motion-design/shot-composition.md`
- `playbooks/kinetic-typography/kinetic-typography.md`
- `playbooks/design-craft/better-motion.md` & `better-typography.md`
