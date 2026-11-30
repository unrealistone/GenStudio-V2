#!/usr/bin/env python3
"""Initialize standardized Google Drive shared media library and project folders for GenStudio."""
import argparse
import os

STRUCTURE = [
    "Projects",
    "Brands",
    "Library/SFX/whoosh-transitions",
    "Library/SFX/ui-clicks-typing",
    "Library/SFX/paper-ink-brush",
    "Library/SFX/impacts-hits",
    "Library/SFX/ambience-rooms",
    "Library/Music/cinematic-documentary",
    "Library/Music/editorial-storytelling",
    "Library/Music/tech-tutorial",
    "Library/Music/shorts-energetic",
    "Library/Fonts",
    "Library/LUTs",
]

README_TEXT = """# GenStudio Google Drive Medya Kütüphanesi

Bu klasör tüm cihazlar (Ev PC, İş PC, iPad, bulut) arasında **resmi Google Drive** ile eşitlenir.
GitHub reposuna büyük video/ses dosyaları atılmaz; ham kayıtlar, projeler ve lisanslı gerçek sesler burada yaşar.

## Ücretsiz ve Ticari Kullanıma Uygun Gerçek Ses Kaynakları
*(Not: BBC Sound Effects ücretsiz sitesi ticari/gelirli YouTube videoları için uygun DEĞİLDİR.)*

- **Gerçek SFX:**
  - **Sonniss GDC Game Audio Bundles** (her yıl ücretsiz yayınlanan dev profesyonel paketlerden seçme 50-100 temel efekt: whoosh, paper, click, impact, ambient)
  - **Freesound.org** (`CC0` filtresi + yüksek puan/indirme seçilerek)
  - **Kenney.nl Audio Packs** (`CC0` — temiz UI tıklama ve bildirim sesleri)
- **Telif Güvenli Müzik:**
  - **YouTube Audio Library** (YouTube Studio içi — Content ID riski en düşük kaynak)
  - **Uppbeat** (ücretsiz katman — kredi metni proje `PROJECT.md` içine kaydedilir)
  - **Incompetech / Kevin MacLeod** (`CC-BY` — açıklama metnine atıf eklenir)

## Klasör Kuralları
- Her yeni video `Projects/<YYYY-MM-DD_proje_adi>/` içinde tutulur.
- `python tools/route_project.py --genre <tur> --scaffold-dir "<Drive>/GenStudio/Projects/<proje>"` komutu klasörleri ve `PROJECT.md` dosyasını otomatik açar.
"""


def main() -> None:
    p = argparse.ArgumentParser(description="Create GenStudio Google Drive shared library layout.")
    p.add_argument("drive_root", help="Target GenStudio folder inside Google Drive (e.g. G:\\My Drive\\GenStudio)")
    args = p.parse_args()

    for rel in STRUCTURE:
        os.makedirs(os.path.join(args.drive_root, rel), exist_ok=True)
    readme_path = os.path.join(args.drive_root, "README.md")
    if not os.path.exists(readme_path):
        with open(readme_path, "w", encoding="utf-8", newline="\n") as f:
            f.write(README_TEXT)
    print(f"[OK] GenStudio Drive library structure ready at: {os.path.abspath(args.drive_root)}")


if __name__ == "__main__":
    main()
