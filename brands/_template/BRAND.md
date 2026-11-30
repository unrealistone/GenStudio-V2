# Marka Profili — Şablon

Yeni bir kanal, sosyal medya hesabı veya müşteri için bu dosyayı `brands/<isim>/BRAND.md` olarak kopyalayıp doldurun. Görsel veya metin üretmeden önce aktif projenin `BRAND.md` dosyası mutlaka okunur.

## 1. Kimlik ve Hedef Kitle
- **Kanal / Müşteri:**
- **Ana Konular:**
- **Hedef Kitle:**
- **Varsayılan Formatlar:** (örn. 16:9 1080p60 YouTube, 9:16 1080x1920 Shorts)

## 2. Görsel Kimlik (Kilitli Çerçeve)
| Rol | Hex / Değer | Kullanım Kuralı |
|---|---|---|
| Ana zemin | `#______` | Tüm sahnelerin temel yüzeyi |
| İkincil yüzey | `#______` | Ayırıcı katmanlar, kart/çerçeve gerekirse |
| Ana metin (mürekkep) | `#______` | Saf `#000000` yerine yüksek kontrastlı koyu ton |
| Tek ana vurgu | `#______` | Sadece kritik kelime, çizgi veya işaret için (abartma) |
| İkincil / uyarı tonu | `#______` | Yalnızca gerekirse (hata, karşılaştırma vb.) |

- **Başlık yazı tipi (Display):**
- **Gövde / ekran yazısı (UI):**
- **Kod / teknik veri (Mono):**
- **Kompozisyon ve geometri mantığı:** (örn. ızgara/oran sistemi, asimetri, boşluk kullanımı)
- **Doku ve atmosfer:** (örn. sabit tohumlu hafif kâğıt/film greni, yumuşak vinyet; titreme yapmayan deterministik doku)

## 3. Referans Görsel Rehberi (Asset Bible)
- **Stil referansı / ana görsel:** `references/...` (varsa)
- **Görsel üretim dili:** (illüstrasyon, fotoğraf/arşiv kolaj, 2.5D derinlik, 3D, sade tipografi vb. — video türüne göre seçilir)
- **Tutarlılık kuralı:** Aynı videoda üretilen yeni görseller, önceki onaylı stil/karakter görseli referans verilerek üretilir.

## 4. Anlatım ve Ses Tonu
- **Konuşma dili:** (örn. samimi, gündelik, doğal, yapay/kurumsal ifadeden uzak)
- **Mizah / kültür dozu:**
- **Seslendirme ve müzik karakteri:** (örn. konuşma anlaşılırlığı öncelikli, sakin/sinematik ya da dinamik ritim)

## 5. Kesin Yasaklar ("Asla Yapma" Listesi)
*(Bu liste, ne yapılacağından daha fazla kalite korur.)*
- Boş, anlamsız yuvarlak kutular ve "PowerPoint slaytı" düzenleri
- Gereksiz neon parlamalar, mor-mavi yapay zekâ gradyanları, cam efekti (glassmorphism)
- Her şeyi ortaya hizalayan hiyerarşisiz kompozisyonlar
- Konuyla ilgisiz süsleme veya kitsch kopyalar
- Sabit hızda (lineer) ruhsuz kayan yazılar ve tekrar eden aynı geçişler
- Anlatımla ilgisiz rastgele stok görüntüler
