# Managed GenStudio

Mevcut abonelik üzerinden izole Codex App Server kullanabilen isteğe bağlı yürütme ortamı. Native oturumların üretim yetenekleri korunur. Claude, Kimi ve Antigravity CLI karar adaptörleri deneysel olarak mevcuttur.

`npm run managed` ile aç, isteğini normal dilde yaz. Sistem aynı dinamik HTML formunu oluşturur. Formu doldurup onay metnini aynı yürütücüye gönder. Onay, görevin kapsamını ve ücret sınırını belirler. İzole model `gs_begin` ile gerçek bağlamı ve operatör kataloğunu alır, ardından `gs_plan` ile uzmanlık yol haritasını kilitler. Üretim bundan sonra mevcut `gs_compose` ve `gs_operate` üzerinden yürür.

`--source` mevcut seslendirme metni veya video klibini seçer. `--agent` ile yerel deneysel karar adaptörü, `GENSTUDIO_CODEX_BIN` ile Codex CLI sürümü seçilebilir. İzole Codex bağlantısı desteklenen App Server sürümünün gerçek izolasyon doğrulamasını gerektirir.

Yerel HTML formu istemciler arasında ortak bir onay sözleşmesi sağlar. Native sohbetlerde aynı formun doğrudan platforma gönderimi mevcut arayüzün yeteneklerine bağlıdır. Normal bulut sohbeti izole çalışma ortamıyla eşdeğer kabul edilmemelidir.


## Kullanıcı onayları
Form doğrudan sohbet içinde gösterilir; `Onaylıyorum` veya alan adı/değer satırları ve son satırda `Onaylıyorum` kabul edilir. Form onayı yalnız planlama açar. Yürütücü planı kullanıcıya sunar ve yalnız ikinci, gerçek kullanıcı onayı sonrası üretim kilidini oluşturur. Plan değişikliği de tekrar onaya sunulur. Yerel HTML form, yalnız eski entegrasyonların isteğe bağlı uyumluluk yoludur.
