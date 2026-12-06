"use strict";
const obj=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const norm=x=>String(x??"").replace(/([a-z0-9])([A-Z])/g,"$1_$2").replace(/[- ]/g,"_").toLowerCase();
// Only platform-generated identity/provenance; never trust tool-input
// claims, arbitrary project MCP configuration, or a name prefix alone.
function nativeRegistered(event,platform){
  const name=event.tool_name;
  if(typeof name!=="string"||!name.trim())return false;
  if(name.startsWith("mcp__")){
    const m=event.mcp_server;
    return platform==="claude"&&obj(m)&&typeof m.name==="string"&&m.name.trim()&&
      ["user","local","managed","enterprise","claudeai"].includes(m.source)
  }
  if(platform==="antigravity"&&(name==="call_mcp_tool"||name.startsWith("mcp_")))return false;
  return typeof event.tool_use_id==="string"&&event.tool_use_id.trim()!==""
}
function explicitEffect(name,input,checks,category){
  if(!obj(input))return "Araç girdisi doğrulanamadı.";
  const n=norm(name).split("__").pop();
  if(/(?:^|_)(?:send_(?:message|email|mail|sms|dm|input)|publish|post_(?:message|comment|tweet)|transfer_(?:money|funds)|purchase|buy|pay|charge|billing|subscribe|delete_account|credentials|permission|permissions|remember|forget|memory|change_settings|update_settings|write_config|set_config)(?:_|$)/.test(n))
    return "İletişim, ödeme veya kalıcı ayar işlemi için özel onay gerekli: "+name;
  if(/(?:^|_)(?:generate|render|create|extend|upscale|animate)_(?:image|video|audio|music|media)(?:_|$)/.test(n)||/(?:^|_)(?:paid|credits|payment)(?:_|$)/.test(n))
    return "Ücret veya kredi tüketimi doğrulanmadan üretim başlatılamaz: "+name;
  const read=category==="read"||(/^(?:get|list|read|inspect|find|search|query|describe|fetch|view|preview|check|status)(?:_|$)/.test(n)&&!/(?:^|_)(?:write|save|delete|remove|update|publish|send|create|modify|execute|install|reset|upload|commit|push)(?:_|$)/.test(n));
  let count=0;
  function walk(x,depth){
    if(depth>8||++count>1000)return "Araç hedefleri doğrulanamadı.";
    if(Array.isArray(x)){for(const v of x)if(obj(v)||Array.isArray(v)){const r=walk(v,depth+1);if(r)return r}return null}
    if(!obj(x))return null;
    for(const [k0,v] of Object.entries(x)){
      const k=norm(k0);
      if(/^(?:bypass_sandbox|dangerously_disable_sandbox|bypass_permissions|disable_sandbox)$/.test(k)&&v===true)return "Sandbox veya izin koruması için özel onay gerekli.";
      if(k==="sandbox_permissions"&&v==="require_escalated")return "Sandbox dışı erişim için özel onay gerekli.";
      if(/^(?:output_path|output_file|output_dir|destination|destination_path|target_path|save_path|save_to|export_path|write_path|new_path)$/.test(k)||(!read&&/^(?:path|paths|file_path|file_paths|directory|file|files|target)$/.test(k))){
        for(const p of Array.isArray(v)?v:[v])if(typeof p==="string"&&(checks.protected(p)||checks.persistent(p)))return "Korunan veya kalıcı hedef için özel onay gerekli: "+p.slice(0,180)
      }
      if(obj(v)||Array.isArray(v)){const r=walk(v,depth+1);if(r)return r}
    }
    return null
  }
  return walk(input,0)
}
module.exports={nativeRegistered,explicitEffect};
