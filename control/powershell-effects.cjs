"use strict";

// Static analysis of ordinary PowerShell statements. An unrecognized construct
// is not an allow decision; the caller retains its conservative legacy guard.
// We do not claim this is a complete PowerShell parser or an OS sandbox.

const READ_COMMANDS = new Set([
  "get-content","gc","cat","type","get-childitem","gci","ls","dir","get-item",
  "test-path","get-location","pwd","select-string","get-command","get-filehash",
  "get-date","get-variable","write-output","write-host","select-object","sort-object",
  "measure-object","format-table","format-list","compare-object","resolve-path",
  "get-member","get-acl"
]);
const PIPELINE_PROJECTIONS = new Set(["where-object","where","?","foreach-object","foreach","%"]);
const WRITE_COMMANDS = new Set([
  "set-content","sc","add-content","ac","out-file","new-item","ni","mkdir","md",
  "remove-item","ri","rm","del","erase","clear-content","clear-item","set-item",
  "new-itemproperty","set-itemproperty","remove-itemproperty","clear-itemproperty",
  "export-csv","export-clixml","tee-object","expand-archive","compress-archive",
  "set-acl","remove-directory","rmdir"
]);
const COPY_COMMANDS = new Set(["copy-item","copy","cp","cpi"]);
const MOVE_COMMANDS = new Set(["move-item","move","mv","mi","rename-item","ren","rni"]);
const DANGEROUS_COMMANDS = new Set([
  "invoke-expression","iex","start-job","start-process","start-threadjob",
  "invoke-command","enter-pssession","new-pssession","set-alias","new-alias",
  "remove-alias","set-variable","new-variable","remove-variable","clear-variable",
  "register-scheduledtask","schtasks","nohup","disown","setsid"
]);
const BOOL_OPTIONS = new Set([
  "-force","-recurse","-container","-passthru","-whatif","-confirm",
  "-verbose","-debug","-noprofile","-noninteractive","-noclobber","-append",
  "-directory","-file","-hidden","-readonly","-system"
]);
const PATH_OPTIONS = new Set(["-path","-literalpath","-filepath","-destination","-newname","-name"]);
const VALUE_OPTIONS = new Set([
  "-value","-itemtype","-encoding","-erroraction","-warningaction",
  "-informationaction","-include","-exclude","-filter","-depth","-delimiter",
  "-property","-inputobject","-compressionlevel","-credential","-stream"
]);
const ENV_PATHS = new Set(["localappdata","appdata","userprofile","home","temp","tmp","programfiles","programfiles(x86)","systemroot"]);

function slash(s){return String(s).replace(/\\/g,"/");}
function splitTop(source, mode) {
  const out=[];let start=0,quote="",stack=[],previousSeparator="";
  const emit=(end,separator)=>{
    const text=source.slice(start,end).trim();
    if(text)out.push(mode==="statements"?{text,conditional:previousSeparator==="&&"||previousSeparator==="||"}:text);
    previousSeparator=separator;
  };
  for(let i=0;i<source.length;i++){
    const ch=source[i],next=source[i+1];
    if(quote){
      if(ch===quote){if(next===quote){i++;continue;}quote="";}
      continue;
    }
    if(ch==="'"||ch==='"'){quote=ch;continue;}
    if(ch==="("||ch==="{"||ch==="["){stack.push({"(":")","{":"}","[":"]"}[ch]);continue;}
    if(ch===")"||ch==="}"||ch==="]"){if(stack.pop()!==ch)return null;continue;}
    if(stack.length)continue;
    let width=0;
    if(mode==="statements"){
      if(ch===";"||ch==="\n"||ch==="\r")width=1;
      else if((ch==="&"||ch==="|")&&next===ch)width=2;
    } else if(mode==="pipeline"&&ch==="|"&&next!=="|"&&source[i-1]!=="|")width=1;
    if(width){emit(i,source.slice(i,i+width));i+=width-1;start=i+1;}
  }
  if(quote||stack.length)return null;
  emit(source.length,"");
  return out;
}

function groupAt(source, at) {
  const open=source[at],close={"(":")","{":"}","[":"]"}[open];
  if(!close)return null;
  let quote="",depth=1;
  for(let i=at+1;i<source.length;i++){
    const ch=source[i];
    if(quote){if(ch===quote){if(source[i+1]===quote){i++;continue;}quote="";}continue;}
    if(ch==="'"||ch==='"'){quote=ch;continue;}
    if(ch===open)depth++;
    if(ch===close&&!--depth)return {body:source.slice(at+1,i),end:i+1};
  }
  return null;
}

function expand(text, vars) {
  let unknown=false;
  if(/\$\(|\x60|@\(/.test(text))return null;
  const value=text.replace(/\$(?:\{([a-z_][a-z0-9_:()]*)\}|([a-z_][a-z0-9_]*(?::[a-z_][a-z0-9_]*(?:\(x86\))?)?))/gi,(_,braced,bare)=>{
    const key=(braced??bare).toLowerCase();
    if(vars.has(key)&&vars.get(key)!==null)return vars.get(key);
    if(key.startsWith("env:")&&ENV_PATHS.has(key.slice(4)))return "@ENV:"+key.slice(4)+"@";
    unknown=true;return "";
  });
  if(unknown||value.includes("$"))return null;
  return value;
}

function words(source,vars) {
  const out=[];let token="",active=false,quote="",part="";
  const finishPart=()=>{
    if(!part)return true;
    const v=quote==="'"?part:expand(part,vars);
    if(v===null)return false;
    token+=v;part="";return true;
  };
  const flush=()=>{if(!active)return true;if(!finishPart())return false;out.push(token);token="";active=false;return true;};
  for(let i=0;i<source.length;i++){
    const ch=source[i];
    if(quote){
      if(ch===quote){
        if(source[i+1]===quote){part+=ch;i++;continue;}
        if(!finishPart())return null;quote="";
      }else part+=ch;
      continue;
    }
    if(ch==="'"||ch==='"'){if(!finishPart())return null;quote=ch;active=true;continue;}
    if(/\s/.test(ch)){if(!flush())return null;continue;}
    // These are shell operators, not ordinary argument text.
    if(/[;|<>(){}\[\]]/.test(ch))return null;
    if(ch==="&"){if(!active&&!out.length){out.push("&");continue;}return null;}
    part+=ch;active=true;
  }
  if(quote||!flush())return null;
  return out;
}

function readProjection(source) {
  const g=groupAt(source,0);
  if(!g||source.slice(g.end).trim())return false;
  // Whitelisted property projection / filtering of pipeline objects.
  // Nested commands or mutating .NET methods are never ignored.
  let s=g.body.replace(/'(?:''|[^'])*'|"(?:[^"$]|"")*"/g,"");
  if(/[;|&<>=\x60{}\[\]]|\$\(/.test(s))return false;
  s=s.replace(/\(\s*Get-Location\s*\)/gi,"$_");
  const methods=[...s.matchAll(/\.\s*([a-z_]\w*)\s*\(/gi)].map(m=>m[1].toLowerCase());
  const allowed=new Set(["substring","tostring","tolower","toupper","trim","contains","startswith","endswith","indexof"]);
  if(methods.some(m=>!allowed.has(m)))return false;
  if(!/\$_\b/.test(s))return false;
  s=s.replace(/\$_\b/g,"").replace(/\.[a-z_]\w*/gi,"")
    .replace(/-(?:in|notin|eq|ne|like|notlike|match|notmatch|lt|le|gt|ge|and|or|not|contains|notcontains)\b/gi,"")
    .replace(/[0-9\s(),.+!-]/g,"");
  return !s;
}

function normalizePath(value,cwd){
  const p=slash(value);
  if(!p)return p;
  return /^(?:[a-z]:\/|\/|@ENV:)/i.test(p)?p:(cwd?slash(cwd)+"/"+p:p);
}
function unsafeDestination(value,ctx,checks){
  const v=slash(value);
  if(!v)return false;
  if(v.includes("@ENV:")||(!checks.rooted&&/(?:^|\/)\.\.(?:\/|$)/.test(v)))return true;
  const full=normalizePath(v,ctx.cwd);
  return checks.repoWrite?.(full)||full.includes("@ENV:")||(!checks.rooted&&/(?:^|\/)\.\.(?:\/|$)/.test(full))||(checks.rooted&&checks.unresolved(full))||checks.protected(full)||checks.persistent(full);
}
function sensitiveOperand(value,ctx,checks){
  const v=slash(value);
  const p=normalizePath(v,ctx.cwd);return checks.protected(p)||checks.persistent(p);
}
function protectedResult(value){
  return {handled:true,reason:"Korunan veya kalıcı kayıt hedefine yazma/değişiklik için özel onay gerekli: "+String(value).slice(0,180)};
}
function unknown(){return {handled:false};}
function normal(){return {handled:true,reason:null};}
function approval(reason){return {handled:true,reason};}

function skillScript(value,exe){
  const p=slash(value);
  if(/(?:^|\/)\.\.(?:\/|$)/.test(p))return false;
  if(!/(?:^|\/)(?:\.claude\/(?:skills\/|plugins\/(?:cache|marketplaces)\/.+?\/skills\/)|\.agents\/skills\/)[a-z0-9_.-]+\/.+/i.test(p))return false;
  if(/(?:^|\/)(?:control|memory|memories|learned|learning|knowledge|wiki|brands|playbooks)(?:\/|$)/i.test(p))return false;
  if(/^python(?:[23](?:\.\d+)?)?$|^py$/.test(exe))return /\.py$/i.test(p);
  if(exe==="node")return /\.(?:js|cjs|mjs)$/i.test(p);
  if(exe==="bash"||exe==="sh")return /\.sh$/i.test(p);
  if(exe==="pwsh"||exe==="powershell")return /\.ps1$/i.test(p);
  return false;
}
function inspectInterpreter(exe,args,ctx,checks){
  let i=0;
  while(i<args.length&&["-u","-b","-i","-s","-noprofile","-noninteractive","-file"].includes(args[i].toLowerCase()))i++;
  if(i===args.length)return normal();
  const script=args[i++];
  if(script.startsWith("-")){
    // Inline execution has no auditable file contract. Do not treat a
    // protected current location as permission to execute relative writes.
    const explicit=checks.legacy?.([exe,...args.map(x=>JSON.stringify(x))].join(" "));
    if(explicit)return approval(explicit);
    return ctx.cwd&&unsafeDestination(".",ctx,checks)?approval(checks.retryWorkdir(ctx.cwd)):unknown();
  }
  const protectedScript=sensitiveOperand(script,ctx,checks)&&!skillScript(normalizePath(script,ctx.cwd),exe)&&!/^(?:\.\/)?control\/(?:test|sync-rules)\.cjs$/i.test(slash(script));
  const relativeScript=!/^(?:[a-z]:\/|\/|@ENV:)/i.test(slash(script));
  if(/(?:^|\/)wiki\.py$/i.test(slash(script))&&args[i]==="index")return protectedResult(script+" index");
  let role="other";
  for(;i<args.length;i++){
    let value=args[i];
    const option=/^(-{1,2}[a-z][a-z0-9_-]*)(?:=(.*))?$/i.exec(value);
    if(option){
      const flag=option[1].toLowerCase();
      role=checks.optionRole(flag);
      if(option[2]===undefined)continue;
      value=option[2];
    }
    if(role==="write"&&unsafeDestination(value,ctx,checks))return protectedResult(value);
    // Positional and other input arguments are not presumed writable.
    // Read options may reference an installed asset or an existing knowledge
    // input; this is not an implicit grant for a write destination.
  }
  if(protectedScript&&!(relativeScript&&ctx.cwd&&unsafeDestination(".",ctx,checks)))return protectedResult(script);
  if(ctx.cwd&&unsafeDestination(".",ctx,checks)&&!skillScript(normalizePath(script,ctx.cwd),exe)&&!checks.readOnlyScript?.(exe,normalizePath(script,ctx.cwd)))return approval(checks.retryWorkdir(ctx.cwd));
  return normal();
}

function mutationArgs(args){
  const paths=[],pos=[],values={};
  for(let i=0;i<args.length;i++){
    let a=args[i];
    const m=/^(-[a-z][a-z0-9-]*)(?::(.*))?$/i.exec(a);
    if(!m){pos.push(a);continue;}
    const flag=m[1].toLowerCase();
    if(BOOL_OPTIONS.has(flag))continue;
    if(!PATH_OPTIONS.has(flag)&&!VALUE_OPTIONS.has(flag))return null;
    const v=m[2]===undefined?args[++i]:m[2];
    if(v===undefined)return null;
    values[flag]=v;
    if(PATH_OPTIONS.has(flag))paths.push(v);
  }
  return {paths,pos,values};
}
function inspectMutation(exe,args,ctx,checks){
  const a=mutationArgs(args);
  if(!a)return unknown();
  const vals=a.values;
  let targets;
  if(COPY_COMMANDS.has(exe)){
    // Copy source is read-only. Destination is the only write target.
    const namedSource=vals["-path"]??vals["-literalpath"];
    const dest=vals["-destination"]??a.pos[namedSource?0:1]??(ctx.cwd?".":null);
    if(!dest)return unknown();
    targets=[dest];
  }else if(MOVE_COMMANDS.has(exe)){
    // Move/rename changes the source as well as its destination.
    targets=[...a.paths,...a.pos];
  }else if(["set-content","sc","add-content","ac","out-file","export-csv","export-clixml"].includes(exe)){
    // The first path is the destination; content supplied as a separate
    // literal argument is data, not an additional write path.
    const dest=vals["-path"]??vals["-literalpath"]??vals["-filepath"]??a.pos[0];
    if(!dest)return unknown();
    targets=[dest];
  }else{
    // For all other mutators, inspect every path-bearing operand. Values
    // such as -Value are excluded, and positional operands remain conservative.
    targets=[...a.paths,...a.pos];
  }
  if(!targets.length)return unknown();
  const parent=vals["-path"]??vals["-literalpath"]??a.pos[0];
  const child=vals["-name"]??vals["-newname"];
  const creating=COPY_COMMANDS.has(exe)||["set-content","sc","add-content","ac","out-file","export-csv","export-clixml","tee-object"].includes(exe)||
    (["new-item","ni"].includes(exe)&&vals["-itemtype"]?.toLowerCase()!=="directory");
  const removing=MOVE_COMMANDS.has(exe)||["remove-item","ri","rm","del","erase","remove-directory","rmdir"].includes(exe);
  const entryTargets=creating&&parent&&child?[slash(parent)+"/"+child]:targets;
  for(const target of entryTargets.flatMap(target=>target.split(","))){
    const full=normalizePath(target,ctx.cwd);
    const reason=(removing&&checks.repoEntry?.(full,"remove"))||(creating&&checks.repoEntry?.(full,"add"))||
      (MOVE_COMMANDS.has(exe)&&checks.repoEntry?.(full,"add"));
    if(reason)return approval(reason);
  }
  for(const target of targets){
    if(unsafeDestination(target,ctx,checks)||(!COPY_COMMANDS.has(exe)&&checks.rootTarget?.(normalizePath(target,ctx.cwd))))return protectedResult(target);
    // A comma-separated path list must not hide another destination.
    if(target.split(",").some(x=>unsafeDestination(x,ctx,checks)))return protectedResult(target);
  }
  // Named child paths, e.g. New-Item -Path dir -Name child.
  if(parent&&child&&unsafeDestination(slash(parent)+"/"+child,ctx,checks))return protectedResult(parent+"/"+child);
  return normal();
}

function clone(ctx){return {vars:new Map(ctx.vars),cwd:ctx.cwd,stack:[...ctx.stack]};}
function merge(ctx,a,b){
  const keys=new Set([...a.vars.keys(),...b.vars.keys()]);
  ctx.vars=new Map([...keys].map(k=>[k,a.vars.get(k)===b.vars.get(k)?a.vars.get(k):null]));
  // If a conditional changes the directory, relative targets cannot be
  // proven; keep an opaque destination rather than choose one branch.
  ctx.cwd=a.cwd===b.cwd?a.cwd:"@ENV:conditional-cwd@";
  ctx.stack=a.stack.join("\0")===b.stack.join("\0")?a.stack:[];
}
function inspectPowerShell(source,checks,cwd="",environment={}){
  if(typeof source!=="string"||source.length>200000||/[\x60]|(?:^|\s)@['"]/.test(source))return unknown();
  const envVars=new Map(Object.entries(environment).filter(([k,v])=>ENV_PATHS.has(k.toLowerCase())&&typeof v==="string"&&v).map(([k,v])=>["env:"+k.toLowerCase(),v]));
  const initial={vars:envVars,cwd:slash(cwd??""),stack:[]};

  function statement(text,ctx,depth){
    if(depth>20)return unknown();
    text=text.trim();
    if(!text||text.startsWith("#"))return normal();
    const assign=/^\$([a-z_][a-z0-9_]*)\s*=\s*([\s\S]+)$/i.exec(text);
    if(assign){
      // A simple local variable binding does not touch the filesystem.
      // Do not evaluate a RHS command, expression or subexpression.
      const rhs=words(assign[2],ctx.vars);
      if(!rhs||rhs.length!==1||/^\s*[&@]/.test(assign[2]))return unknown();
      const raw=assign[2].trim();
      if(!/^(?:"[\s\S]*"|'[\s\S]*'|\$[a-z_][a-z0-9_]*(?:\b|$)|-?\d+(?:\.\d+)?)$/i.test(raw))return unknown();
      if(["erroractionpreference","psdefaultparametervalues","executioncontext","profile","home","pid"].includes(assign[1].toLowerCase()))return unknown();
      ctx.vars.set(assign[1].toLowerCase(),rhs[0]);
      return normal();
    }
    if(/^if\s*\(/i.test(text)){
      const cond=groupAt(text,text.indexOf("("));
      if(!cond)return unknown();
      const rest=text.slice(cond.end).trim();
      const block=groupAt(rest,0);
      if(!block||rest[0]!=="{")return unknown();
      const condition=statement(cond.body,clone(ctx),depth+1);
      if(!condition.handled||condition.reason)return condition;
      // Only a known test/read condition may use this branch handler.
      const condWords=words(cond.body,ctx.vars);
      if(!condWords||!READ_COMMANDS.has(condWords[0].toLowerCase()))return unknown();
      const yes=clone(ctx),no=clone(ctx);
      const y=sequence(block.body,yes,depth+1);
      if(!y.handled||y.reason)return y;
      const tail=rest.slice(block.end).trim();
      if(tail){
        if(!/^else\s*\{/i.test(tail))return unknown();
        const other=groupAt(tail,tail.indexOf("{"));
        if(!other||tail.slice(other.end).trim())return unknown();
        const n=sequence(other.body,no,depth+1);
        if(!n.handled||n.reason)return n;
      }
      merge(ctx,yes,no);return normal();
    }
    const stages=splitTop(text,"pipeline");
    if(!stages)return unknown();
    if(stages.length>1){
      for(const stage of stages){const r=command(stage,ctx);if(!r.handled||r.reason)return r;}
      return normal();
    }
    return command(text,ctx);
  }

  function command(text,ctx){
    // PowerShell stream redirects are explicit destinations, not a reason
    // to scan unrelated input paths for write-like words.
    let quote="",depth=0,cut=-1,stream="";
    for(let i=0;i<text.length;i++){
      const ch=text[i];
      if(quote){if(ch===quote){if(text[i+1]===quote)i++;else quote="";}continue;}
      if(ch==="'"||ch==='"'){quote=ch;continue;}
      if("({[".includes(ch))depth++;
      if(")}]".includes(ch))depth--;
      if(ch===">"&&depth===0){
        cut=i;const prev=text[i-1];
        if(prev&&/[1-6*]/.test(prev)&&(i===1||/\s/.test(text[i-2]))){cut=i-1;stream=prev;}
        let start=i+1;if(text[start]===">")start++;
        const tail=text.slice(start).trim();
        if(/^&[1-6]$/.test(tail)&&stream){text=text.slice(0,cut).trim();break;}
        const target=words(tail,ctx.vars);
        if(!target||target.length!==1)return unknown();
        const reason=checks.repoEntry?.(normalizePath(target[0],ctx.cwd),"add");
        if(reason)return approval(reason);
        if(unsafeDestination(target[0],ctx,checks))return protectedResult(target[0]);
        text=text.slice(0,cut).trim();break;
      }
    }
    const projection=/^([a-z%?][a-z0-9_%?-]*)\s+(\{[\s\S]*\})$/i.exec(text.trim());
    if(projection&&PIPELINE_PROJECTIONS.has(projection[1].toLowerCase())){
      return readProjection(projection[2])?normal():unknown();
    }
    const a=words(text,ctx.vars);
    if(!a||!a.length)return unknown();
    const invoked=a[0]==="&";
    if(invoked)a.shift();
    if(!a.length)return unknown();
    const executable=a.shift();
    const literalCommand=/^[a-z%?][a-z0-9_%?-]*$/i.test(executable);
    const exe=slash(executable).split("/").pop().toLowerCase().replace(/\.exe$/,"");
    if(!exe)return unknown();
    if(a.some(x=>/^-(?:out|pipeline|error|warning|information)variable(?::|$)/i.test(x)||/^--%$/.test(x)))return unknown();
    if(DANGEROUS_COMMANDS.has(exe))return approval("Dolaylı, oturum dışı veya dinamik komut için özel onay gerekli: "+exe);
    if(literalCommand&&READ_COMMANDS.has(exe))return normal();
    if(exe==="git"&&checks.gitPush(a))return approval("Uzak depoya gönderim için açık onay gerekli.");
    if(exe==="git"&&typeof checks.gitRead==="function"&&checks.gitRead(a))return normal();
    if(literalCommand&&["set-location","cd","chdir","sl","push-location","pushd","pop-location","popd"].includes(exe)){
      if(["pop-location","popd"].includes(exe)){if(!ctx.stack.length)return unknown();ctx.cwd=ctx.stack.pop();return normal();}
      const dest=a[0]&&/^-literalpath$|^-path$/i.test(a[0])?a[1]:a[0];
      if(!dest||a.length>(dest===a[0]?1:2))return unknown();
      if(["push-location","pushd"].includes(exe))ctx.stack.push(ctx.cwd);
      ctx.cwd=normalizePath(dest,ctx.cwd);return normal();
    }
    if(literalCommand&&(COPY_COMMANDS.has(exe)||MOVE_COMMANDS.has(exe)||WRITE_COMMANDS.has(exe)))return inspectMutation(exe,a,ctx,checks);
    if(/^(?:python(?:[23](?:\.\d+)?)?|py|node|bash|sh|pwsh|powershell)$/.test(exe))return inspectInterpreter(exe,a,ctx,checks);
    // Unrecognized executables and commands are not treated as read-only.
    // An ordinary command with no protected argument is passed to the same
    // legacy/native checks individually, not conflated with earlier reads.
    if (/^ff(?:mpeg|probe)(?:\.exe)?$/i.test(executable) && a.length===1 && a[0]==="-version")return normal();
    // A command name is not an implicit write target inside cwd.
    if(/[\\/]/.test(executable)&&sensitiveOperand(executable,ctx,checks)&&!(ctx.cwd&&unsafeDestination(".",ctx,checks)&&!/^(?:[a-z]:\/|\/|@ENV:)/i.test(slash(executable))))return protectedResult(executable);
    for(let i=0;i<a.length;i++){
      const m=/^(-{1,2}[a-z][a-z0-9_-]*)(?:=(.*))?$/i.exec(a[i]);
      if(m&&checks.isWriteOption(m[1])){
        const p=m[2]??a[i+1];
        if(p===undefined||unsafeDestination(p,ctx,checks))return protectedResult(p??"belirsiz çıktı");
      }
    }
    const legacy=checks.legacy(text);
    if(legacy)return approval(legacy);
    if(ctx.cwd&&unsafeDestination(".",ctx,checks))return approval(checks.retryWorkdir(ctx.cwd));
    return invoked?unknown():normal();
  }
  function sequence(text,ctx,depth){
    const parts=splitTop(text,"statements");
    if(!parts)return unknown();
    for(const part of parts){
      if(part.conditional){
        // A command after && or || may not run. Preserve both possible
        // bindings/directories instead of assuming a write target is safe.
        const before=clone(ctx),after=clone(ctx);
        const r=statement(part.text,after,depth);
        if(!r.handled||r.reason)return r;
        merge(ctx,before,after);
      }else{
        const r=statement(part.text,ctx,depth);
        if(!r.handled||r.reason)return r;
      }
    }
    return normal();
  }
  return sequence(source,initial,0);
}

module.exports={inspectPowerShell};
