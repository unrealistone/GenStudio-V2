"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),os=require("node:os"),crypto=require("node:crypto");
const {PassThrough}=require("node:stream");
const {workshop,localEnv}=require("./workshop.cjs");
const {formSchema,responseValues,accepted}=require("./contract.cjs");
const {compile}=require("./plan.cjs");
const {check}=require("./native-guard.cjs");
const {serve}=require("./mcp.cjs");
const form={id:"11111111-1111-4111-8111-111111111111",kind:"script",title:"Test",request:"Test metni",fields:[
{id:"topic",type:"text",label:"Konu",initial:"Test"},
{id:"visuals",type:"multi",label:"Görseller",initial:["A"],options:[{value:"A"},{value:"B"}],custom:"append"},
{id:"duration",type:"range",label:"Süre",initial:null,auto:true,min:1,max:60},
{id:"budget",type:"range",label:"Bütçe",initial:0,min:0,max:10}]};
const yes={action:"accept",content:{confirm:true}},no={action:"decline"};
const forms={createForm:()=>form,approve:(f,raw)=>({formId:f.id,kind:f.kind,request:f.request,values:JSON.parse(raw).values}),productionSpec:a=>({kind:a.kind,projectForm:a.formId,approvedForm:a}),brief:()=>form.request};
const proposal={steps:[{id:"story",role:"script",operation:"creative:script",goal:"Test",method:"Senaryo",decisions:["Kısa anlatım"],inputs:["script/story-draft.json"],outputs:["01_story_radio.json"],acceptance:[{measure:"Metin",target:"Test"}]}]};
const digest=x=>crypto.createHash("sha256").update(JSON.stringify(x)).digest("hex");
const roadmap={lock:(approval,p)=>{const plan={approval,steps:p.steps,plannedCost:0};return {...plan,sha256:digest(plan)};},publish:(w,p)=>fs.writeFileSync(path.join(w,"roadmap.lock.json"),JSON.stringify(p))};
async function main(){
 assert.equal(responseValues(form,no),null);
 assert.equal(responseValues(form,{action:"accept",content:{confirm:"true"}}),null);
 assert.deepEqual(responseValues(form,{action:"accept",content:{confirm:true,visuals:["B"],visuals__custom:"C\nB",duration:0}}).visuals,["B","C"]);
 assert.equal(responseValues(form,{action:"accept",content:{confirm:true,duration:0}}).duration,null);
 assert.throws(()=>responseValues(form,{action:"accept",content:{confirm:true,unknown:1}}));
 assert.equal(compile({formId:form.id},proposal,[]).steps[0].maxCost,0);
 assert.throws(()=>compile({formId:form.id},{steps:[{...proposal.steps[0],operation:"render@missing"}]},[]));
 assert.equal(localEnv("/test").GENSTUDIO_MODAL_BRIDGE,"0");
 assert.equal(check("Read",{file_path:"job.json"}),null);
 assert.ok(check("Write",{file_path:"job.json"}));
 assert.ok(check("Bash",{command:"python tools/production_run.py execute"}));
 const root=fs.mkdtempSync(path.join(os.tmpdir(),"genstudio-workshop-test-"));
 try{
 let setups=0,productions=0;
 const runner={setup:async()=>{setups++;return {ok:true};},prepare:async(job,home)=>{const w=path.join(home,"Projects","test");fs.mkdirSync(w,{recursive:true});fs.writeFileSync(path.join(w,"job.json"),JSON.stringify(job));return {ok:true,workspace:w};},catalog:async()=>[],status:async()=>({ok:true}),artifact:async()=>{productions++;return {ok:true};},run:async()=>{productions++;return {ok:true};}};
 const w=workshop({root,home:path.join(root,"jobs-home"),forms,roadmap,runner});
 assert.equal((await w.open({request:"test"},async()=>no)).approved,false);
 assert.equal(setups,0);
 const {id}=await w.open({request:"test"},async(_,schema)=>{assert.equal(schema.properties.confirm.default,false);return yes;});
 await assert.rejects(w.run({id,request:{operation:"story"}}));
 const ready=await w.prepare({id});
 assert.equal((await w.prepare({id})).cached,true);assert.equal(setups,1);
 await assert.rejects(w.write({id,relative:"script/story-draft.json",content:"test"}));
 assert.equal((await w.plan({id,proposal},async()=>no)).approved,false);
 await assert.rejects(w.run({id,request:{operation:"story"}}));assert.equal(productions,0);
 assert.equal((await w.plan({id,proposal},async()=>yes)).approved,true);
 for(const relative of ["job.json","script/sources/x.json","script/../job.json","script/CON","script/unplanned.txt"])await assert.rejects(w.write({id,relative,content:"test"}));
 await w.write({id,relative:"script/story-draft.json",content:{draft:true}});
 assert.equal((await w.run({id,request:{operation:"story",source:"script/story-draft.json"}})).ok,true);
 assert.equal(productions,1);
 fs.writeFileSync(path.join(ready.workspace,"roadmap.lock.json"),"{}");
 await assert.rejects(w.run({id,request:{operation:"story"}}));assert.equal(productions,1);
 fs.writeFileSync(path.join(ready.workspace,"job.json"),"{}");await assert.rejects(w.prepare({id}));
 }finally{fs.rmSync(root,{recursive:true,force:true});}
 const input=new PassThrough(),output=new PassThrough(),received=[];let line="";
 output.on("data",b=>{line+=b.toString();let n;while((n=line.indexOf("\n"))>=0){received.push(JSON.parse(line.slice(0,n)));line=line.slice(n+1);}});
 const send=m=>input.write(JSON.stringify({jsonrpc:"2.0",...m})+"\n");
 const tick=()=>new Promise(r=>setImmediate(r));
 const rl=serve({open:async(_,ask)=>({approved:accepted(await ask("Test",formSchema(form)))})},{input,output});
 try{
 send({id:1,method:"initialize",params:{protocolVersion:"2025-11-25",capabilities:{elicitation:{form:{}}}}});
 send({id:2,method:"tools/call",params:{name:"open_project",arguments:{request:"test"}}});await tick();
 const ask=received.find(x=>x.method==="elicitation/create");assert.ok(ask);assert.equal(ask.params.mode,"form");assert.ok(!received.find(x=>x.id===2));
 send({id:ask.id,result:no});await tick();assert.equal(JSON.parse(received.find(x=>x.id===2).result.content[0].text).approved,false);
 send({id:3,method:"tools/call",params:{name:"open_project",arguments:{request:"test"}}});await tick();
 send({id:received.filter(x=>x.method==="elicitation/create").at(-1).id,result:yes});await tick();
 assert.equal(JSON.parse(received.find(x=>x.id===3).result.content[0].text).approved,true);
 send({id:4,method:"initialize",params:{capabilities:{}}});
 send({id:5,method:"tools/call",params:{name:"open_project",arguments:{request:"test"}}});await tick();assert.equal(received.find(x=>x.id===5).result.isError,true);
 }finally{rl.close();input.end();output.end();}
 console.log("Workshop tests: PASS (mocked local production runner).");
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
module.exports={main};
