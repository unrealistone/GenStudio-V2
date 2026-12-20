---
name: genstudio-cad
description: >-
  GenStudio product-agnostic solid B-Rep CAD production skill (free, MCP-free).
  Researches verified dimensions and primary references into evidence.json,
  models parametric B-Rep solids with build123d (OpenCASCADE) for native .step
  delivery (Fusion/FreeCAD/SolidWorks/3D printing), runs round-trip topology
  plus headless Blender multi-view verification (tools/cad_verify.py), and
  enforces brutal visual self-audit against primary references before delivery.
---

# GenStudio CAD Üretim Yeteneği (MCP'siz, Ücretsiz, Saf B-Rep)

Bu beceri, herhangi bir fiziksel ürün veya parça için araştırmadan katı `.step` teslimine kadar çalışan **ürün-bağımsız** parametrik B-Rep CAD üretim hattını tanımlar. Video odaklı `genstudio-3d` yeteneğinden ayrıdır; video sahne kuralları CAD işlerine karıştırılmaz. Genel ajan kuralları (`RULES.md` / `AGENTS.md`) her zaman önceliklidir.

## 1. Kapsam ve Kanıt Öncelikli Araştırma (`evidence.json`)

Körlemesine hafızadan veya tek bir ikincil kaynaktan geometri üretilmez.

1. **Zarf ile birincil referansı ayır:** Parçanın mevcut bir ürüne/kite/yuva ölçüsüne uyması gerekiyorsa dış zarf ve montaj arayüzü ilgili uyumluluk kaynağından alınır; ancak yüzey formu, mekanik detaylar ve oranlar **gerçek ürüne ait birincil kaynaklardan** (çok açılı yüksek çözünürlüklü gerçek fotoğraflar, üretici teknik çizimleri/PDF datasheet, ISO/DIN/ANSI standartları, patent/FCC/müze arşivleri) doğrulanır.
2. **Çoklu açı zorunluluğu:** Mümkün olan her durumda ön/dış, arka/iç, yan profil ve kesit/iç yapı referansları toplanır. Görünmeyen detaylar uydurulmaz.
3. **Zorunlu kanıt tablosu (`evidence.json`):** Modellemeden önce proje klasörüne `evidence.json` yazılır. Her ölçü 4 etiketten biriyle sınıflandırılır:
   - `verified`: Resmi datasheet, standart, birincil teknik çizim, müze ölçüsü veya kullanıcı kumpas verisi.
   - `derived`: Ölçekli/rektifiye edilmiş fotoğraftan veya bilinen standart arayüzden oranlanarak çıkarılan ölçü (`±` toleransla).
   - `inferred`: Kaynakta kesin sayısal karşılığı olmayan, görsel tahmine dayanan ikincil detay.
   - `unknown`: Montajı veya çalışmayı etkileyen eksik kritik ölçü (**uydurulmaz; kullanıcıya açıkça bildirilir**).
4. **Doğrulama hedefleri:** `evidence.json` içinde `verification_targets` (`X`, `Y`, `Z` hedef mm ve tolerans mm) tanımlanır.

## 2. Motor ve Ortam Seçimi (Ücretsiz, MCP'siz)

Ek ücretli servis veya ağır/yavaş MCP köprüleri zorunlu tutulmaz.

| İhtiyaç | Varsayılan Ücretsiz Araç | Çıktı & Kullanım |
|---|---|---|
| **Parametrik Katı B-Rep (Ana Motor)** | **`build123d` (OpenCASCADE / OCP)** — izole yerel Python 3.12 ortamında | Doğrudan **Autodesk Fusion, FreeCAD, SolidWorks, Onshape** içine katı B-Rep olarak yüklenen `.step` (monolitik solid veya çok parçalı montaj), isteğe bağlı `.stl` / `.3mf`. |
| **Standart Bağlantı Elemanları** | **`bd_warehouse`** (Apache-2.0, opsiyonel) | Standart ISO/ANSI cıvata, somun, diş, rulman, flanş. |
| **Native Feature Ağacı (Talep Edilirse)** | **`FreeCADCmd`** (`.FCStd`) veya Fusion Python API betiği | Kullanıcı doğrudan düzenlenebilir sketch/extrude geçmişi istediğinde. |
| **Görsel Doğrulama & Kesit Render** | **Blender CLI (`blender -b -P`)** — Cycles GPU/CPU | `tools/cad_verify.py` + `tools/blender_cad_views.py` ile otomatik çok açılı, kesitli ve makrolu doğrulama görselleri. |
| **Organik/Heykelsi Detaylar** | **Blender CLI hibrit** (yalnızca mesh yeterliyse veya referans olarak) | Polygon mesh asla saf B-Rep katı gibi sunulmaz. |

- **Ortam kuralı:** Python sanal ortamları (`venv`) ve geçici derleme çıktıları **kesinlikle Google Drive veya Git deposu içine kurulmaz**; yerel SSD çalışma/geçici dizininde tutulur.
- Opsiyonel kurulum: `python tools/setup_env.py --with-optional cad` (veya izole yerel venv içinde `pip install build123d pillow numpy scipy opencv-python-headless`).

## 3. Parametrik B-Rep Modelleme Disiplini

- **Önce ana siluet, sonra özellikler:** Ana hacim/devir/gövde temiz ve doğru profille kurulur. Yüzey desenleri, kanallar veya kabartmalar gerçek üründe yoksa dış silueti şişirip bozmamalıdır.
- **Topoloji sağlığı:** Her üretim sonunda `shape.is_valid`, `len(shape.solids())` ve `len(shape.shells())` yazdırılır. Monolitik tek parça hedefleniyorsa **`1 solid / 1 shell`** şarttır (gizli iç boşluk veya kopuk parça bırakılmaz). Çok parçalı montajlarda her gövde ayrı temiz katı olarak etiketlenir ve çakışma/boşluk kontrol edilir.
- **OpenCASCADE / `build123d` güvenli kalıpları:**
  - 2B `Plane.XZ` / `Plane.XY` eskizlerinde keskin dik adımlarla düz çizgileri tek `Spline` içinde birleştirme; eğri segmentleri monoton tut, düz/dik kenarları `Line` ile bağla.
  - İç cep/delik kesimlerini (`mode=Mode.SUBTRACT` veya `-`) merkezdeki bağımsız kapak/ek parçaları kaynatmadan **önce** uygula ki kesim işlemi sonradan eklenen parçayı gövdeden koparmasın.
  - Eğimli veya çanak yüzeylere oturan küçük pim/dirsek/kaburgaları alt gövdeye yeterli gömülme payıyla bağla; havada kalan parça bırakma.
  - Yüzeye oturan kabartma/oyma yazılarda düz extrude yerine yüzeye uygun konumlandırma/kesişim veya kontrollü kabartma derinliği kullan.
  - Sağ/sol simetrik (handed) parçalarda yapısal geometriyi aynala, ancak yüzey yazıları/markalamaları okunabilir (aynalı olmayan) bırak.
- **Baskı ve üretim toleransı:** Nominal CAD ölçüsü (`cad_nominal`) ile FDM/SLA baskı telafisi (`print_compensated`) gerektiğinde ayrı parametrelerle yönetilir; ince duvar ve reçine/filament basılabilirliği göz önünde bulundurulur.

## 4. Zorunlu Programatik + Görsel Doğrulama Kapısı

Her revizyonda `.step` üretildikten sonra tek komutla doğrulama çalıştırılır:

```bash
python tools/cad_verify.py \
  --step "<urun>.step" \
  --evidence "<evidence.json>" \
  --out-dir "<dogrulama_cikti_klasoru>" \
  --scratch-dir "<yerel_gecici_klasor>" \
  --expected-solids 1 \
  --expected-shells 1
```

Opsiyonel detay makroları için `--macros "<macros.json>"` verilebilir (`[{"name": "detail_macro", "target_offset": [x, y, z], "camera_dir": [dx, dy, dz], "ortho_scale_ratio": 0.55}]`).

`tools/cad_verify.py` şunları otomatik doğrular:
1. **Round-trip STEP içe aktarma (`import_step`):** Yalnızca bellek içi nesne değil, gerçekten diske yazılmış `.step` dosyası geri okunarak `brep_valid`, `solid_count`, `shell_count`, hacim ve `bbox_mm` ölçülür.
2. **Ölçü tolerans denetimi:** `evidence.json` hedeflerine göre her eksen sapması hesaplanır (`all_checks_passed`).
3. **Çoklu açı + kesit + makro render:** Windows ASCII dışı yol (`Kullanıcı`, `Drive'ım` vb.) hatalarını önlemek için geçici klasörde göreli STL adlarıyla ve Blender `--factory-startup` ile 6 standart görünüm (`+Z`, `-Z`, `+X`, 2× İzometrik, Merkez Kesit) + varsa makrolar üretilip tek etiketli `cad_sheet.png` panosunda birleştirilir.

## 5. Acımasız Görsel Öz-Denetim (Teslim Öncesi Zorunlu)

**`brep_valid=True` ve ölçü toleransından geçmek teslim için tek başına yeterli değildir.**

1. Üretilen `cad_sheet.png` (kesit görünümü dahil) ve tüm makro görsellerini dosya okuyarak bizzat incele.
2. Renderları **birincil gerçek ürün referanslarıyla yan yana** karşılaştır:
   - Dış siluet ve genel oranlar tutuyor mu?
   - Yüzey kanalları, kaburgalar, cıvata/somun tipleri, kavisler ve birleşim geçişleri gerçek ürünle uyumlu mu?
   - Çakışan yazı, havada duran eleman, kesitte istenmeyen iç boşluk veya yanlış yönlü simetri var mı?
3. Kök geometride uyumsuzluk varsa aynı hatalı temel formu ufak sayı değişiklikleriyle yamamaya çalışma; geometrik yaklaşımı değiştirip yeniden doğrula.

## 6. Teslim Paketi (Yetkili Proje Klasörü)

Doğrulama ve görsel denetim geçtikten sonra yalnızca temiz, doğrulanmış dosyalar kullanıcının yetkili proje klasörüne teslim edilir:
- Katı `.step` dosyası (gerektiğinde sol/sağ ve çok parçalı montaj `.step` varyantları)
- Parametrik kaynak betik (`model.py`)
- Kanıt ve ölçü doğrulama kayıtları (`evidence.json`, `verify_report.json`)
- Görsel inceleme panosu (`cad_sheet.png`) ve varsa detay makroları
- Kısa, dürüst teslim özeti: doğrulanan ölçüler, `inferred`/`unknown` kalan noktalar ve test edilmemiş ortam/yazıcı sınırları.

## Uygulama kontrolü
Bu skill'i uygularken, her adımdan önce ve adımı yaptıktan hemen sonra kendine sor. Bir maddeye "hayır" diyorsan devam etmeden o anda düzelt.
- Modellemeden önce `evidence.json` yazıldı mı; her ölçü verified/derived/inferred/unknown olarak etiketli, unknown uydurulmadı mı?
- Önce ana siluet, sonra özellikler mi; topoloji `1 solid / 1 shell` (hedef buysa) sağlanıyor mu?
- `cad_verify.py` ile STEP round-trip, ölçü toleransı ve 6 görünüm + kesit render alındı mı?
- Renderları gerçek ürün referanslarıyla yan yana koyup siluet, kanal, kaburga, yazı ve simetriyi karşılaştırdın mı?
- venv ve geçici çıktılar Drive/Git dışında mı?
