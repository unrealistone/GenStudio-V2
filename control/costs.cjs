"use strict";
// This is evidence validation, NOT a live billing API or a spending limit.
// A record may only be entered after the user explicitly approves verified
// account settings. Never accept tool arguments as entitlement evidence.
function verifiedCost(records,provider,operation,now=Date.now()){
  return Array.isArray(records)&&records.some(r=>{
    if(!r||r.provider!==provider||r.operation!==operation||r.noExtraCharge!==true||
       r.overageDisabled!==true||r.userApproved!==true||typeof r.evidence!=="string"||!r.evidence.trim())return false;
    const verified=Date.parse(r.verifiedAt),until=Date.parse(r.validUntil);
    return Number.isFinite(verified)&&Number.isFinite(until)&&verified<=now&&now<until&&until-verified<=31*86400000;
  })
}
module.exports={verifiedCost};

if(require.main===module){
  const fs=require("node:fs"),os=require("node:os"),path=require("node:path"),readline=require("node:readline");
  const mode=process.argv.slice(2).join(" ");
  const configs={
    "--confirm-antigravity":{
      provider:"antigravity-native",
      operation:"generate_image",
      lines:[
        "Antigravity Settings > Models: AI Credit Overages = Never olmalı; ücretli API/PAYG kullanılmamalı.",
        "Mevcut hesabında yerleşik görsel üretiminin ek ücrete yol açmadığını bizzat doğruladıysan onayla.",
        "Bu kayıt yalnız yerleşik görsel üretimi için 31 gün geçerli. Hesap/ödeme koşulu değişirse tekrar doğrula. API veya ek kredi satın alma izni vermez."
      ],
      evidence:"Kullanıcı terminalde mevcut hesap kotasını, AI Credit Overages=Never ve ücretli API/PAYG olmadığını doğruladığını açıkça onayladı.",
      done:"Kayıt oluşturuldu. GO/-go yetkili görevde yerleşik görsel üretimi için GenStudio ek maliyet onayı istemez; platformun kendi izinleri geçerlidir."
    },
    "--confirm-gemini-tts":{
      provider:"gemini-api",
      operation:"gemini-3.8-flash-tts",
      lines:[
        "Google AI Studio hesabında ücretli faturalandırma (Billing / PAYG) kapalı olmalı; yalnız ücretsiz kota kullanılmalı.",
        "GEMINI_API_KEY ile Gemini TTS (gemini-3.8-flash-tts) kullanımının ek ücrete yol açmadığını bizzat doğruladıysan onayla.",
        "Bu kayıt yalnız Gemini TTS için 31 gün geçerli. Hesap/ödeme koşulu değişirse tekrar doğrula."
      ],
      evidence:"Kullanıcı terminalde Google AI Studio ücretsiz kotasını ve ücretli faturalandırmanın kapalı olduğunu doğruladığını açıkça onayladı.",
      done:"Kayıt oluşturuldu. GO/-go yetkili görevde tools/tts_natural.py (Gemini TTS) ek maliyet engeline takılmadan çalışır."
    }
  };
  const cfg=configs[mode];
  if(!cfg||!process.stdin.isTTY||!process.stdout.isTTY){
    console.error("Kullanıcı terminalinde:\n  node control/costs.cjs --confirm-antigravity\n  node control/costs.cjs --confirm-gemini-tts");
    process.exitCode=1;
  }else{
    const rl=readline.createInterface({input:process.stdin,output:process.stdout});
    for(const line of cfg.lines)console.log(line);
    rl.question("Doğruladım ve kaydedilmesini onaylıyorum (ONAYLA): ",answer=>{
      try{
        if(answer.trim()!=="ONAYLA"){console.log("Kayıt yapılmadı.");return}
        const file=process.env.GENSTUDIO_COST_EVIDENCE_FILE||path.join(os.homedir(),".genstudio","verified-costs.json"),dir=path.dirname(file);
        fs.mkdirSync(dir,{recursive:true,mode:0o700});
        let data={schemaVersion:1,records:[]};
        if(fs.existsSync(file)){
          data=JSON.parse(fs.readFileSync(file,"utf8"));
          if(data?.schemaVersion!==1||!Array.isArray(data.records))throw Error("Mevcut maliyet kaydı geçersiz; üzerine yazılmadı.");
        }
        const now=Date.now();
        const record={provider:cfg.provider,operation:cfg.operation,noExtraCharge:true,overageDisabled:true,userApproved:true,evidence:cfg.evidence,verifiedAt:new Date(now).toISOString(),validUntil:new Date(now+31*86400000).toISOString()};
        data.records=data.records.filter(r=>!(r.provider===record.provider&&r.operation===record.operation));data.records.push(record);
        const tmp=file+"."+process.pid+".tmp";fs.writeFileSync(tmp,JSON.stringify(data,null,2)+"\n",{mode:0o600,flag:"wx"});fs.renameSync(tmp,file);
        console.log(cfg.done);
      }catch(e){console.error(e.message);process.exitCode=1}
      finally{rl.close()}
    });
  }
}
