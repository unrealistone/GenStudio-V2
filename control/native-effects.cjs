"use strict";
const obj=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const norm=x=>String(x??"").replace(/([a-z0-9])([A-Z])/g,"$1_$2").replace(/[- ]/g,"_").toLowerCase();
function nativeRegistered(event,platform){
  const id=event.tool_use_id??(platform==="kimi"?event.tool_call_id:undefined);
  if(typeof id!=="string"||!id.trim()||typeof event.tool_name!=="string"||!event.tool_name.trim())return false;
  // If the provider explicitly reports an unverified source, do not treat
  // its dispatch as verification. Missing optional metadata is not proof
  // of an unknown tool; native policy and the agent's rule check still apply.
  const source=event.mcp_server?.source;
  if(typeof source==="string"&&["unknown","untrusted","unverified"].includes(source.toLowerCase()))return false;
  return true;
}
function operation(name,input){
  if(name==="call_mcp_tool"){
    if(!obj(input)||typeof input.ServerName!=="string"||typeof input.ToolName!=="string"||
       !input.ServerName.trim()||!input.ToolName.trim()||/[\\/]/.test(input.ServerName)||input.ServerName.includes("..")||!obj(input.Arguments))return null;
    return {name:input.ToolName,input:input.Arguments,external:true};
  }
  return {name:name.split("__").pop(),input,external:/^mcp_/.test(name)};
}
function explicitEffect(name,input,checks,category,internalMessage=false){
  const op=operation(name,input);
  if(!op||!obj(op.input))return "Araç girdisi doğrulanamadı.";
  const n=norm(op.name);
  if(!internalMessage&&/(?:^|_)(?:send_(?:message|email|mail|sms|dm|input)|publish|post_(?:message|comment|tweet)|transfer_(?:money|funds)|purchase|buy|pay|charge|subscribe|delete_account|remember|forget|(?:write|create|update|delete|clear|set|save|add|remove|change)_(?:memory|memories|credentials|permission|permissions|billing|settings|config)|schedule)(?:_|$)/.test(n))
    return "İletişim, ödeme, zamanlanmış iş veya kalıcı ayar için özel onay gerekli: "+name;
  // A tool's name is not a price or a billing meter. Ordinary generation
  // and render operations remain subject to RULES.md #5 and native limits.
  // Only an explicit request for extra credit or paid execution is gated.
  const writes=category==="write"||/(?:^|_)(?:write|edit|save|update|delete|remove|move|rename|overwrite|create_file|export)(?:_|$)/.test(n);
  let count=0, paidRequested=false;
  function walk(x,depth){
    if(depth>20||++count>10000)return "Araç hedefleri doğrulanamadı.";
    if(Array.isArray(x)){for(const v of x)if(obj(v)||Array.isArray(v)){const r=walk(v,depth+1);if(r)return r}return null}
    if(!obj(x))return null;
    for(const [k0,v] of Object.entries(x)){
      const k=norm(k0);
      if(/^(?:bypass_sandbox|dangerously_disable_sandbox|bypass_permissions|disable_sandbox|is_daemon|detached|detach)$/.test(k)&&v===true)return "Sandbox veya oturum dışı işlem için özel onay gerekli.";
      if(k==="sandbox_permissions"&&v==="require_escalated")return "Sandbox dışı erişim için özel onay gerekli.";
      if(/^(?:purchase_credits|enable_billing)$/.test(k)&&v===true)return "Kredi satın alma veya faturalandırma değişikliği ayrı açık yetki gerektirir.";
      if(/^(?:allow_overage|allow_paid|paid|use_paid_credits)$/.test(k)&&v===true&&!checks.paidAllowed)paidRequested=true;
      if(/^(?:output_path|output_file|output_dir|output_directory|out_path|out_file|out_dir|destination|destination_path|destination_dir|target_path|save_path|save_to|export_path|export_dir|write_path|new_path|scratch_dir|cache_dir|log_file|result_path|report_file|image_name)$/.test(k)||(writes&&/^(?:path|paths|file_path|file_paths|directory|file|files|target)$/.test(k))){
        for(const p of Array.isArray(v)?v:[v])if(typeof p==="string"&&(checks.protected(p)||checks.persistent(p)))return "Korunan veya kalıcı hedef için özel onay gerekli: "+p.slice(0,180);
      }
      if(obj(v)||Array.isArray(v)){const r=walk(v,depth+1);if(r)return r}
    }
    return null
  }
  return walk(input,0)||(paidRequested?"Ek ücret veya kredi isteği için maliyet kuralı geçerli.":null)
}
module.exports={nativeRegistered,explicitEffect};
