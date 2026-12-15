# GenStudio

Modelden, platformdan, cihazdan ve NLE ve MCP'ye zorunlu olarak bağımlı olmayan profesyonel yapay zekâ video prodüksiyon sistemi.

## Hızlı Başlangıç (Herhangi Bir PC veya Bulut)
```bash
python tools/setup_env.py          # Python + Node + ortam ve kural testlerini kurar/doğrular
python tools/check_env.py          # Kurulu araçları ve kılavuzları raporlar
python tools/route_project.py --list  # Video türüne göre motor/araç/kılavuz seçiciyi gör
npm test                            # Kural eşleşmesi ve izin testleri (model/ağ çağrısı yok)
```
PC kapalıyken tarayıcıdan/iPad'den çalışmak için repoyu **GitHub Codespaces** ile açman yeterli (`.devcontainer/devcontainer.json` FFmpeg + Python + Node + kütüphaneleri otomatik kurar).

Yetkilendirilmiş ürün veya portfolyo showreel’i için konu ve kategori yeterli. [Motion Design Showreel üretim rotası](playbooks/motion-design/motion-showreel.md) sahne tasarımı, süreklilik, tipografi, ses ve teslim doğrulamasını tarif eder. Yönlendirici komutu `python tools/route_project.py --genre "ürün showreel’i"`.

## Sistem Haritası
- [Genel ajan kuralları](RULES.md)
- [Claude Code giriş dosyası](CLAUDE.md)
- [Ortak ajan giriş dosyası (Codex, Antigravity, Kimi)](AGENTS.md)
- [Ekosistem, motorlar ve risk/fayda matrisi](ECOSYSTEM.md)
- [Ortak ajan yetenekleri (10 Çekirdek Skill)](.agents/skills/README.md)
- [Ürün-bağımsız katı B-Rep CAD üretim hattı (`.step` + görsel doğrulama)](.agents/skills/genstudio-cad/SKILL.md)
- [İhtiyaca göre yüklenen uzmanlık kılavuzları (35 MIT/Apache Playbook)](playbooks/THIRD_PARTY_LICENSES.md)
- [Marka, kanal ve müşteri profilleri](brands/README.md)
- [Denetim ve platform bağlantıları](control/README.md)
- [Proje devamlılığı ve Google Drive disiplini](projects/README.md)
- [Ortak AI Second Brain bağlantısı](knowledge/README.md)
- [Kalıcı öğrenme (-learn), kapsam ve aşama bazlı kullanım](knowledge/LEARNING.md)

## Bağımsız üretim denetleyicisi

[Supervisor](supervisor/README.md): üretici, bağımsız denetçi ve teslim yetkilisinin ayrıldığı kontrollü çalışma modu. Mevcut hook'ların tek başına zorunlu uygulama garantisi vermediği durumlar için ayrı yürütme yolu. Gerçek işletim sistemi yetki ayrımı ve ajan bağlantısı kurulmadan mevcut uygulama oturumları bu modda çalışmaz. Kurulum, sınırlar ve test komutları Supervisor kılavuzundadır.

Windows için ayrı üretici ve denetçi görevlerini tek sefer kaydeden ve sonraki her işi tek GO ile açan `supervisor/launch.py` başlatıcısı mevcuttur. [Kurulum ve kullanım](supervisor/README.md#windows-her-video-için-tek-başlangıç-önerilen-yol). Eski native sohbetler bu korumaya otomatik olarak dönüşmez.
