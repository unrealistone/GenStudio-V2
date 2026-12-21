"use strict";
// A continuation allowance belongs to a concrete observed work state, not
// to the whole task. Never describe a stalled provider as a finished task.
function next(previous, snapshot, detail){
 const key=JSON.stringify(snapshot);
 const count=previous?.key===key?(previous.count??0)+1:1;
 const state={key,count};
 if(count>2)return {state,resume:false,reason:"Ajan aynı gerçek çalışma durumunda ilerleme sağlayamadı; görev açık ve tamamlanmamış. "+detail};
 return {state,resume:true,reason:"Teslim tamamlanmadı. "+detail+" Bağımsız hazır adımları sürdür, gerçek hata nedenini gider veya onaylı denenmemiş alternatifini kullan. Başarılı çıktıları ve ücretli çağrı sınırını koru."};
}
function describe(progress){
 if(!progress)return "Gerçek adım durumu erişilemedi; mevcut görevi ve erişim nedenini kontrol et.";
 const show=s=>s.id+" ("+s.operations.join(" / ")+")"+(s.failed?.length?"; denenmiş: "+s.failed.map(f=>f.operation+": "+f.error).join("; "):"");
 return "Hazır: "+(progress.ready.map(show).join(" | ")||"yok")+". Bağımlılık bekleyen: "+(progress.waiting.map(s=>s.id+" ← "+s.dependsOn.join(", ")).join(" | ")||"yok")+".";
}
module.exports={next,describe};
