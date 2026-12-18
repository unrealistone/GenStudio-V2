"use strict";
const slash=s=>String(s??"").replace(/\\/g,"/").replace(/^\/([a-z])\//i,"$1:/");
function absolute(s){return /^(?:[a-z]:\/|\/)/i.test(slash(s))}
function normalize(p,foldCase=true){
  const s=slash(p),drive=/^[a-z]:\//i.exec(s),unc=s.startsWith("//"),prefix=drive?(foldCase?drive[0].toLowerCase():drive[0]):unc?"//":s.startsWith("/")?"/":"";
  const body=s.slice(prefix.length),out=[];
  for(const item of body.split("/")){
    if(!item||item===".")continue;
    if(item===".."){if(out.length&&out[out.length-1]!=="..")out.pop();else if(!prefix)out.push(item);else return null}
    else out.push(foldCase?item.toLowerCase():item);
  }
  return prefix+out.join("/");
}
const inside=(p,r)=>!!r&&(p===r||p.startsWith(r.endsWith("/")?r:r+"/"));
// repoGrant: the user approved the task-scoped "repo editing" grant (tool-policy.cjs GRANT_REASON).
// It covers every path INSIDE the repo. The AI Brain vault, home/agent configuration and session state
// (all outside the repo) keep their own approval.
function makeTargets({root="",cwd="",home="",brain="",canonical,learningReview=false,repoGrant=false}={}){
  const repo=normalize(root),session=repo?.replace(/\/\.claude\/worktrees\/[^/]+$/,"");
  const h=normalize(home),vault=normalize(brain);
  const roots=[repo,session].filter(Boolean);
  function paths(p,at=cwd,foldCase=true){
    if(typeof p!=="string"||!p.trim())return [];
    let v=slash(p.trim());
    if(v.startsWith("~/")&&h)v=h+v.slice(1);
    // No speculative expansion of unknown environment variables/globs.
    if(/[\x00\r\n$*?[\]]/.test(v)||/@ENV:/i.test(v))return [];
    if(!absolute(v)){
      if(!at&&!repo)return [];
      v=slash(at||root)+"/"+v;
    }
    const n=normalize(v,foldCase);
    if(!n)return [];
    let real=null;try{real=canonical?normalize(canonical(v),foldCase):null}catch{}
    return [...new Set([n,real].filter(Boolean))];
  }
  function relativeRepo(p){
    for(const r of roots){
      if(!inside(p,r))continue;
      let rel=p.slice(r.length).replace(/^\//,"");
      // Worktree is its own repo. Keep actual container metadata protected.
      rel=rel.replace(/^\.claude\/worktrees\/[a-z0-9_-][a-z0-9_.-]*\//i,"");
      return rel;
    }
    return null;
  }
  function protectedPath(p,at){
    return paths(p,at).some(v=>{
      const rel=relativeRepo(v),a=v.split("/").filter(Boolean);
      // Task-scoped repo grant: everything INSIDE the repo (rule files, hook config, CI, control/) is covered.
      // The repo root itself and everything outside the repo (home configs, session state) stay protected.
      // A repo grant never grants direct modification of Git internals or session state.
      if(rel&&/(?:^|\/)(?:\.git|\.genstudio)(?:\/|$)/.test(rel))return true;
      if(repoGrant&&rel)return false;
      if(rel==="tools/cost_guard.py")return true;
      // Actual agent configuration, git metadata and named instruction files
      // remain protected even when outside GenStudio.
      const unwrapped=v.replace(/\/\.claude\/worktrees\/[a-z0-9_-][a-z0-9_.-]*\//gi,"/");
      const seg=unwrapped.split("/");
      if(seg.some(x=>["rules.md","agents.md","claude.md",".git",".claude",".claude.json",".mcp.json",".codex",".genstudio"].includes(x)))return true;
      if(/(?:^|\/)\.agents\/(?:hooks\.json|mcp_config\.json|rules)(?:\/|$)/.test(unwrapped))return true;
      if(/(?:^|\/)\.gemini\/(?:config|antigravity(?:-cli|-ide)?\/(?:settings\.json|config|skills|rules|hooks\.json))(?:\/|$)/.test(unwrapped)||/(?:^|\/)\.kimi-code\/(?:config\.toml|mcp\.json|skills)(?:\/|$)/.test(unwrapped))return true;
      if(h&&inside(v,h+"/.config")&&/(?:^|\/)(?:claude|codex|antigravity|kimi)(?:\/|$)/.test(v))return true;
      return (!repoGrant&&(rel==="control"||rel?.startsWith("control/")===true))||rel===".github"||rel?.startsWith(".github/")===true; // CI/workflow definitions run with repo secrets
    })
  }
  function persistentPath(p,at){
    return paths(p,at).some(v=>{
      if(vault&&inside(v,vault))return true;
      const r=relativeRepo(v);
      if(repoGrant&&r)return false; // repo knowledge/skills/brands are inside the task's repo grant
      if(/(?:^|\/)ai brain(?:\/|$)/.test(v)||/(?:^|\/)\.agents\/skills(?:\/|$)/.test(v))return true;
      return r!==null&&(/^(?:brands|playbooks|knowledge|wiki|memory|memories|learning|learned)(?:\/|$)/.test(r)||(learningReview&&/^(?:tools|engine)(?:\/|$)/.test(r)));
    })
  }
  const internal=p=>paths(p).some(v=>/(?:^|\/)(?:\.git|\.genstudio)(?:\/|$)/.test(v));
  return {
    paths,internal,
    protected:protectedPath,
    persistent:persistentPath,
    isRoot:p=>paths(p).some(v=>roots.includes(v)),
    inControl:p=>paths(p).some(v=>{const r=relativeRepo(v);return r==="control"||r?.startsWith("control/")===true}),
    inRepo:p=>paths(p).some(v=>relativeRepo(v)!==null)
  };
}
// Ordinary file creation is an implementation effect, not a destructive
// repository topology change. Sensitive paths remain separately protected.
function normalRepoAddition(p,targets){
  return !!targets && targets.paths(p).length>0 && targets.inRepo(p) &&
    !targets.isRoot(p) && !targets.protected(p) && !targets.persistent(p);
}
module.exports={makeTargets,normalize,normalRepoAddition};
