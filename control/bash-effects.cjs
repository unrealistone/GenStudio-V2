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
// Only options that really write a file or run a program. The same letter is
// harmless elsewhere (grep -o/-l, ls -l, wc -L only print).
const GIT_UNSAFE=/^--(?:output|ext-diff|textconv|open-files-in-pager|no-index)(?:=|$)/;
const writesOrRuns=(exe,args)=>args.some(x=>
  exe==="sort"?/^(?:-[a-zA-Z]*o|--output|--compress-program|--files0-from)/.test(x):
  exe==="rg"?/^--(?:pre|pre-glob|hostname-bin)(?:=|$)/.test(x):
  exe==="file"?/^(?:-C|--compile)$/.test(x):false);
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
  return ["status","diff","log","show","ls-files","rev-parse","ls-tree","cat-file","blame"].includes(args[i])&&!args.slice(i+1).some(s=>GIT_UNSAFE.test(s));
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
  const hereDocs=[],pending=[];let delimiter=null;
  const part=()=>{if(text){pieces.push([text,q!=="'"]);text=""}};
  const word=()=>{part();if(active){
    const token={pieces};out.push(token);
    if(delimiter){delimiter.word=token;delimiter.value=pieces.map(([v])=>v).join("");pending.push(delimiter);delimiter=null}
    pieces=[];active=false
  }};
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
    if(c==="\n"||c==="\r"){
      op(";");
      if(delimiter)return null;
      if(c==="\r"&&n==="\n")i++;
      for(const doc of pending.splice(0)){
        let start=i+1,body=[],found=false;doc.bodyStart=start;
        while(start<=s.length){
          let end=s.indexOf("\n",start);if(end<0)end=s.length;
          const raw=s.slice(start,end).replace(/\r$/,""),line=doc.tabs?raw.replace(/^\t+/,""):raw;
          if(line===doc.value){i=end;doc.bodyEnd=Math.min(end+1,s.length);found=true;break}
          body.push(line);if(end===s.length)break;start=end+1;
        }
        if(!found)return null;
        doc.body=body.join("\n");hereDocs.push(doc);
      }
      continue
    }
    if(/\s/.test(c)){word();continue}
    if(c==="<"||c===">"){
      const fd=active&&!pieces.length&&/^\d+$/.test(text)?text:"";
      if(fd){text="";active=false}
      if(c==="<"&&n==="<"){
        if(delimiter)return null;
        if(s[i+2]==="<"){op(fd+"<<<");i+=2;continue}
        const tabs=s[i+2]==="-";op(fd+(tabs?"<<-":"<<"));
        delimiter={operator:out[out.length-1],tabs};i+=tabs?2:1;continue
      }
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
  if(q)return null;word();if(delimiter||pending.length)return null;
  out.hereDocs=hereDocs;return out
}

// Analyze shell job lifetime once, using actual shell tokens. Heredoc data
// is not shell syntax. Shell-script bodies remain subject to job checks.
// This is an explicit-effect check, not an OS sandbox or arbitrary-code proof.
const SEP=new Set([";","&&","||","|","|&","&"]);
const rawWord=t=>t?.pieces?.map(([v])=>v).join("")??"";
const expands=(t,pattern)=>t?.pieces?.some(([v,e])=>e&&pattern.test(v))??false;
const detached=()=>({handled:true,reason:"Oturum dışı arka plan işlemi için özel onay gerekli."});
const publication=()=>({handled:true,reason:"Uzak depoya gönderim için açık onay gerekli."});
function inspectBashJobs(s,tokens=tokenize(s),depth=0){
  if(!tokens||depth>8)return unknown();
  let segment=[],previous=";",blocks=0,lastJob=0;
  const pending=new Set(),pids=new Map(),shellBodies=new Set(),nested=[];
  for(const t of [...tokens,{op:";"}]){
    if(!t.op||!SEP.has(t.op)){segment.push(t);continue}
    // Redirection targets and heredoc delimiters cannot be command names.
    const words=[];
    for(let i=0;i<segment.length;i++){
      if(segment[i].op){if(segment[i+1]&&!segment[i+1].op)i++;continue}
      words.push(segment[i]);
    }
    const head=words.findIndex(v=>!/^[A-Za-z_]\w*=/.test(rawWord(v)));
    const first=rawWord(words[head]),firstBase=base(first),args=words.slice(head+1);
    // Only recognized executable shell bodies are interpreted as shell.
    for(const doc of tokens.hereDocs??[]){
      if(!segment.includes(doc.operator))continue;
      const shell=/^(?:ba|da|z|k)?sh$/.test(firstBase)||
        segment.some((v,j)=>v.op&&/^(?:\d*|&)>>?$/.test(v.op)&&/\.(?:sh|bash)$/i.test(rawWord(segment[j+1])))||
        /^#![^\n]*(?:\/|\s)(?:ba|da|z|k)?sh(?:\s|$)/i.test(doc.body);
      if(shell)shellBodies.add(doc);
    }
    if(/^(?:fi|done|esac)$/.test(first)&&blocks>0)blocks--;
    if(/^(?:if|for|while|until|case|select)$/.test(first)){blocks++;pids.clear()}
    // Remember only a plainly assigned $! from a known job. A later
    // assignment invalidates the earlier association.
    for(const word of words){
      const m=/^([A-Za-z_]\w*)=(.*)$/s.exec(rawWord(word));
      if(!m)continue;
      pids.delete(m[1]);
      if(head===-1&&words.length===1&&m[2]==="$!"&&expands(word,/\$!/)&&lastJob&&blocks===0)
        pids.set(m[1],lastJob);
    }
    const join=first==="wait"&&head===0&&segment.length===words.length&&blocks===0&&
      (previous===";"||previous==="&")&&!["&","|","|&"].includes(t.op);
    if(join){
      if(!args.length)pending.clear();
      else {
        const ids=args.map(v=>{
          const name=/^\$(?:\{([A-Za-z_]\w*)\}|([A-Za-z_]\w*))$/.exec(rawWord(v));
          return name&&expands(v,/\$/)?pids.get(name[1]??name[2]):undefined;
        });
        if(ids.every(id=>id!==undefined))for(const id of ids)pending.delete(id);
      }
    }
    if(t.op==="&"){lastJob++;pending.add(lastJob)}
    if(["nohup","disown","setsid","start-job","start-process"].includes(firstBase))return detached();
    if(firstBase==="git"&&gitPush(args.map(rawWord)))return publication();
    if(/^(?:ba|da|z|k)?sh$/.test(firstBase)){
      const i=args.findIndex(v=>/^-[a-zA-Z]*c[a-zA-Z]*$/.test(rawWord(v)));
      if(i>=0&&args[i+1])nested.push(rawWord(args[i+1]));
    }
    previous=t.op;segment=[];
  }
  if(pending.size)return detached();
  let syntax=s,parts=[];
  for(const doc of [...(tokens.hereDocs??[])].reverse())syntax=syntax.slice(0,doc.bodyStart)+syntax.slice(doc.bodyEnd);
  for(const code of [...nested,...[...shellBodies].map(doc=>doc.body)]){
    const result=inspectBashJobs(code,tokenize(code),depth+1);
    if(result.reason)return result;
    if(!result.handled)return unknown();
    parts.push(result.syntax);
  }
  return {...normal(),syntax:[syntax,...parts].join("\n")};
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
  const m=/(?:^|\/)(?:\.claude\/(?:skills\/|plugins\/(?:cache|marketplaces)\/.+?\/skills\/)|\.agents\/skills\/|\.genstudio\/upstream\/[a-z0-9_.-]+\/skills\/)[a-z0-9_.-]+\/(.+)$/i.exec(p);
  if(!m||/(?:^|\/)(?:\.[^/]+|control|memory|memories|learned|learning|knowledge|wiki|brands|playbooks)(?:\/|$)/i.test(m[1]))return false;
  return /^python|^py$/.test(exe)?/\.py$/i.test(p):exe==="node"?/\.(?:js|cjs|mjs)$/i.test(p):["bash","sh"].includes(exe)?/\.sh$/i.test(p):/\.ps1$/i.test(p)
}
function inspectBash(s,checks,cwd="",environment={}){
  const tokens=tokenize(s);if(!tokens)return unknown();
  const jobs=inspectBashJobs(s,tokens);
  if(jobs.reason)return jobs;
  if(!jobs.handled||tokens.hereDocs.length)return unknown();
  const vars=new Map(Object.entries(environment??{}).filter(([k,v])=>/^(?:HOME|USERPROFILE|LOCALAPPDATA|APPDATA|TEMP|TMP|PWD)$/i.test(k)&&typeof v==="string"));
  let current=slash(cwd??"");
  if(current)vars.set("PWD",current);
  const full=p=>/^(?:[a-z]:\/|\/|~(?:\/|$))/i.test(slash(p))?slash(p):current?current+"/"+slash(p):slash(p);
  const sensitive=p=>checks.protected(full(p))||checks.persistent(full(p));
  const dest=p=>checks.repoWrite?.(full(p))||sensitive(p)||(checks.rooted&&checks.rootTarget(full(p)))||(!checks.rooted&&/(?:^|\/)\.\.(?:\/|$)/.test(slash(p)))||(checks.rooted&&checks.unresolved(full(p)));
  const unresolved=v=>v.missing||/[?*[\]]/.test(v.value);
  function command(items){
    let words=[];
    for(let i=0;i<items.length;i++){
      const t=items[i];
      if(!t.op){words.push(t);continue}
      if(!/^(?:\d*|&)(?:>>?|<|>&|<&)$/u.test(t.op)||!items[i+1]||items[i+1].op)return unknown();
      const v=resolve(items[++i],vars);
      if(t.op.endsWith(">&")||t.op.endsWith("<&")){if(!/^(?:\d+|-)$/.test(v.value))return unknown();continue}
      if(t.op.includes(">")){
        if(unresolved(v))return unknown();
        const reason=checks.repoEntry?.(full(v.value),"add");
        if(reason)return {handled:true,reason};
        if(dest(v.value))return special(v.value);
      }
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
    if(READ.has(exe)&&!writesOrRuns(exe,a))return normal();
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
      const reason=checks.repoEntry?.(full(p),"add");
      if(reason)return {handled:true,reason};
      return dest(p)?special(p):normal()
    }
    if(WRITE.has(exe)||(exe==="sed"&&a.some(x=>/^-i|^--in-place/.test(x)))){
      for(let i=0;i<a.length;i++){
        const p=a[i],option=/^(-{1,2}[a-z][a-z0-9_-]*)(?:=(.*))?$/i.exec(p);
        if(option&&(checks.isWriteOption(option[1])||option[1]==="-t")){
          const out=option[2]??a[i+1];if(out===undefined||dest(out))return special(out??"belirsiz çıktı");
          if(option[2]===undefined)i++;
        }else if(!p.startsWith("-")){
          const operation=["rm","rmdir","unlink","del","erase","mv","rename"].includes(exe)?"remove":["touch","tee"].includes(exe)?"add":null;
          const reason=(operation&&checks.repoEntry?.(full(p),operation))||
            (["mv","rename"].includes(exe)&&checks.repoEntry?.(full(p),"add"));
          if(reason)return {handled:true,reason};
          if(dest(p))return special(p);
        }
      }
      if(values.slice(1).some(unresolved))return unknown();
      return normal()
    }
    if(/^(?:python(?:[23](?:\.\d+)?)?|py|node|bash|sh|pwsh|powershell)$/.test(exe)){
      let i=0;while(i<a.length&&["-u","-B","-I","-s","-S","-NoProfile","-NonInteractive","-File"].includes(a[i]))i++;
      const script=a[i++];
      if(!script)return normal();
      if(script.startsWith("-")||values[i].missing){
        const explicit=checks.legacyBash?.(items.map(t=>t.op??JSON.stringify(resolve(t,vars).value)).join(" "));
        if(explicit)return {handled:true,reason:explicit};
        return current&&sensitive(".")?{handled:true,reason:checks.retryWorkdir(current)}:unknown();
      }
      const protectedScript=sensitive(script)&&!skill(full(script),exe)&&!(exe==="node"&&/^(?:\.\/)?control\/(?:test|sync-rules)\.cjs$/i.test(slash(script))&&i===a.length);
      const relativeScript=!/^(?:[a-z]:\/|\/|~(?:\/|$))/i.test(slash(script));
      if(/(?:^|\/)wiki\.py$/i.test(slash(script))&&a[i]==="index")return special(script+" index");
      let role="other";
      for(;i<a.length;i++){
        let v=a[i];const m=/^(-{1,2}[a-z][a-z0-9_-]*)(?:=(.*))?$/i.exec(v);
        if(m){role=checks.optionRole(m[1]);if(m[2]===undefined)continue;v=m[2]}
        if(role==="read"||role==="text")continue;
        if(role==="write"&&dest(v))return special(v);
        if(role==="write"&&unresolved(values[i+1]))return {handled:true,reason:"Yazma hedefi doğrulanamadı."}
      }
      if(protectedScript&&!(relativeScript&&current&&sensitive(".")))return special(script);
      if(current&&sensitive(".")&&!skill(full(script),exe)&&!checks.readOnlyScript?.(exe,full(script)))return {handled:true,reason:checks.retryWorkdir(current)};
      return normal()
    }
    // Unknown executable arguments are not automatically write targets.
    // Review explicit output options and protected executable inputs.
    // A bare executable name is resolved by the shell/PATH, not as a
    // filename inside the current directory. Explicit paths still matter.
    if(/[\\/]/.test(values[0].value)&&sensitive(values[0].value)&&!(current&&sensitive(".")&&!/^(?:[a-z]:\/|\/|~(?:\/|$))/i.test(slash(values[0].value))))return special(values[0].value);
    for(let i=0;i<a.length;i++){
      const m=/^(-{1,2}[a-z][a-z0-9_-]*)(?:=(.*))?$/i.exec(a[i]);
      if(m&&checks.isWriteOption(m[1])){
        const p=m[2]??a[i+1];
        if(p===undefined||dest(p))return special(p??"belirsiz çıktı");
      }
    }
    if(current&&sensitive(".")){
      const explicit=checks.legacyBash?.(items.map(t=>t.op??JSON.stringify(resolve(t,vars).value)).join(" "));
      if(explicit)return {handled:true,reason:explicit};
      return {handled:true,reason:checks.retryWorkdir(current)};
    }
    return unknown()
  }
  let segment=[],start=0,uncertain=false;
  for(const t of [...tokens,{op:";",at:s.length}]){
    if(!t.op||![";","&&","||","|","|&","&"].includes(t.op)){segment.push(t);continue}
    // Background operators were classified once by inspectBashJobs.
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
module.exports={inspectBash,inspectBashJobs,gitRead,gitPush};
