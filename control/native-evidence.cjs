"use strict";
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const {spawnSync}=require("node:child_process");
const SHELLS=new Set(["Bash","PowerShell","exec_command","shell_command","run_command","Shell"]);
const VIDEO=/\.(?:mp4|mov|mkv|webm)$/i;
const cmdOf=e=>String(e.tool_input?.CommandLine??e.tool_input?.command??"");
function outcomeSucceeded(e,platform){
  if(e.hook_event_name!=="PostToolUse"||e.error||e.is_error||e.success===false)return false;
  const r=e.tool_response??e.tool_output;
  if(r&&typeof r==="object"&&(r.isError||r.error||r.interrupted||r.success===false||r.backgroundTaskId||r.process_id||r.session_id))return false;
  const code=r&&typeof r==="object"?(r.exit_code??r.exitCode??r.returncode):undefined;
  if(code!==undefined)return Number.isInteger(code)&&code===0;
  if(platform==="kimi")return r!==undefined; // success-only native event
  if(platform==="claude")return r!==undefined&&r!==null&&(!SHELLS.has(e.tool_name)||(typeof r==="object"&&r.interrupted===false));
  if(SHELLS.has(e.tool_name)){
    if(typeof r!=="string")return false;
    if(platform==="antigravity")return /^\s*Command exited with code 0\./i.test(r);
    if(platform==="codex")return /^(?:Chunk ID:[^\n]*\r?\n)?(?:Wall time:[^\n]*\r?\n)?Process exited with code 0(?:\r?\n|$)/i.test(r);
    return false;
  }
  return r!==undefined&&r!==null&&r!=="";
}
function renderAttempt(e){
  if(!SHELLS.has(e.tool_name))return false;
  const cmd=cmdOf(e);
  return /\b(?:render_webcodecs|render_webgl|render_scene)\b/i.test(cmd)&&!/\bstills\b/i.test(cmd)||/\b(?:hyperframes|plugin-cli\.mjs|remotion)\b[^|;&\n]*\srender\b/i.test(cmd)||/\bffmpeg\b[^|;&\n]*\.(?:mp4|mov|mkv|webm)["']?\s*(?:$|[|;&\n])/i.test(cmd);
}
function videoPaths(text,cwd){
  if(typeof text!=="string")return [];
  const tokens=[...text.matchAll(/"([^"\r\n]+\.(?:mp4|mov|mkv|webm))"|'([^'\r\n]+\.(?:mp4|mov|mkv|webm))'|(?:file:\/\/\/)?((?:[A-Za-z]:[\\/]|\/)[^\r\n"<>`|;]*?\.(?:mp4|mov|mkv|webm))(?=[\s)\]"'`]|$)|([^\s"'`<>|;&()]+\.(?:mp4|mov|mkv|webm))(?=[\s)\]"'`]|$)/gi)];
  return [...new Set(tokens.map(m=>m[1]??m[2]??m[3]??m[4]).map(p=>{
    try{if(p.includes("%"))p=decodeURIComponent(p)}catch{}
    if(process.platform==="win32"&&/^\/[a-z]\//i.test(p))p=p[1]+":"+p.slice(2);
    return path.resolve(cwd||".",p);
  }).filter(p=>VIDEO.test(p)))];
}
function projectRoot(file){
  const abs=path.resolve(file),parts=abs.split(path.sep);
  const i=parts.findIndex(x=>/^(?:GenStudio )?Projects$/i.test(x));
  return i>=0&&i+1<parts.length?parts.slice(0,i+2).join(path.sep)||path.sep:null;
}
function noteAttempt(active,e){
  if(!active||!renderAttempt(e))return active;
  const cwd=e.tool_input?.cwd??e.tool_input?.workdir??e.tool_input?.WorkingDirectory??e.cwd;
  const paths=videoPaths(cmdOf(e),cwd);
  const candidate=paths.at(-1);
  const ev={...active.evidence,videoProduced:true,videoVerified:false};
  if(candidate)ev.candidates=[...new Set([...(ev.candidates??[]),candidate])];
  return {...active,evidence:ev,unmet:undefined};
}
function readJSON(p){return JSON.parse(fs.readFileSync(p,"utf8").replace(/^\uFEFF/,""));}
function sha256(p){const h=crypto.createHash("sha256"),fd=fs.openSync(p,"r"),b=Buffer.allocUnsafe(1024*1024);try{let n;while((n=fs.readSync(fd,b,0,b.length,null))>0)h.update(b.subarray(0,n));return h.digest("hex")}finally{fs.closeSync(fd)}}
function auditFile(file,{probe=spawnSync}={}){
  const issues=[];
  try{
    if(!fs.statSync(file).isFile()||fs.statSync(file).size===0)return ["Video dosyası boş veya geçersiz: "+file];
    const run=probe("ffprobe",["-v","error","-show_streams","-show_format","-of","json",file],{encoding:"utf8",timeout:4000,windowsHide:true,maxBuffer:1024*1024});
    if(run.error||run.status!==0)return ["Gerçek video FFprobe ile doğrulanamadı: "+file];
    const meta=JSON.parse(run.stdout);const streams=Array.isArray(meta.streams)?meta.streams:[];
    if(!streams.some(s=>s.codec_type==="video"&&s.width>0&&s.height>0)||!(Number(meta.format?.duration)>0))issues.push("Geçerli görüntü akışı veya süre yok: "+file);
    const root=projectRoot(file);
    if(root){
      const hash=sha256(file);
      const gate=readJSON(path.join(root,"critic","production_gate_pass.json"));
      if(gate.passed!==true||gate.video_sha256!==hash)issues.push("Üretim denetimi bu video sürümüne ait değil.");
      // Current jobs enforce their production inputs and actual technical
      // output in the producer. Do not demand a separate end reviewer.
      let job=null;try{job=readJSON(path.join(root,"job.json"));}catch{}
      if(job?.workflow!==2){
        const critic=readJSON(path.join(root,"04_independent_critic.json"));
        if(String(critic.verdict).toUpperCase()!=="PASS"||critic.video_sha256!==hash||!critic.reviewer_agent||!critic.author_agent||critic.reviewer_agent===critic.author_agent)issues.push("Bağımsız inceleme geçersiz veya eski.");
      }
      const rep=readJSON(path.join(root,"delivery_report.json"));
      if(!Array.isArray(rep.unverified)||(job?.workflow!==2&&rep.unverified.length))issues.push("Teslim raporunda doğrulanmamış adımlar var.");
      if(!fs.existsSync(path.join(root,"PROJECT.md")))issues.push("Proje devamlılık kaydı PROJECT.md yok.");
    }
  }catch(e){issues.push("Teslim denetimi tamamlanamadı: "+String(e.message).slice(0,250));}
  return issues;
}
function completionIssues(active,msg,cwd){
  const ev=active?.evidence;
  if(!ev?.videoProduced)return [];
  const candidates=(ev.candidates??[]).filter(p=>typeof p==="string"&&VIDEO.test(p));
  const explicit=videoPaths(msg,cwd).filter(p=>candidates.includes(p)||projectRoot(p)&&candidates.some(c=>projectRoot(c)===projectRoot(p)));
  let files=explicit.length?explicit:[];
  if(!files.length){
    const roots=[...new Set(candidates.map(projectRoot).filter(Boolean))];
    for(const root of roots){try{const g=readJSON(path.join(root,"critic","production_gate_pass.json"));if(typeof g.video==="string"&&projectRoot(g.video)===root)files.push(g.video)}catch{}}
    if(!files.length&&candidates.length)files=[candidates.at(-1)];
  }
  if(!files.length)return ["Nihai video yolu doğrulanamadı; gerçek çıktı dosyasını belirle ve kontrol et."];
  if(files.length>4)return ["Nihai çıktı listesi belirsiz; teslim edilecek dosyaları açıkça belirt."];
  return [...new Set(files.flatMap(p=>auditFile(p)))];
}
function stopOutput(platform,reason,retry){
  if(platform==="antigravity")return retry?{decision:"continue",reason}:{};
  if(platform==="kimi")return retry?{hookSpecificOutput:{permissionDecision:"deny",permissionDecisionReason:reason}}:{};
  return retry?{decision:"block",reason}:{systemMessage:reason};
}
module.exports={outcomeSucceeded,renderAttempt,noteAttempt,videoPaths,projectRoot,auditFile,completionIssues,stopOutput};
