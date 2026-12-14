# Marka, Kanal ve Müşteri Profilleri

Her YouTube kanalı, sosyal medya hesabı veya müşteri işi kendi klasöründe ayrı bir `BRAND.md` dosyasıyla tanımlanır:

```text
brands/
├── _template/BRAND.md       # Yeni kanal veya müşteri için başlangıç şablonu
├── unrealistone/            # Ana kanal (UNREALISTONE) profili ve CSS tokenları
│   ├── BRAND.md
│   └── tokens.css
├── sahi/                    # Sahi marka profili ve stil-bağımsız görsel kalite tabanı
│   ├── BRAND.md
│   └── anlatim-ornekleri.md # Kullanıcının onayladığı/reddettiği seslendirme metinleri ve çıta
└── <kanal-veya-musteri>/
    ├── BRAND.md             # Kilitli görsel kimlik, anlatım dili ve yasaklar
    ├── anlatim-ornekleri.md # Seslendirme metni çıtası ve örnekleri (genstudio-script okur)
    └── references/          # Onaylı stil/karakter referans görselleri (isteğe bağlı)
```

## Kurallar
- Bir proje başladığında hangi marka profilinin kullanılacağı netleştirilir ve `PROJECT.md` içine yazılır.
- Farklı kanalların veya müşterilerin stilleri, renkleri, yazı tipleri ve anlatım tonları birbirine karıştırılmaz.
- Büyük medya dosyaları burada değil, Google Drive proje klasöründe tutulur; burada yalnızca hafif profil kuralları ve küçük referanslar bulunur.
- Yeni bir kalıcı marka profili eklemek veya değiştirmek kullanıcının onayına tabidir.
