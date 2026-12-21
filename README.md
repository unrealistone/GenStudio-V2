# GenStudio

Modelden, platformdan, cihazdan ve NLE ve MCP'ye zorunlu olarak bağımlı olmayan profesyonel yapay zekâ video prodüksiyon sistemi.

Normal sohbetten iş isteğini yaz. GenStudio konuya ve iş türüne özel proje formunu hazırlar; onaylı formdan sonra ilgili uzmanlıkları, araçları ve kaynakları karşılaştırıp üretim yol haritasını oluşturur ve kullanıcıya sunar. İkinci onaydan önce üretim başlamaz. Mevcut üretim araçları onaylanan yol haritasından çalışır. Form, plan ve yürütme akışı [çalışma katmanı](control/README.md) içinde açıklanır.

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
