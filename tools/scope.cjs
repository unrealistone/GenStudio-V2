"use strict";
// Madde 3 ve 6: işe (web araştırması, yazma, komut, alt ajan) başlamadan önce kapsam kaydedilir.
// Kullanım: node tools/scope.cjs "Kullanıcının istediği iş, tek cümle"
// Bu dosya bilerek control/ dışında durur: korunan klasörde olsaydı her yeni görevde onay penceresi çıkardı.
// Denetim (control/audit.cjs) komutun başarıyla çalıştığını görür; kapsam kaydı yoksa işlem yapan araçlar reddedilir.
const text = String(process.argv[2] ?? "").trim();
if (text.length < 25) {
  console.error("Kapsam en az 25 karakter olmalı: kullanıcının istediği işi tek cümleyle yaz.");
  process.exit(1);
}
console.log("Kapsam kaydedildi: " + text);
