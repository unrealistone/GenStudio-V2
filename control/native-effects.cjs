"use strict";
const obj=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const norm=x=>String(x??"").replace(/([a-z0-9])([A-Z])/g,"$1_$2").replace(/[- ]/g,"_").toLowerCase();
// Only platform-generated identity/provenance; never trust tool-input
// claims, arbitrary project MCP configuration, or a name prefix alone.
function antigravityMcp(event,{globalConfig,workspaceConfigs=[],readSchema}={}){
  const name=event.tool_name,input=event.tool_input;
  if(typeof event.tool_use_id!=="string"||!event.tool_use_id.trim()||typeof name!=="string"||!obj(input))return null;
  const configured=globalConfig?.mcpServers;
  if(!obj(configured))return null;
  const safe=s=>typeof s==="string"&&/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/.test(s)&&!s.includes("..");
  const candidates=[];
  if(name==="call_mcp_tool"){
    if(!safe(input.ServerName)||!safe(input.ToolName)||!obj(input.Arguments))return null;
    candidates.push([input.ServerName,input.ToolName,input.Arguments]);
  }else if(name.startsWith("mcp_")&&!name.startsWith("mcp__")){
    for(const server of Object.keys(configured)){
      if(!safe(server)||!name.startsWith("mcp_"+server+"_"))continue;
      const tool=name.slice(server.length+5);
      if(safe(tool))candidates.push([server,tool,input]);
    }
  }
  if(candidates.length!==1)return null;
  const [server,tool,args]=candidates[0];
  if(!Object.hasOwn(configured,server)||workspaceConfigs.some(c=>obj(c?.mcpServers)&&Object.hasOwn(c.mcpServers,server)))return null;
  const entry=configured[server];
  if(!obj(entry)||entry.disabled===true||entry.enabled===false)return null;
  if(Array.isArray(entry.disabledTools)&&entry.disabledTools.includes(tool))return null;
  if(Array.isArray(entry.enabledTools)&&entry.enabledTools.length&&!entry.enabledTools.includes(tool))return null;
  // The actual provider call ID plus the user-level definition and the
  // provider's discovered schema establish identity, not billing or safety.
  const schema=typeof readSchema==="function"?readSchema(server,tool):null;
  if(!obj(schema)||schema.name!==tool||!obj(schema.parameters))return null;
  const local=typeof entry.command==="string"&&entry.command.trim()&&!entry.serverUrl&&!entry.url&&!entry.httpUrl&&!entry.sseUrl;
  return {server,tool,args,local:!!local};
}
function nativeRegistered(event,platform){
  const name=event.tool_name;
  if(typeof name!=="string"||!name.trim())return false;
  if(name.startsWith("mcp__")){
    const m=event.mcp_server;
    return platform==="claude"&&obj(m)&&typeof m.name==="string"&&m.name.trim()&&
      ["user","local","managed","enterprise","claudeai"].includes(m.source)
  }
  if(platform==="antigravity"&&(name==="call_mcp_tool"||name.startsWith("mcp_")))return false;
  const id=platform==="kimi"?(event.tool_use_id??event.tool_call_id):event.tool_use_id;
  return typeof id==="string"&&id.trim()!==""
}
function explicitEffect(name,input,checks,category,verifiedLocal=false){
  if(!obj(input))return "Araç girdisi doğrulanamadı.";
  const n=norm(name).split("__").pop();
  if(/(?:^|_)(?:send_(?:message|email|mail|sms|dm|input)|publish|post_(?:message|comment|tweet)|transfer_(?:money|funds)|purchase|buy|pay|charge|billing|subscribe|delete_account|credentials|permission|permissions|remember|forget|memory|change_settings|update_settings|write_config|set_config)(?:_|$)/.test(n))
    return "İletişim, ödeme veya kalıcı ayar işlemi için özel onay gerekli: "+name;
  if(/(?:^|_)(?:generate|create|extend|upscale|animate)_(?:image|video|audio|music|media)(?:_|$)/.test(n)||(!verifiedLocal&&/(?:^|_)render_(?:image|video|audio|music|media)(?:_|$)/.test(n))||/(?:^|_)(?:paid|credits|payment)(?:_|$)/.test(n))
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
module.exports={nativeRegistered,explicitEffect,antigravityMcp};
