"use strict";
// Small MCP stdio adapter, not an agent orchestrator. Standard client-side
// elicitation provides real user replies; no prompt rewriting or browser.
const readline=require("node:readline");
const {workshop}=require("./workshop.cjs");
const VERSION="2025-11-25";
const obj=(properties,required=Object.keys(properties))=>({type:"object",properties,required,additionalProperties:false});
const str={type:"string"};
const tool=(name,description,inputSchema)=>({name,description,inputSchema});
const TOOLS=[
 tool("open_project","Open one real user project form with the existing schema. Pass the user's exact request; proposal contains optional topic-specific choices, not approvals.",obj({request:str,proposal:{type:"object"}},["request"])),
 tool("prepare","Prepare the approved local project; install needed existing local dependencies and return actual capabilities.",obj({id:str})),
 tool("approve_plan","Show the actual shared production plan to the user once; publish only after an affirmative form response.",obj({id:str,proposal:{type:"object"}})),
 tool("execute","Execute a registered production operation under the approved plan. No arbitrary shell or cloud fallback.",obj({id:str,request:{type:"object"}})),
 tool("status","Read existing project and checked progress without invoking a model.",obj({id:str})),
 tool("context","Read only the selected actual phase context.",obj({id:str,phase:str})),
 tool("read_source","Retrieve actual public source text and store it for factual validation.",obj({id:str,url:str})),
 tool("prepare_part","Prepare an actual production input or select its registered operator after plan approval.",obj({id:str,request:{type:"object"}})),
 tool("write_artifact","Write a project-local research record or approved production input/output, never system records.",obj({id:str,relative:str,content:{}}))
];
function serve(ops,{input=process.stdin,output=process.stdout}={}){
 let client=null,version=VERSION,seq=0,busy=false,closed=false;
 const pending=new Map();
 const send=x=>{if(!closed)output.write(JSON.stringify({jsonrpc:"2.0",...x})+"\n");};
 const fail=(id,code,message)=>send({id,error:{code,message}});
 const result=(id,value)=>send({id,result:value});
 const toolResult=(id,value,isError=false)=>result(id,{content:[{type:"text",text:JSON.stringify(value)}],isError});
 function ask(message,requestedSchema){
  if(!client?.elicitation||Object.keys(client.elicitation).length&&!Object.hasOwn(client.elicitation,"form"))throw Error("Bu istemci MCP form etkileşimini desteklemiyor. Onay oluşturulmadı.");
  const id="elicitation-"+(++seq);
  return new Promise((resolve,reject)=>{
   pending.set(id,{resolve,reject});
   send({id,method:"elicitation/create",params:{...(version==="2025-11-25"?{mode:"form"}:{}),message,requestedSchema}});
  });
 }
 async function dispatch(m){
  if(m.jsonrpc!=="2.0")return;
  if(!m.method&&pending.has(m.id)){
   const p=pending.get(m.id);pending.delete(m.id);
   if(m.error)p.reject(Error("İstemci form isteğini reddetti."));else p.resolve(m.result);
   return;
  }
  if(m.method==="notifications/cancelled"){
   for(const p of pending.values())p.reject(Error("Kullanıcı etkileşimi iptal edildi."));
   pending.clear();return;
  }
  if(!Object.hasOwn(m,"id"))return;
  if(m.method==="initialize"){
   client=m.params?.capabilities??{};
   version=["2025-11-25","2025-06-18"].includes(m.params?.protocolVersion)?m.params.protocolVersion:VERSION;
   return result(m.id,{protocolVersion:version,capabilities:{tools:{}},serverInfo:{name:"genstudio-workshop",version:"0.1.0"}});
  }
  if(m.method==="ping")return result(m.id,{});
  if(!client)return fail(m.id,-32002,"Initialize required.");
  if(m.method==="tools/list")return result(m.id,{tools:TOOLS});
  if(m.method!=="tools/call")return fail(m.id,-32601,"Method not found.");
  const name=m.params?.name,args=m.params?.arguments??{};
  const def=TOOLS.find(t=>t.name===name);
  if(!def||!args||typeof args!=="object"||Array.isArray(args)||Object.keys(args).some(k=>!Object.hasOwn(def.inputSchema.properties,k))||def.inputSchema.required.some(k=>!Object.hasOwn(args,k)))return fail(m.id,-32602,"Invalid tool arguments.");
  if(busy)return toolResult(m.id,{error:"Başka atölye işlemi sürüyor; aynı işlemi tekrarlama."},true);
  busy=true;
  try{
   const method={open_project:"open",prepare:"prepare",approve_plan:"plan",execute:"run",status:"status",context:"context",prepare_part:"part",write_artifact:"write",read_source:"source"}[name];
   toolResult(m.id,await ops[method](args,ask));
  }catch(e){toolResult(m.id,{ok:false,error:String(e.message).slice(0,1500)},true);}
  finally{busy=false;}
 }
 const rl=readline.createInterface({input,crlfDelay:Infinity});
 rl.on("line",line=>{try{void dispatch(JSON.parse(line)).catch(()=>{});}catch{fail(null,-32700,"Parse error.");}});
 rl.on("close",()=>{closed=true;for(const p of pending.values())p.reject(Error("İstemci bağlantısı kapandı."));pending.clear();});
 return rl;
}
if(require.main===module)serve(workshop());
module.exports={serve,TOOLS};
