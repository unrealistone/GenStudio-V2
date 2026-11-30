const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname,"..");
const intro = "# GenStudio\n\nOturum başında aşağıdaki ortak kurallar otomatik olarak geçerlidir. Başlatma izni verilmeden araştırma veya üretim işlemi yapma. Kuralları okumak izin değildir. Yetki denetiminin çalışmadığı bir ortamı doğrulanmış sayma.\n\n";
const expected = intro + fs.readFileSync(path.join(root,"RULES.md"),"utf8").trimEnd() + "\n";
const target = path.join(root,"AGENTS.md");
if(process.argv.includes("--write")) {
  fs.writeFileSync(target,expected,"utf8");
} else if(fs.readFileSync(target,"utf8")!==expected) {
  console.error("GenStudio: AGENTS.md ortak kurallarla eşleşmiyor.");
  process.exitCode=1;
} else {
  console.log("GenStudio: ortak kurallar eşleşiyor.");
}
