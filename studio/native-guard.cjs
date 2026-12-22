"use strict";
// Thin additional host guard; no authorization state, context injection or input rewrite.
// The platform's own permission system remains authoritative.
const path=require("node:path");
const fs=require("node:fs");
const ROOT=path.resolve(__dirname,"..");
function check(tool,input={},cwd=ROOT){
 const name=String(tool??"").toLowerCase();
 const protectedPath=value=>{
  if(typeof value!=="string")return false;
  const p=path.resolve(cwd,value).replace(/\\/g,"/").toLowerCase();
  const root=ROOT.replace(/\\/g,"/").toLowerCase();
  return /(?:^|\/)(?:\.git|\.genstudio|\.receipts|\.decisions|ai brain)(?:\/|$)/i.test(p)
   || p.startsWith(root+"/")&&/^(?:control\/|studio\/|tools\/|managed\/|brands\/|\.agents\/|\.claude\/|\.codex\/|rules\.md$|agents\.md$|claude\.md$|\.mcp\.json$)/i.test(p.slice(root.length+1))
   || /(?:^|\/)(?:job\.json|roadmap\.lock\.json|workshop\.json)$/i.test(p);
 };
 if(/^(?:write|edit|multiedit|write_to_file|replace_file_content|multi_replace_file_content|apply_patch|create_file)$/.test(name)){
  const paths=[input.file_path,input.path,input.TargetFile,input.target_file,input.file].filter(Boolean);
  if(paths.some(protectedPath))return "GenStudio kayıtları ve korunan altyapı doğrudan yazılmaz. Üretim için genstudio_workshop.write_artifact kullan.";
  const patch=String(input.patch??input.input??"");
  for(const m of patch.matchAll(/^\*\*\* (?:Add|Update|Delete|Move to)(?: File)?: (.+)$/gm))if(protectedPath(m[1].trim()))return "Korunan GenStudio dosyası.";
 }
 if(/^(?:bash|powershell|shell|exec_command|run_command|terminal)$/.test(name)){
  const cmd=String(input.command??input.CommandLine??input.cmd??"");
  if(/\b(?:modal_bridge|production_run|artifacts|creative_work|work_units)\.py\b/i.test(cmd)&&/\b(?:execute|prepare|voice|assemble|finish|run|python|py)\b/i.test(cmd))return "Üretim girişini doğrudan çağırma; genstudio_workshop kullan.";
  if(/\b(?:git\s+push\s+(?:.*\s)?(?:--force(?:-with-lease)?|-f)|modal\s+(?:run|deploy))\b/i.test(cmd))return "Otomatik bulut üretimi veya force push yok.";
 }
 return null;
}
if(require.main===module){
 const platform=process.argv[2],raw=fs.readFileSync(0,"utf8");let reason;
 try{
  const r=JSON.parse(raw||"{}");
  reason=check(r.tool_name??r.toolCall?.name,r.tool_input??r.toolCall?.args,r.cwd);
 }catch{reason="GenStudio kanca girdisi okunamadı.";}
 if(platform==="antigravity"){console.log(JSON.stringify(reason?{decision:"deny",reason}:{decision:"allow"}));}
 else if(reason){console.error(reason);process.exitCode=2;}
 else console.log("{}");
}
module.exports={check};
