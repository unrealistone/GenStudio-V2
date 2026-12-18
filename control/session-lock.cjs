"use strict";
// Native hooks are separate processes and can overlap. Serialize the state
// transaction so parallel tools cannot consume the same one-call approval
// or replace each other's evidence. No network or model call is involved.
const fs=require("node:fs");
const sleep=ms=>Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,ms);
function acquire(file,{timeout=8000}={}){
  const until=Date.now()+timeout;
  for(;;){
    let fd;
    try{
      fd=fs.openSync(file,"wx",0o600);
      fs.writeFileSync(fd,String(process.pid));
      fs.closeSync(fd);
      return ()=>{try{if(fs.readFileSync(file,"utf8")===String(process.pid))fs.unlinkSync(file);}catch{}};
    }catch(e){
      if(fd!==undefined){try{fs.closeSync(fd)}catch{};try{fs.unlinkSync(file)}catch{};throw e;}
      if(e.code!=="EEXIST")throw e;
      try{
        const stat=fs.statSync(file),pid=Number(fs.readFileSync(file,"utf8"));
        if(Date.now()-stat.mtimeMs>30000&&(!Number.isSafeInteger(pid)||pid<=0)){try{fs.unlinkSync(file)}catch{};continue;}
        if(Date.now()-stat.mtimeMs>1000&&Number.isSafeInteger(pid)&&pid>0){
          try{process.kill(pid,0)}catch(e){if(e.code==="ESRCH"){try{fs.unlinkSync(file)}catch{};continue;}}
        }
      }catch(e){if(e.code==="ENOENT")continue;throw e;}
      if(Date.now()>=until)throw Error("Oturum denetimi başka işlemde; aynı yetkiyle tekrar dene.");
      sleep(20);
    }
  }
}
module.exports={acquire};
