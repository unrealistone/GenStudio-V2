# Aşama kapısı (kural 3-7, işlem anında)

Video projesi klasöründe (`.../Projects/<proje>`) şu kayıtlar, ilgili işlemden ÖNCE hazırlanır. Eksikse komut onay sorulmadan reddedilir; ajan kaydı hazırlayıp aynı işi tekrarlar.

## plan.json (ücretli çağrı ve render öncesi)
```json
{
  "scope": "Kullanıcının istediği işin tek cümlelik kapsamı",
  "go_basis": "Yetkiyi veren kullanıcı isteği / -go",
  "needs_claims": true,
  "max_subagents": 3,
  "tools": [
    {"part": "ses", "tool": "kullanılacak araç/skill", "why": "gerekçe (>=10 karakter)", "alternatives_considered": ["alternatif"]}
  ],
  "paid_calls": [
    {"provider": "gemini-interactions", "operation": "tts", "basis": "abonelik kotası/ücretsiz", "estimated_cost": "0", "max_calls": 2}
  ]
}
```
Sağlayıcılar: gemini-interactions, elevenlabs, openai, replicate, fal. Her çağrı `cost_ledger.jsonl` içine sayılır; `max_calls` dolunca durur.

## claims.json (`needs_claims:true` ise)
`[{"text":"iddia","sources":[{"url":"https://a.com/.."},{"url":"https://b.com/.."}]}]` — en az 2 farklı site; doğrulanamayan iddia `"status":"excluded"` olur ve metne girmez.

## Render öncesi
Ses varsa `audio/voice_report.json` içinde `noise_gate_passed:true`.

## Teslim öncesi
- `python tools/production_gate.py <proje> --video <mp4> --html <scene.html>` → `critic/production_gate_pass.json` (videonun sha256'sını içerir).
- `04_independent_critic.json` içinde `video_sha256` bu videoyla eşleşmeli; video değişirse yeniden denetlenir.
- `delivery_report.json` içinde `unverified: []` alanı (doğrulanamayanlar; yoksa boş liste).

Not: Kapı yalnızca proje klasörü (`.../Projects/<proje>`) içinde çalışan komutlara uygulanır. Kapı yalnızca kaydın varlığını ve tutarlılığını denetler; sesin doğallığı veya tasarım zevki kodla ölçülemez, bunlar `unverified` alanında dürüstçe yazılır.

## Öğrenme seçimi (kural 4 ve 8)
Aktif öğrenme indeksi varsa mevcut plan.json içinde learning_context, tools[] stage ve learning_selection doğrulanır. tools/learning.cjs plan --file <plan.json> seçimi üretir; resolve ile ilgili parça yüklenir. Boş indeks mevcut akışı değiştirmez. Yöntem ve bilgi erişim kaydı senaryo öncesi araştırma/metin, render öncesi üretim ve teslim öncesi tüm ilgili parçalar için doğrulanır. Sonraki bağımsız aşamadaki çelişki önceki aşamayı durdurmaz. Yeni onay penceresi yok. [Öğrenme akışı](../knowledge/LEARNING.md). Seçim ve hash kontrolü gerçek yaratıcı kaliteyi veya aracın fiilen kullanıldığını tek başına kanıtlamaz.
