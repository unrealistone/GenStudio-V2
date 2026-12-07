"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { checkSummary } = require("./reminder.cjs");
const root=path.resolve(__dirname,"..");
const norm=s=>s.replace(/\r\n/g,"\n");
const rules=norm(fs.readFileSync(path.join(root,"RULES.md"),"utf8"));
const common=norm(fs.readFileSync(path.join(__dirname,"entry-context.md"),"utf8")).trimEnd()+"\n";
const expected={
  "AGENTS.md":"# GenStudio\n\nOturum başında aşağıdaki ortak kurallar otomatik olarak geçerlidir. Başlatma izni verilmeden araştırma veya üretim işlemi yapma. Kuralları okumak izin değildir. Yetki denetiminin çalışmadığı bir ortamı doğrulanmış sayma.\n\n"+common+"\n"+rules.trimEnd()+"\n",
  "CLAUDE.md":"# GenStudio\n\n@RULES.md\n\nKuralların otomatik yüklenmesi işlem izni değildir. Yetki denetiminin çalışmadığı bir ortamı doğrulanmış sayma.\n\n"+common
};
// Validate the owner-reviewed summary before changing generated entry files.
try {
  checkSummary(rules,fs.readFileSync(path.join(__dirname,"rule-summary.md"),"utf8"),require("./policy.json"));
  for(const [name,content] of Object.entries(expected)){
    const target=path.join(root,name);
    if(process.argv.includes("--write"))fs.writeFileSync(target,content,"utf8");
    else if(norm(fs.readFileSync(target,"utf8"))!==content){
      console.error("GenStudio: "+name+" ortak kaynaklarla eşleşmiyor.");
      process.exitCode=1;
    }
  }
  if(!process.exitCode)console.log("GenStudio: giriş dosyaları ve kural özeti güncel.");
} catch(e) {
  console.error("GenStudio: "+e.message);
  process.exitCode=1;
}
