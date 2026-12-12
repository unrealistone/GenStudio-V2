"use strict";
// An interpreter can run arbitrary code. A reviewed and content-pinned
// read-only contract proves that its working directory is not a write
// destination. Unknown or modified scripts keep the conservative guard.
function createScriptVerifier({root,policy,fs,path,crypto,platform,environment={}}){
  const entries=Array.isArray(policy.readOnlyScripts)?policy.readOnlyScripts:[];
  const equal=(a,b)=>platform==="win32"?a.toLowerCase()===b.toLowerCase():a===b;
  const native=p=>platform==="win32"?p.replace(/^\/([a-z])\//i,"$1:/"):p;
  const hash=bytes=>crypto.createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");
  return (interpreter,script)=>{
    if(typeof script!=="string"||!path.isAbsolute(native(script)))return false;
    if(Object.entries(environment).some(([k,v])=>k.toUpperCase()==="NODE_OPTIONS"&&String(v??"").trim()))return false;
    try{
      const realRoot=fs.realpathSync(root),actual=fs.realpathSync(native(script));
      for(const entry of entries){
        if(entry?.interpreter!==interpreter||typeof entry.path!=="string"||
          !/^[a-z0-9_.-]+(?:\/[a-z0-9_.-]+)*$/i.test(entry.path)||
          entry.path.split("/").some(x=>x==="."||x==="..")||
          !/^[a-f0-9]{40}$/.test(entry.gitBlob??""))continue;
        // No trust in filenames or aliases that resolve outside the repo.
        if(!equal(actual,path.resolve(realRoot,entry.path)))continue;
        const stat=fs.statSync(actual);
        if(!stat.isFile()||stat.size>262144)return false;
        const bytes=fs.readFileSync(actual);
        if(hash(bytes)===entry.gitBlob)return true;
        // Windows checkout line endings can differ from committed bytes.
        return hash(Buffer.from(bytes.toString("utf8").replace(/\r\n/g,"\n"),"utf8"))===entry.gitBlob;
      }
    }catch{}
    return false;
  };
}
module.exports={createScriptVerifier};
