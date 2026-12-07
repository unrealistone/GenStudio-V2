"use strict";
// Non-executing analysis of visible input and output operands.
// Unknown expressions are never evaluated or used to bypass native review.
const slash=x=>String(x).replace(/\\/g,"/");
const base=x=>slash(x).split("/").pop().toLowerCase().replace(/\.exe$/,"");
const unknown=()=>({handled:false});
const normal=()=>({handled:true,reason:null});
const special=p=>({handled:true,reason:"Korunan veya kalıcı hedefe değişiklik için özel onay gerekli: "+String(p).slice(0,180)});
const READ=new Set(["cat","head","tail","ls","dir","stat","file","wc","grep","rg","which","where","pwd","readlink","realpath","echo","printf","true","false","test","cut","sort","uniq","tr","basename","dirname"]);
const WRITE=new Set(["rm","rmdir","mkdir","touch","chmod","chown","unlink","tee","mv","rename","del","erase"]);
const INPUT=new Set(["--ref","--refs","--reference","--references","--input","--input-file","--input-dir","--source","--source-file","--source-dir","--font","--fonts","--asset","--assets","--template","--template-file"]);
const OUTPUT=new Set(["--out","--output","--output-file","--output-dir","--out-dir","--dest","--destination","--save","--save-to","--target","--target-dir","--export","--export-dir","-o"]);
const UNSAFE=/^(?:--exec|--output|--ext-diff|--textconv|--open-files-in-pager|--pre|--pre-glob|--glob-file|--pager|--no-index|--files0-from|-O|-o|-L)(?:=|$)/i;
// Recognize explicit Git publication using the executable and subcommand,
// not incidental words in a text argument. No execution or alias expansion.
function gitPush(args){
  let i=0;
  while(i<args.length){
    const a=args[i];
    if(["--no-pager","--paginate","-p","-P","--no-optional-locks","--literal-pathspecs","--no-replace-objects","--no-lazy-fetch"].includes(a)){i++;continue}
    if(["-C","-c","--git-dir","--work-tree","--namespace","--config-env"].includes(a)){if(i+1>=args.length)return false;i+=2;continue}
    if(/^(?:--git-dir|--work-tree|--namespace|--config-env)=.+/.test(a)||/^-c[^=]+=/.test(a)){i++;continue}
    break;
  }
  return args[i]==="push";
}
function gitRead(args){
  let i=0;
  while(i<args.length){
    const a=args[i];
    if(["--no-pager","--no-optional-locks","--literal-pathspecs","--no-replace-objects","--no-lazy-fetch"].includes(a)){i++;continue}
    if(a==="-C"||a==="--git-dir"||a==="--work-tree"){if(!args[i+1])return false;i+=2;continue}
    if(/^(?:--git-dir|--work-tree)=.+/.test(a)){i++;continue}
    break;
  }
  return ["status","diff","log","show","ls-files","rev-parse","ls-tree","cat-file","blame"].includes(args[i])&&!args.slice(i+1).some(s=>UNSAFE.test(s));
}
function findRead(args){
  return args.every(a=>!/^-(?:exec(?:dir)?|ok(?:dir)?|delete|fprint(?:0|f)?|fprintf|fls|files0-from|follow)$/i.test(a));
}
function sedRead(args){
  // Read-only print expressions, no execution, script files or write commands.
  let i=0;
  while(["-n","--quiet","--silent"].includes(args[i]))i++;
  if(args[i]==="-e")i++;
  return /^(?:\d+(?:,\d+)?|\x24)?p$/.test(args[i]??"")&&args.slice(i+1).every(x=>!x.startsWith("-"));
}
function tokenize(s){
  if(typeof s!=="string"||s.length>200000)return null;
  const out=[];let q="",text="",pieces=[],active=false;
  const part=()=>{if(text){pieces.push([text,q!=="'"]);text=""}};
  const word=()=>{part();if(active){out.push({pieces});pieces=[];active=false}};
  let i=0;
  const op=v=>{word();out.push({op:v,at:i})};
  for(;i<s.length;i++){
    const c=s[i],n=s[i+1];
    if(q){
      if(c===q){part();q="";continue}
      if(q==='"'&&c==="\\"){
        if(n==="\n"){i++;continue}
        if(n&&'$"\\\x60'.includes(n)){part();pieces.push([n,false]);active=true;i++;continue}
      }
      if(q==='"'&&(c==="\x60"||(c==="$"&&n==="(")))return null;
      text+=c;active=true;continue
    }
    if(c==="'"||c==='"'){part();q=c;active=true;continue}
    if(c==="\\"){if(!n)return null;if(n==="\n"){i++;continue}part();pieces.push([n,false]);active=true;i++;continue}
    if(c==="$"&&n==="{"){const end=s.indexOf("}",i+2);if(end<0||!/^[A-Za-z_]\w*$/.test(s.slice(i+2,end)))return null;text+=s.slice(i,end+1);active=true;i=end;continue}
    if(/[\x60(){}]/.test(c))return null;
    if(c==="#"&&!active){while(i+1<s.length&&s[i+1]!=="\n")i++;continue}
    if(c==="\n"||c==="\r"){op(";");continue}
    if(/\s/.test(c)){word();continue}
    if(c==="<"||c===">"){
      const fd=active&&!pieces.length&&/^\d+$/.test(text)?text:"";
      if(fd){text="";active=false}
      if(c==="<"&&n==="<")return null;
      const suffix=n==="&"||n===c?n:"";
      op(fd+c+suffix);if(suffix)i++;continue
    }
    if(c==="&"&&n===">"){op("&>");i++;if(s[i+1]===">"){out[out.length-1].op="&>>";i++}continue}
    if(c===";"||c==="|"||c==="&"){
      const suffix=(c!==" ;"&&n===c&&c!==";")||(c==="|"&&n==="&")?n:"";
      op(c+suffix);if(suffix)i++;continue
    }
    text+=c;active=true
  }
  if(q)return null;word();return out
}
function resolve(t,vars){
  let missing=false;
  const value=t.pieces.map(([s,e])=>e?s.replace(/\$(?:\{([A-Za-z_]\w*)\}|([A-Za-z_]\w*))/g,(_,a,b)=>{
    const k=a??b;
    if(!vars.has(k)||vars.get(k)===null){missing=true;return "$"+k}
    return vars.get(k)
  }):s).join("");
  return {value,missing:missing||t.pieces.some(([s,e])=>e&&/\$(?![A-Za-z_{])/.test(s))}
}
function skill(p,exe){
  p=slash(p);
  if(/(?:^|\/)\.\.(?:\/|$)/.test(p))return false;
  const m=/(?:^|\/)(?:\.claude\/(?:skills\/|plugins\/(?:cache|marketplaces)\/.+?\/skills\/)|\.agents\/skills\/)[a-z0-9_.-]+\/(.+)$/i.exec(p);
  if(!m||/(?:^|\/)(?:\.[^/]+|control|memory|memories|learned|learning|knowledge|wiki|brands|playbooks)(?:\/|$)/i.test(m[1]))return false;
  return /^python|^py$/.test(exe)?/\.py$/i.test(p):exe==="node"?/\.(?:js|cjs|mjs)$/i.test(p):["bash","sh"].includes(exe)?/\.sh$/i.test(p):/\.ps1$/i.test(p)
}
function inspectBash(s,checks,cwd="",environment={}){
  const tokens=tokenize(s);if(!tokens)return unknown();
  const vars=new Map(Object.entries(environment??{}).filter(([k,v])=>/^(?:HOME|USERPROFILE|LOCALAPPDATA|APPDATA|TEMP|TMP|PWD)$/i.test(k)&&typeof v==="string"));
  let current=slash(cwd??"");
  if(current)vars.set("PWD",current);
  const full=p=>/^(?:[a-z]:\/|\/|~(?:\/|$))/i.test(slash(p))?slash(p):current?current+"/"+slash(p):slash(p);
  const sensitive=p=>checks.protected(full(p))||checks.persistent(full(p));
  const dest=p=>sensitive(p)||(checks.rooted&&checks.rootTarget(full(p)))||(!checks.rooted&&/(?:^|\/)\.\.(?:\/|$)/.test(slash(p)))||(checks.rooted&&checks.unresolved(full(p)));
  const unresolved=v=>v.missing||/[?*[\]]/.test(v.value);
  function command(items){
    let words=[];
    for(let i=0;i<items.length;i++){
      const t=items[i];
      if(!t.op){words.push(t);continue}
      if(!/^(?:\d*|&)(?:>>?|<|>&|<&)$/u.test(t.op)||!items[i+1]||items[i+1].op)return unknown();
      const v=resolve(items[++i],vars);
      if(t.op.endsWith(">&")||t.op.endsWith("<&")){if(!/^(?:\d+|-)$/.test(v.value))return unknown();continue}
      if(t.op.includes(">")){if(dest(v.value))return special(v.value);if(unresolved(v))return unknown()}
    }
    const saved=new Map(vars);
    while(words.length){
      const v=resolve(words[0],vars),m=/^([A-Za-z_]\w*)=(.*)$/s.exec(v.value);
      if(!m)break;
      vars.set(m[1],v.missing?null:m[2]);words.shift()
    }
    if(!words.length)return normal();
    const values=words.map(w=>resolve(w,vars));vars.clear();for(const [k,v] of saved)vars.set(k,v);
    const exe=base(values[0].value),a=values.slice(1).map(v=>v.value);
    if(values[0].missing)return unknown();
    if(["nohup","disown","setsid","start-job","start-process","eval","exec"].includes(exe))return unknown();
    if(["cd","chdir"].includes(exe)){const p=a[0]==="--"?a[1]:a[0];if(!p||values.slice(1).some(unresolved))return unknown();current=full(p);vars.set("PWD",current);return normal()}
    if(READ.has(exe)&&!a.some(x=>UNSAFE.test(x)))return normal();
    if(exe==="git"&&gitPush(a))return {handled:true,reason:"Uzak depoya gönderim için açık onay gerekli."};
    if(exe==="git"&&gitRead(a)&&!values.some(v=>v.missing))return normal();
    if(exe==="find"&&findRead(a))return normal();
    if(exe==="sed"&&sedRead(a))return normal();
    if(/^(?:python(?:[23](?:\.\d+)?)?|py)$/.test(exe)&&a[0]==="-m"&&a[1]==="json.tool"){
      // json.tool takes an optional positional output filename.
      const pos=a.slice(2).filter(x=>!x.startsWith("-")&&x!=="-");
      if(pos.length>1&&dest(pos[1]))return special(pos[1]);
      if(a.slice(2).some(x=>/^--(?:output|out)/.test(x)))return unknown();
      return normal();
    }
    if(exe==="cp"||exe==="copy"){
      if(a.some(x=>/^--target-directory|^-t$|^-T$/.test(x))||values.slice(1).some(unresolved))return unknown();
      const pos=a.filter(x=>!x.startsWith("-")),p=pos[pos.length-1];
      if(pos.length<2)return unknown();
      return dest(p)?special(p):normal()
    }
    if(WRITE.has(exe)||(exe==="sed"&&a.some(x=>/^-i|^--in-place/.test(x)))){
      for(const p of a)if(!p.startsWith("-")&&dest(p))return special(p);
      if(values.slice(1).some(unresolved))return unknown();
      return current&&sensitive(".")?special(current):normal()
    }
    if(/^(?:python(?:[23](?:\.\d+)?)?|py|node|bash|sh|pwsh|powershell)$/.test(exe)){
      let i=0;while(i<a.length&&["-u","-B","-I","-s","-S","-NoProfile","-NonInteractive","-File"].includes(a[i]))i++;
      const script=a[i++];
      if(!script)return normal();
      if(script.startsWith("-")||values[i].missing)return unknown();
      if(sensitive(script)&&!skill(full(script),exe)&&!(exe==="node"&&/^(?:\.\/)?control\/(?:test|sync-rules)\.cjs$/i.test(slash(script))&&i===a.length))return special(script);
      if(/(?:^|\/)wiki\.py$/i.test(slash(script))&&a[i]==="index")return special(script+" index");
      if(current&&sensitive(".")&&!skill(full(script),exe))return special(current);
      let role="other";
      for(;i<a.length;i++){
        let v=a[i];const m=/^(-{1,2}[a-z][a-z0-9_-]*)(?:=(.*))?$/i.exec(v);
        if(m){role=OUTPUT.has(m[1])?"write":INPUT.has(m[1])?"read":/^(?:--query|--list-values|--search|--prompt|--text|--title|--name|--description|--tagline|--sector|--audience|--attributes|--competitors|--sentence|--nav|--cta)$/.test(m[1])?"text":"other";if(m[2]===undefined)continue;v=m[2]}
        if(role==="read"||role==="text")continue;
        if(role==="write"&&dest(v))return special(v);
        if(role==="write"&&unresolved(values[i+1]))return {handled:true,reason:"Yazma hedefi doğrulanamadı."}
      }
      return normal()
    }
    // Unknown executable arguments are not automatically write targets.
    // Review explicit output options and protected executable inputs.
    if(sensitive(values[0].value))return special(values[0].value);
    for(let i=0;i<a.length;i++){
      const m=/^(-{1,2}[a-z][a-z0-9_-]*)(?:=(.*))?$/i.exec(a[i]);
      if(m&&OUTPUT.has(m[1])){
        const p=m[2]??a[i+1];
        if(p===undefined||dest(p))return special(p??"belirsiz çıktı");
      }
    }
    return unknown()
  }
  let segment=[],start=0,uncertain=false;
  for(const t of [...tokens,{op:";",at:s.length}]){
    if(!t.op||![";","&&","||","|","|&","&"].includes(t.op)){segment.push(t);continue}
    if(t.op==="&")return {handled:true,reason:"Oturum dışı arka plan işlemi için özel onay gerekli."};
    if(segment.length){
      const r=command(segment);
      if(r.reason)return r;
      if(!r.handled){
        // Do not combine an unrelated read path with an unknown CLI stage.
        // Keep full-command fallback for opaque interpreters and unresolved
        // variables, whose effects are not captured by this simple parser.
        const part=s.slice(start,t.at);
        const args=segment.filter(x=>!x.op).map(x=>resolve(x,vars));
        const exe=base(args[0]?.value??"");
        const dynamic=/^(?:python(?:[23](?:\.\d+)?)?|py|node|bash|sh|pwsh|powershell|eval|exec|source|\.|nohup|disown|setsid|start-job|start-process)$/.test(exe);
        if(typeof checks.legacyBash!=="function"||!args.length||args.some(x=>x.missing)||dynamic||/^[A-Za-z_]\w*=/.test(args[0].value)){
          uncertain=true;
        }else{
          const quote=x=>/^[a-zA-Z0-9_./:=@+-]+$/.test(x)?x:JSON.stringify(x);
          const resolved=segment.map(x=>x.op??quote(resolve(x,vars).value)).join(" ");
          const prefix=current&&sensitive(".")?"cd "+quote(current)+"; ":"";
          const reason=checks.legacyBash(prefix+part)||checks.legacyBash(prefix+resolved);
          if(reason)return {handled:true,reason};
        }
      }
    }
    segment=[];start=t.at+t.op.length;
  }
  return uncertain?unknown():normal()
}
module.exports={inspectBash,gitRead,gitPush};
