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
  if(process.argv.slice(2).join(" ")!=="--confirm-antigravity"||!process.stdin.isTTY||!process.stdout.isTTY){
    console.error("Kullanıcı terminalinde: node control/costs.cjs --confirm-antigravity");
    process.exitCode=1;
  }else{
    const rl=readline.createInterface({input:process.stdin,output:process.stdout});
    console.log("Antigravity Settings > Models: AI Credit Overages = Never olmalı; ücretli API/PAYG kullanılmamalı.");
    console.log("Mevcut hesabında yerleşik görsel üretiminin ek ücrete yol açmadığını bizzat doğruladıysan onayla.");
    console.log("Bu kayıt yalnız yerleşik görsel üretimi için 31 gün geçerli. Hesap/ödeme koşulu değişirse tekrar doğrula. API veya ek kredi satın alma izni vermez.");
    rl.question("Doğruladım ve kaydedilmesini onaylıyorum (ONAYLA): ",answer=>{
      try{
        if(answer.trim()!=="ONAYLA"){console.log("Kayıt yapılmadı.");return}
        const dir=path.join(os.homedir(),".genstudio"),file=path.join(dir,"verified-costs.json");
        fs.mkdirSync(dir,{recursive:true,mode:0o700});
        let data={schemaVersion:1,records:[]};
        if(fs.existsSync(file)){
          data=JSON.parse(fs.readFileSync(file,"utf8"));
          if(data?.schemaVersion!==1||!Array.isArray(data.records))throw Error("Mevcut maliyet kaydı geçersiz; üzerine yazılmadı.");
        }
        const now=Date.now();
        const record={provider:"antigravity-native",operation:"generate_image",noExtraCharge:true,overageDisabled:true,userApproved:true,evidence:"Kullanıcı terminalde mevcut hesap kotasını, AI Credit Overages=Never ve ücretli API/PAYG olmadığını doğruladığını açıkça onayladı.",verifiedAt:new Date(now).toISOString(),validUntil:new Date(now+31*86400000).toISOString()};
        data.records=data.records.filter(r=>!(r.provider===record.provider&&r.operation===record.operation));data.records.push(record);
        const tmp=file+"."+process.pid+".tmp";fs.writeFileSync(tmp,JSON.stringify(data,null,2)+"\n",{mode:0o600,flag:"wx"});fs.renameSync(tmp,file);
        console.log("Kayıt oluşturuldu. GO/-go yetkili görevde yerleşik görsel üretimi için GenStudio ek maliyet onayı istemez; platformun kendi izinleri geçerlidir.");
      }catch(e){console.error(e.message);process.exitCode=1}
      finally{rl.close()}
    });
  }
}
