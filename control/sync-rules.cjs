const fs = require("node:fs");
const path = require("node:path");
const { checkSummary } = require("./reminder.cjs");
const root = path.resolve(__dirname,"..");
const intro = "# GenStudio\n\nOturum başında aşağıdaki ortak kurallar otomatik olarak geçerlidir. Başlatma izni verilmeden araştırma veya üretim işlemi yapma. Kuralları okumak izin değildir. Yetki denetiminin çalışmadığı bir ortamı doğrulanmış sayma.\n\nVideo projelerinde, kullanıcının belirttiği Google Drive proje klasörünü doğrudan çalışma dizini olarak kullan. İşe başlama yetkisi verildikten sonra projects/README.md talimatlarını ve varsa proje klasöründeki PROJECT.md dosyasını oku. İş tamamlanınca proje durumunu aynı klasörde kaydet; yeni işe başlama izni taşınmaz. Klasör erişilemiyorsa başka yerde yeni kopya açıp eşitlendiğini iddia etme.\n\nYetkili işte ihtiyaca göre kurulu yetenekleri değerlendir; `node tools/capabilities.cjs --query \"işin konusu\"` isteğe bağlı yardımcıdır, ayrıca araç izni vermez veya gerektirmez; ilgili skill ve repo talimatını oku, gerçek aracı küçük bir denemeyle doğrula ve kullan. Yeni kurulan aracın konumunu mevcut görev planına ekle, envanteri `--path` ile tazele. Uygun kurulu çözümü sebepsiz yeniden yazma. Kullanılamıyorsa somut engeli bildir, kendi yöntemine sessizce geçme. Teslimden önce araç çağrısı, çıktı ve kaliteyi doğrula. Video yönlendiricisi bu genel keşfi değiştirmez. Kullanıcının belirttiği yerel proje klasörünü platformun çalışma alanına eklemesini iste yalnız gerekiyorsa; sandbox dışı yerel erişim web araştırması değildir. Platform onayını atlama. Alt ajan görevi ana görevle sınırlıdır; alt ajan kendisine -go üretemez. Alt görev verirken kapsamı ve RULES.md'nin tüm 10 maddesinin devredilen işte bağlayıcı olduğunu açıkça aktar; alt ajan tam kuralları kontrol ederek çalışır. Kurallar yüklenmediyse yalnız etkilenen adımı bildir.\n\n";
const norm = s => s.replace(/\r\n/g,"\n");
const expected = intro + norm(fs.readFileSync(path.join(root,"RULES.md"),"utf8")).trimEnd() + "\n";
const target = path.join(root,"AGENTS.md");
if(process.argv.includes("--write")) {
  fs.writeFileSync(target,expected,"utf8");
} else if(norm(fs.readFileSync(target,"utf8"))!==expected) {
  console.error("GenStudio: AGENTS.md ortak kurallarla eşleşmiyor.");
  process.exitCode=1;
} else {
  console.log("GenStudio: ortak kurallar eşleşiyor.");
}

// A hash never gets refreshed automatically: the maintainer must review the summary.
try {
  checkSummary(fs.readFileSync(path.join(root,"RULES.md"),"utf8"),fs.readFileSync(path.join(__dirname,"rule-summary.md"),"utf8"),require("./policy.json"));
  console.log("GenStudio: kural özeti güncel, bayt sınırı uygun.");
} catch(e) {
  console.error("GenStudio: "+e.message);
  process.exitCode=1;
}
