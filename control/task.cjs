"use strict";
// Session state is owned by the user-prompt hook. A submitted form grants one task.
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const consent = require("./approval.cjs");

const hash = s => crypto.createHash("sha256").update(String(s)).digest("hex");
const dir = () => path.join(os.homedir(), ".genstudio", "sessions");
const fileFor = (platform, root, session) => path.join(dir(), hash(platform + "\0" + root + "\0" + session) + ".json");

function load(file) { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return {}; } }
function save(file, state) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = file + "." + process.pid + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(state), { mode: 0o600 });
  fs.renameSync(tmp, file);
}

function ownText(text) {
  return String(text ?? "")
    .replace(/```[\s\S]*?(?:```|$)/g, " ")
    .replace(/`[^`\n]*`/g, " ")
    .replace(/^\s*>.*$/gm, " ")
    .replace(/"[^"\n]*"|“[^”\n]*”/g, " ");
}
function commands(text) {
  const s = ownText(text);
  return {
    stop: /^\s*(?:dur|iptal|stop|cancel)\s*[.!]?\s*$/i.test(s),
  };
}

// Critique-only requests ("metni oku, eleştir") must not turn into edits or production (madde 3).
function review(text) {
  const s = String(text).toLocaleLowerCase("tr");
  return /\b(?:eleştir\w*|elestir\w*|kritik|değerlendir\w*|degerlendir\w*|yorumla\w*|incele\w*)\b/.test(s)
    && !/\b(?:düzelt\w*|duzelt\w*|yeniden yaz\w*|değiştir\w*|degistir\w*|uygula\w*|üret\w*|uret\w*|yap\b|yapın|oluştur\w*|ekle\w*|sil\w*|güncelle\w*)\b/.test(s);
}

// Returns {state, started:boolean, continued:boolean}
function onPrompt(state, text, describe) {
  const next = { ...state };
  const c = commands(text);
  if (c.stop) return { state: { ...next, active:null, form:null, formInteraction:null,formCall:null,repo:false }, started:false, continued:false };
  const forms = require("./project-form.cjs");
  const request=String(text??"").trim();
  const newTask=/^\s*(?:yeni\s+(?:iş|görev|proje)|new\s+(?:task|project))(?=\s|:|$)/i.test(request);
  const maintenanceSwitch=next.active&&!next.active.closed&&next.active.approval?.kind!=="maintenance"&&forms.kindOf(request)==="maintenance";
  if(newTask||maintenanceSwitch){
    next.active=null;next.form=null;next.formDisplay=null;next.formDraft=null;next.formInteraction=null;next.formCall=null;next.repo=false;
  }
  if(next.active?.pendingRoadmap&&!next.active.closed){
    const active=next.active;
    if(consent.confirmed(request)){
      next.active={...active,roadmap:active.pendingRoadmap,pendingRoadmap:null,previousRoadmap:null,planFeedback:null,discussion:false,stopNudged:false};
      return {state:next,started:false,planApproved:true,continued:true};
    }
    if(consent.revise(request)){
      next.active={...active,previousRoadmap:active.roadmap??active.previousRoadmap,roadmap:null,pendingRoadmap:null,discussion:false,stopNudged:false,planFeedback:request};
      return {state:next,started:false,planRevision:true,continued:true};
    }
    return {state:next,started:false,awaitingPlan:true,continued:false};
  }
  let submission;
  try{submission=JSON.parse(request);}catch{}
  if(submission&&Object.hasOwn(submission,"widgetRevision")){
    const display=next.formDisplay;
    if(!next.form||display?.transport!=="widget"||display.widgetRevision!==submission.widgetRevision||
      submission.projectForm!==next.form.id||display.signature!==hash(JSON.stringify(next.form)))
      return {state:next,started:false,error:"Bu widget eski veya bu oturuma ait değil. Güncel formu kullan."};
    if(submission.cancel===true&&!Object.hasOwn(submission,"values"))
      return {state:{...next,active:null,form:null,formDisplay:null,formDraft:null,formCall:null,formInteraction:null,repo:false},started:false,cancelled:true};
    if(!Object.hasOwn(submission,"values")||Object.hasOwn(submission,"cancel"))
      return {state:next,started:false,error:"Widget form yanıtı geçersiz."};
  }
  if(next.form&&next.formDisplay?.transport==="widget"&&!submission?.widgetRevision&&(consent.confirmed(request)||submission?.projectForm||consent.confirmed(request.split(/\r?\n/).at(-1))))
    return {state:next,started:false,error:"Formdaki seçimlerin henüz gönderilmedi. Formu onayla düğmesiyle seçimlerini gönder."};
  let approved;
  try {
    // A typed confirmation must not discard native edits. Explicit JSON is
    // already bound to this form ID and is validated by the shared schema.
    const ui=next.formInteraction;
    if(next.form&&ui?.formId===next.form.id&&consent.confirmed(text))
      approved=forms.approve(next.form,forms.submission(next.form,ui.values));
    else approved=forms.approve(next.form,text);
  }
  catch (error) { return { state:next, started:false, error:error.message }; }
  if (approved) {
    const v=approved.values, request=forms.brief(approved);
    const spec=forms.productionSpec(approved,describe);
    next.active={id:crypto.randomUUID(),text:request,approval:approved,started:Date.now(),production:spec,
      review:approved.kind==="review",brainWrite:/\b(?:ai brain|brain|wiki|obsidian)\b[^.!?\n]{0,60}\b(?:kaydet|ekle|yaz|güncelle|guncelle|not al)/i.test(v.topic)};
    next.repo=approved.kind==="maintenance";
    next.form=null;next.formDisplay=null;next.formInteraction=null;next.formCall=null;
    return {state:next,started:true,continued:false};
  }
  if (/^\s*\{\s*"projectForm"\s*:/.test(String(text))) return {state:next,started:false,error:"Form bu oturuma ait değil veya daha önce kullanıldı."};
  if(next.active&&!next.active.closed){
    const question=/\?\s*$/.test(request)||/^(?:(?:abi|bilader|lan|cano|olm)\s+)*(?:neden|niye|nasıl|ne|hangi)\s/i.test(request)||review(request);
    next.active={...next.active,discussion:question?true:/^(?:devam|üretime devam|çalışmaya devam|devam et)[.!]?$/i.test(request)?false:next.active.discussion};
    return {state:next,started:false,continued:!next.active.discussion,discussion:Boolean(next.active.discussion)};
  }
  if (!request) return {state:next,started:false};
  if(next.form&&forms.formStatus(request)){
    const revisePresentation=/ayn[ıi]\s+form|şablon|sablon|konuya\s+uygun/i.test(request);
    next.form=forms.refreshForm(revisePresentation?{...next.form,proposal:null}:next.form);
    if(revisePresentation)next.formDisplay=null;
    return {state:next,started:false,form:next.form};
  }
  // A plain conversational question can be answered without an approval record.
  if ((/\?\s*$/.test(request)&&forms.kindOf(request)==="other")||/^(?:oku|bak|şunu oku|bunu oku|attığımı oku)(?:\s+la)?[.!]?$/i.test(request)) return {state:next,started:false};
  const previousForm=next.form;
  next.form=forms.nextForm(next.form,request);
  if(previousForm?.id!==next.form.id){next.formInteraction=null;next.formCall=null;}
  next.active=null;
  next.repo=false;
  return {state:next,started:false,form:next.form};
}

// What the hook itself saw during the task (skills read, pages fetched, failed calls, refusals).
// Append-only so parallel tool calls cannot overwrite each other. The agent cannot write it (guard.cjs).
const ledgerFile = file => file.replace(/\.json$/, ".ledger.jsonl");
function record(file, rec) {
  try { fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 }); fs.appendFileSync(ledgerFile(file), JSON.stringify({ ...rec, at: Date.now() }) + "\n", { mode: 0o600 }); } catch {}
}
function ledger(file, taskId) {
  const out = { skills: new Set(), urls: new Set(), failed: new Set(), checked: new Set(), unmet: new Map(), ran: [], read: new Set(), specialists: [] };
  let lines = [];
  try { lines = fs.readFileSync(ledgerFile(file), "utf8").split("\n"); } catch {}
  for (const l of lines) {
    let r; try { r = JSON.parse(l); } catch { continue; }
    if (r.task !== taskId) continue;
    if (r.t === "skill") out.skills.add(r.v);
    else if (r.t === "url") out.urls.add(r.v);
    else if (r.t === "fail") out.failed.add(r.v);
    else if (r.t === "ok") out.failed.delete(r.v);
    else if (r.t === "checked") out.checked.add(r.v);
    else if (r.t === "ran") out.ran.push(r.v);
    else if (r.t === "read") out.read.add(r.v);
    else if (r.t === "specialist") out.specialists.push(r.v);
    else if (r.t === "unmet") out.unmet.set(r.v, r);
    else if (r.t === "met") out.unmet.delete(r.v);
  }
  return out;
}

module.exports = { hash, dir, fileFor, load, save, ownText, commands, onPrompt, record, ledger, ledgerFile };
