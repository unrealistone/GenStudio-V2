"use strict";
function sessionRoot(root,fs,path,windows=false){
  const real=p=>{try{return fs.realpathSync(p)}catch{return path.resolve(p)}};
  let result=real(root).replace(/[\\/]\.claude[\\/]worktrees[\\/][^\\/]+$/i,"");
  try{
    const marker=path.join(root,".git");
    if(fs.statSync(marker).isFile()){
      const line=fs.readFileSync(marker,"utf8").trim();
      const m=/^gitdir:\s*(.+)$/i.exec(line);
      if(m){
        const gitdir=path.resolve(root,m[1]);
        const rel=fs.readFileSync(path.join(gitdir,"commondir"),"utf8").trim();
        if(rel){
          const common=real(path.resolve(gitdir,rel));
          if(path.basename(common).toLowerCase()===".git"&&fs.statSync(common).isDirectory())result=path.dirname(common);
        }
      }
    }
  }catch{}
  return windows?result.replace(/\\/g,"/").toLowerCase():result;
}
module.exports={sessionRoot};
