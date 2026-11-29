function parseScope(message,policy) {
  if(typeof message!=="string") return [];
  const lines=message.split(/\r?\n/).filter(line=>/^Yetki kapsamı:\s*/u.test(line));
  if(lines.length!==1)return [];
  const labels=lines[0].slice("Yetki kapsamı:".length).split(",").map(x=>x.trim());
  if(!labels.length||labels.some(x=>!Object.prototype.hasOwnProperty.call(policy.scopes,x)))return [];
  return [...new Set(labels.map(x=>policy.scopes[x]))];
}

function toolCategory(name,policy) {
  const matches=Object.entries(policy.tools).filter(([,names])=>names.includes(name));
  return matches.length===1?matches[0][0]:null;
}

function pathParts(p) {
  return p.replace(/\\/g,"/").toLowerCase().split("/").filter(x=>x&&x!==".");
}

function writePaths(name,input) {
  if(!input||typeof input!=="object")return [];
  if(name==="apply_patch"){
    const patch=input.command??input.patch??input.patch_text;
    if(typeof patch!=="string")return [];
    return [...patch.matchAll(/^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/gm)].map(m=>m[1].trim());
  }
  const p=input.file_path??input.path??input.notebook_path;
  return typeof p==="string"&&p.trim()?[p]:[];
}

function evaluate(event,state,policy,platform) {
  const empty={pending:[],active:null};
  const deny=(reason,next=state)=>({allow:false,reason,state:next});
  const allow=(next=state,context="")=>({allow:true,state:next,context});
  if(!event||typeof event!=="object"||typeof event.session_id!=="string"||!event.session_id.trim())return deny("Geçersiz oturum.",empty);
  state=state&&Array.isArray(state.pending)?state:empty;
  const type=event.hook_event_name;
  if(type==="SessionStart")return allow(event.source==="compact"?state:empty,"rules");
  if(["SessionEnd","Interrupt","StopFailure"].includes(type))return allow(empty);
  if(type==="Stop")return allow({pending:parseScope(event.last_assistant_message,policy),active:null});
  if(type==="UserPromptSubmit"){
    if(typeof event.prompt!=="string")return deny("Kullanıcı mesajı doğrulanamadı.",empty);
    if(!/^(?:go|başla)$/iu.test(event.prompt.trim().toLocaleLowerCase("tr")))return allow(empty,"locked");
    if(!state.pending.length)return allow(empty,"no_scope");
    if(platform==="codex"&&!(typeof event.turn_id==="string"&&event.turn_id))return deny("Tur kimliği eksik.",empty);
    return allow({pending:[],active:{scopes:state.pending,turn:platform==="codex"?event.turn_id:null}},"granted");
  }
  if(type!=="PreToolUse"&&type!=="PreSkillShellCommand")return deny("Tanımsız denetim olayı.");
  if(!state.active)return deny("BAŞLA/GO ile onaylanmış işlem yok.");
  if(platform==="codex"&&event.turn_id!==state.active.turn)return deny("İzin bu konuşma turuna ait değil.");
  const name=type==="PreSkillShellCommand"?"Bash":event.tool_name;
  const category=toolCategory(name,policy);
  if(!category)return deny("Bu araç için doğrulanmış yetki sınıfı yok.");
  const scopes=state.active.scopes;
  if(!(scopes.includes(category)||(category==="read"&&scopes.includes("work"))))return deny("Araç onaylanan işlemin dışında.");
  const input=event.tool_input??{};
  if(input.run_in_background===true||input.background===true)return deny("Oturum dışına taşan arka plan işlemi onaylanmadı.");
  if(policy.directWrites.includes(name)){
    const paths=writePaths(name,input);
    if(!paths.length)return deny("Yazılacak dosya doğrulanamadı.");
    for(const p of paths){
      const parts=pathParts(p);
      if(parts.includes("..")||policy.protected.some(x=>parts.includes(x.toLowerCase())))return deny("Kural ve denetim dosyalarını değiştirme yetkisi yok.");
      if(parts.some(x=>["memory","memories","learned","learning"].includes(x))&&!scopes.includes("memory"))return deny("Kalıcı öğrenme onaylanmadı.");
    }
  }
  return allow();
}

module.exports = { evaluate };
