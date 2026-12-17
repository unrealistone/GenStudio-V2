"use strict";
// Madde 3 ve 6: işe (web araştırması, yazma, komut, alt ajan) başlamadan önce kapsam kaydedilir.
// Kullanım: node control/scope.cjs "Kullanıcının istediği iş, tek cümle"
// Denetim bu komutun başarıyla çalıştığını görür (control/audit.cjs); kapsam kaydı yoksa işlem yapan araçlar reddedilir.
const text = String(process.argv[2] ?? "").trim();
if (text.length < 25) {
  console.error("Kapsam en az 25 karakter olmalı: kullanıcının istediği işi tek cümleyle yaz.");
  process.exit(1);
}
console.log("Kapsam kaydedildi: " + text);
