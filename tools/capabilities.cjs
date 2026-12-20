"use strict";
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const ROOT=path.resolve(__dirname,"..");
const clean=(s,n=240)=>String(s??"").replace(/[\x00-\x1f\x7f]/g," ").replace(/\s+/g," ").trim().slice(0,n);
function metadata(text,fallback){
  const fm=/^---\s*\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  const name=clean(fm?.[1]?.match(/^name:\s*(.+)$/m)?.[1]?.replace(/^['"]|['"]$/g,"")??fallback,100);
  const desc=fm?.[1]?.match(/^description:\s*(.*(?:\r?\n[ \t]+[^\r\n]*)*)/m)?.[1]??"";
  return {name,description:clean(desc.replace(/^[>|][-+]?\s*/,""),320)};
}
function scan({root=ROOT,home=os.homedir(),cwd=root,extraPaths=[],query="",env=process.env,io=fs}={}){
  const items=[],seen=new Set(),warnings=[];
  let truncated=false,visited=0;
  const exists=p=>{try{return io.existsSync(p)}catch{return false}};
  const entries=(p,filter=()=>true)=>{if(!exists(p))return [];try{
    const matches=io.readdirSync(p,{withFileTypes:true}).filter(filter).sort((a,b)=>a.name.localeCompare(b.name));
    if(matches.length>500)truncated=true;return matches.slice(0,500);
  }catch{warnings.push("Erişilemeyen konum: "+p);return []}};
  const read=p=>{try{if(io.statSync(p).size>262144)return "";return io.readFileSync(p,"utf8")}catch{return ""}};
  const add=(kind,name,entry,description="",source="local")=>{
    let key=entry;try{key=io.realpathSync(entry)}catch{}
    if(seen.has(kind+"\0"+key))return;
    if(items.length>=700){truncated=true;return;}
    seen.add(kind+"\0"+key);items.push({kind,name:clean(name,100),entry,description:clean(description,320),source,availability:"discovered_not_tested"});
  };
  const dirs=p=>entries(p).filter(e=>e.isDirectory()||e.isSymbolicLink()).map(e=>path.join(p,e.name));
  // A tool's own header says what it does; that text is what a task is matched against.
  const summary=(file,fallback)=>{
    const text=read(file).slice(0,4000).replace(/\r\n/g,"\n");
    let m;
    if(/\.md$/i.test(file)){const lines=text.replace(/^---[\s\S]*?\n---\n/,"").replace(/<!--[\s\S]*?(?:-->|$)/g,"").split("\n").map(x=>x.trim()).filter(Boolean);return clean(lines.slice(0,3).join(" ").replace(/^#+\s*/g,""),300)||fallback;}
    if((m=/^(?:#![^\n]*\n)?(?:\s*#[^\n]*\n)*?\s*(?:"""|\x27\x27\x27)([\s\S]*?)(?:"""|\x27\x27\x27)/.exec(text)))return clean(m[1],300)||fallback;
    const comments=text.split("\n").filter(l=>!/^#!/.test(l)&&!/^\s*["\x27]use strict["\x27];?\s*$/.test(l)).map(l=>l.trim()).filter(l=>l).slice(0,8);
    const lead=[];for(const l of comments){if(/^(?:\/\/|#|\*|\/\*)/.test(l))lead.push(l.replace(/^(?:\/\/+|#+|\/\*+|\*+\/?)\s*/,""));else break;}
    return clean(lead.join(" "),300)||fallback;
  };
  const isTest=n=>/(?:^test_|_test\.|-test\.|\.test\.)/i.test(n);
  function skills(p,source,depth=0){
    if(++visited>2000){truncated=true;return;}
    const skill=path.join(p,"SKILL.md");
    if(exists(skill)){const m=metadata(read(skill),path.basename(p));add("skill",m.name,skill,m.description,source);return;}
    if(depth<2)for(const d of dirs(p))skills(d,source,depth+1);
  }
  const skillRoots=new Map();
  for(const r of new Set([root,cwd,...extraPaths].filter(Boolean).map(p=>path.resolve(p)))){
    for(const rel of [".agents/skills",".agent/skills",".claude/skills","skills","tools/.runtime/motion-tools"]){
      skillRoots.set(path.join(r,rel),"workspace");
    }
  }
  for(const rel of [".claude/skills",".agents/skills",".gemini/config/skills",".gemini/antigravity/skills",".gemini/antigravity-cli/skills",".gemini/skills",".kimi-code/skills"]){
    skillRoots.set(path.join(home,rel),"personal");
  }
  for(const [p,source] of skillRoots)if(exists(p))skills(p,source);
  for(const p of extraPaths)if(exists(path.join(p,"SKILL.md")))skills(path.resolve(p),"explicit-install");
  for(const plugin of dirs(path.join(home,".gemini","config","plugins")))skills(path.join(plugin,"skills"),"installed-plugin");
  // Claude plugin registry: read only skill metadata from registered
  // installation directories; never read plugin secrets or settings.
  try{
    const installed=JSON.parse(read(path.join(home,".claude","plugins","installed_plugins.json")));
    for(const v of Object.values(installed.plugins??{}))for(const x of Array.isArray(v)?v:[]){
      if(typeof x.installPath==="string")skills(path.join(x.installPath,"skills"),"installed-plugin");
    }
  }catch{}
  for(const r of new Set([root,...extraPaths].filter(Boolean).map(p=>path.resolve(p)))){
    for(const e of entries(path.join(r,"tools")))if(e.isFile()&&/\.(?:py|mjs|cjs|js|ps1|sh)$/i.test(e.name)&&!["capabilities.cjs"].includes(e.name)&&!isTest(e.name))add("script",e.name,path.join(r,"tools",e.name),summary(path.join(r,"tools",e.name),"Existing project tool"),"workspace");
    for(const d of dirs(path.join(r,"engine"))){const files=entries(d).filter(e=>e.isFile()).map(e=>path.join(d,e.name));const readme=files.find(f=>/readme\.md$/i.test(f));add("engine",path.basename(d),d,(readme?summary(readme,""):"")||files.map(f=>summary(f,"")).find(Boolean)||"Existing project engine","workspace");}
    for(const d of dirs(path.join(r,"playbooks")))for(const e of entries(d))if(e.isFile()&&/\.md$/i.test(e.name))add("playbook",e.name,path.join(d,e.name),summary(path.join(d,e.name),"Existing specialist guide"),"workspace");
    for(const pkgRoot of [r,...dirs(path.join(r,"tools",".runtime"))]){
      try{const pkg=JSON.parse(read(path.join(pkgRoot,"package.json")));for(const name of Object.keys({...pkg.dependencies,...pkg.devDependencies})){
        const entry=path.join(pkgRoot,"node_modules",name,"package.json");if(exists(entry))add("package",name,entry,"Local Node dependency","workspace");
      }}catch{}
    }
  }
  // Configured MCP names only: do not connect, launch servers, print
  // commands, credentials, environment values, URLs or other config content.
  const mcpConfigs=[
    [path.join(home,".claude.json"),"user"],
    [path.join(home,".gemini","config","mcp_config.json"),"user"],
    ...[...new Set([root,cwd,...extraPaths])].flatMap(r=>[
      [path.join(r,".mcp.json"),"workspace"],
      [path.join(r,".agents","mcp_config.json"),"workspace"]
    ])
  ];
  for(const [file,source] of mcpConfigs){
    try{
      const config=JSON.parse(read(file));
      const maps=[config.mcpServers];
      if(file===path.join(home,".claude.json")){
        for(const r of [root,cwd,...extraPaths])maps.push(config.projects?.[r]?.mcpServers);
      }
      for(const m of maps)for(const name of Object.keys(m??{})){
        if(!/^[a-zA-Z0-9_.-]{1,128}$/.test(name))continue;
        const key="mcp\0"+file+"\0"+name;
        if(seen.has(key))continue;
        if(items.length>=700){truncated=true;continue;}
        seen.add(key);items.push({kind:"mcp-config",name,entry:file,description:"Configured server name only; use native MCP discovery to verify current connection and tool schemas",source,availability:"configured_not_connected"});
      }
    }catch{}
  }
  // Repositories beside GenStudio or explicitly supplied by the user.
  // Do not crawl the user's drives, unrelated projects or cloud accounts.
  const candidates=new Set([...dirs(path.dirname(root)),...dirs(path.join(root,"vendor")),...dirs(path.join(root,"external")),...dirs(path.join(root,".genstudio","upstream")),...dirs(path.join(cwd,"vendor")),...dirs(path.join(cwd,"external")),...dirs(path.join(cwd,"tools")),...extraPaths.map(p=>path.resolve(p))]);
  for(const d of candidates){if(d!==root&&exists(path.join(d,".git"))){add("repo",path.basename(d),d,"Local Git checkout","local-repo");skills(path.join(d,".agents","skills"),"local-repo");skills(path.join(d,".claude","skills"),"local-repo");skills(path.join(d,"skills"),"local-repo");if(exists(path.join(d,"SKILL.md")))skills(d,"local-repo");}}
  const pathValue=env.PATH??env.Path??env.path??"";
  const executableNames=["ffmpeg","ffprobe","python","python3","node","npm","npx","git","blender","manim","auto-editor","yt-dlp","scenedetect","magick","inkscape","rsvg-convert","claude","codex","agy","kimi","pandoc","sox","obs","krita","gimp","audacity","openscad","freecad","rhino","fusion","premiere","afterfx"];
  const windows=process.platform==="win32";
  const extensions=windows?[".exe",".cmd",".bat",""]:[""];
  const pathDirs=[...new Set(pathValue.split(path.delimiter).map(d=>d.replace(/^"|"$/g,"")).filter(d=>d&&path.isAbsolute(d)&&!/^(?:\\\\|\/\/)/.test(d)))].slice(0,150);
  for(const n of executableNames){let found=false;for(const d of pathDirs){for(const ext of extensions){const p=path.join(d,n+ext);if(exists(p)){add("binary",n,p,"On PATH; not executed","PATH");found=true;break}}if(found)break}}
  if(windows){
    for(const bdir of dirs("C:\\Program Files\\Blender Foundation")){
      const bp=path.join(bdir,"blender.exe");if(exists(bp))add("binary","blender",bp,"Standard Windows Blender installation","system");
    }
  }
  // A newly installed executable need not be added to the common binary
  // list. Search actual PATH entries by task/name, without executing them.
  // Skip network PATH roots and do not read executable contents.
  const qwords=clean(query,2000).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w=>w.length>=3&&!["go","the","and","ile","bir","için"].includes(w));
  if(qwords.length)for(const d of pathDirs){
    for(const e of entries(d,e=>e.isFile()||e.isSymbolicLink())){
      if(windows&&!/\.(?:exe|cmd|bat|com)$/i.test(e.name))continue;
      const n=e.name.replace(/\.(?:exe|cmd|bat|com)$/i,"");
      if(!qwords.some(w=>n.toLowerCase().includes(w)))continue;
      const p=path.join(d,e.name);
      if(!windows){try{if(!(io.statSync(p).mode&0o111))continue}catch{continue}}
      add("binary",n,p,"On PATH; not executed","PATH");
    }
  }
  items.sort((a,b)=>a.kind.localeCompare(b.kind)||a.name.localeCompare(b.name)||a.entry.localeCompare(b.entry));
  return {items,warnings,truncated};
}
function select(catalog,query="",limit=40){
  const words=clean(query,2000).toLocaleLowerCase("tr").split(/[^\p{L}\p{N}]+/u).filter(x=>x.length>=3&&!["go","the","and","ile","bir","için"].includes(x));
  const groups=[["marka","kimlik","logo","brand","identity","branding"],["görsel","resim","illüstrasyon","image","visual","illustration"],["kurgu","montaj","edit","editing","timeline","premiere"],["ses","seslendirme","audio","voice","tts","speech"],["altyazı","caption","subtitle"],["animasyon","hareket","motion","animation"],["harita","map","geography"],["modelleme","modeling","3d","cad"]];
  for(const group of groups)if(group.some(w=>words.some(q=>q.includes(w))))for(const w of group)if(!words.includes(w))words.push(w);
  const score=x=>{const n=x.name.toLocaleLowerCase("tr"),d=x.description.toLocaleLowerCase("tr");return words.reduce((s,w)=>s+(n.includes(w)?4:0)+(d.includes(w)?1:0),0)};
  const ranked=[...catalog.items].sort((a,b)=>score(b)-score(a)||(a.kind==="skill"?0:1)-(b.kind==="skill"?0:1)||a.name.localeCompare(b.name)||a.entry.localeCompare(b.entry));
  return {...catalog,total:ranked.length,items:ranked.slice(0,limit),omitted:Math.max(0,ranked.length-limit)};
}
function compact(catalog,query){
  const count=catalog.items.length;
  const matches=select(catalog,query,12).items.filter(x=>x.kind==="skill").slice(0,4).map(x=>x.name.replace(/[^a-z0-9_.-]/gi,"").slice(0,35)).filter(Boolean);
  return "Yerel envanter: "+count+" kayıt"+(matches.length?"; örnek skill: "+matches.join(", "):"")+(catalog.warnings.length||catalog.truncated?"; tarama sınırlı":"")+".";
}
function main(){
  const args=process.argv.slice(2),extraPaths=[];let query="",all=false,limit=40;
  for(let i=0;i<args.length;i++){
    if(args[i]==="--query"&&args[i+1]!==undefined)query=args[++i];
    else if(args[i]==="--path"&&args[i+1]!==undefined)extraPaths.push(args[++i]);
    else if(args[i]==="--all")all=true;
    else if(args[i]==="--limit"&&/^\d+$/.test(args[i+1]??""))limit=Math.max(1,Math.min(700,Number(args[++i])));
    else{console.error("Usage: node tools/capabilities.cjs [--query TASK] [--path APPROVED_LOCAL_REPO] [--all]");process.exitCode=1;return;}
  }
  const catalog=scan({cwd:process.cwd(),extraPaths,query});
  console.log(JSON.stringify(select(catalog,query,all?700:limit),null,2));
}
if(require.main===module)main();
module.exports={scan,select,compact,metadata};
