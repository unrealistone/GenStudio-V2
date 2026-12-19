"use strict";
// Only real task text authorizes a durable note effect. No extra command.
// The verified existing vault is resolved by the host, never by an agent.
function intent(text){
  const s=String(text??"").replace(/```[\s\S]*?(?:```|$)|`[^`\n]*`|"[^"\n]*"|“[^”\n]*”/gu," ").replace(/^\s*>[^\n]*/gm," ")
    .toLocaleLowerCase("tr").replace(/ı/g,"i").normalize("NFKD").replace(/\p{M}/gu,"");
  const vault=/\b(?:ai\s+(?:second\s+)?brain|obsidian)(?:['’]?[a-z]+)?\b/;
  if(!vault.test(s)||/\b(?:kaydetme|yazma|ekleme|guncelleme|degistirme|silme|istemiyorum|yapma|izin yok|sadece oku)\b/.test(s))return false;
  return s.split(/[.!?\n]+/).some(line=>vault.test(line)&&/\b(?:kaydet(?:in|elim|meni|men gerekiyor)?|not et|not olarak ekle|notu guncelle|notunu guncelle|wikiye yaz|wikiye ekle|kasaya yaz|kasaya ekle|save|update|record|add)\b/.test(line));
}
function allows(active,event,targets,p){
  if(!active?.brainRoot||active.learningMode==="review"||active.turnMode==="review"||active.turnMode==="conversation"||!intent(active.request?.text)||event.delegated||event.agent_id&&Object.hasOwn(active.children??{},event.agent_id))return false;
  const fold=process.platform==="win32";
  const roots=targets.paths(active.brainRoot,undefined,fold);
  const files=targets.paths(p,undefined,fold);
  if(!roots.length||!files.length)return false;
  const inside=(file,root)=>{
    const prefix=root+"/wiki/";
    if(!file.startsWith(prefix))return false;
    const rel=file.slice(prefix.length);
    return /\.md$/i.test(rel)&&!rel.split("/").some(part=>!part||part.startsWith(".")||/^(?:agents|claude|rules|dizin)\.md$/i.test(part));
  };
  return files.every(file=>roots.some(root=>inside(file,root)));
}
module.exports={intent,allows};
