# Native üretim rotası

Ana ajan tek şeftir. Kullanıcı isteğini open_project ile gönder; yalnız gerçek istemci formu onay üretir. prepare aynı id ile yerel bağımlılıkları, iş kaydını, envanteri ve marka varlıklarının mevcut yollarını hazırlar. status aynı işe devam eder.

## Araştırma ve bağlam
context(id,phase) ile director, script, visual, audio, subtitles veya quality aşamasının gerçek iş bağlamını al. İlgili skill'i ve araç belgelerini kullan. Avenox'un özgün yöntemleri studio/upstream içindedir. Haber için gerçek arama yap, read_source(id,url) ile kaynakları getir; dönen URL ve gerçek alıntıları claims.json içinde sakla: [{text,status,sources:[{url,quote}]}]. script/material.md ve claims.json hazırlık aşamasında write_artifact ile yazılabilir. Kaynaklı iddiaları uydurma.

## Plan
approve_plan(id,proposal) girdisi:
```json
{
  "steps": [
    {
      "id": "example",
      "role": "script",
      "operation": "creative:script",
      "goal": "İçeriğe özgü gerçek hedef",
      "method": "Uygulanacak yöntem",
      "decisions": [
        "Gerçek yaratıcı karar"
      ],
      "dependsOn": [],
      "inputs": [
        "script/story-draft.json"
      ],
      "outputs": [
        "01_story_radio.json"
      ],
      "acceptance": [
        {
          "measure": "Senaryo",
          "target": "Onaylı kapsam ve kaynaklar"
        }
      ]
    }
  ]
}
```

Bu yalnız alan biçimidir; her işin kendi planını kur. Gerçek operatörler prepare kataloğundan seçilir; operation alanı örneğin render@givemotion, voice@gemini-voice, palette@sahi-color, typography@sahi-type, assemble@assembly, finish@delivery. Role alanı direction, research, script, visual, motion, footage, animation3d, vfx, audio, editing, captions, quality değerlerinden göreve uygunu olmalı. Plan gerekli girdileri, çıktıları ve gerçek bağımlılıkları içerir. Uygun kayıtlı alternatifleri fallbacks:[{operation,reason}] ile belirt. Teknik skill/araç kaydı plan derleyicisinden gelir. İşe göre anlamlı kararları ana ajan ve gerektiğinde native uzmanlar uzlaştırır; uzman raporu doldurmak için ajan çağırma. Form onayı hazırlığa, plan onayı üretime izin verir.

## Üretim
Her bağımsız native alt ajana yalnız kendi gerçek dosya çıktısını ve ilgili bağlamı ver. Yeni form veya ikinci plan açtırma. write_artifact(id,relative,content) ile gerçek üretim girdilerini kaydet. Senaryo taslağında genre, channel, hook, en az üç acts, radio_cut_text alanları bulunur. Taslağı örneğin script/story-draft.json olarak onaylı plan girdisinde belirt; execute(id,request:{operation:"story",source:"script/story-draft.json"}) mevcut senaryo kontrollerini çalıştırır. Senaryo metninde haber iddialarını kanıta bağla. Skill alıntısını metne veya görsel koda ekleme.

Kayıtlı araç için prepare_part veya execute çağrısının request alanında adım id, operation (örneğin render), gerekli feature/engine, source, output, duration/fps ve operatörün gerçek parametreleri bulunur. Örneğin sahne kaynak kodunu mevcut motorun skill'ine göre yaz, render@givemotion için feature givemotion seç. Voice için gerçek seslendirme metni ve onaylı ses profili, gerçek style; palette/type için domain ve mood; çıktı yolları color_script.json ve type_script.json. Var olan operatör sözleşmesi tools/work_units.py, tools/production_run.py, tools/roadmap_guard.py ve ilgili skill'lerde. Bu dosyaları değiştirme. Onaylanmış planın dışına çıkma.

Gerçek görüntü, ses, altyazı ve senkronu kontrol et. Mevcut teknik geçiş koşullarını kullan. Bağımsız sahneleri paralel üretebilirsin, render tek sırada. Hatalı parçayı düzelt; başarılı parçaları tekrar üretme. Nihai çıktı gerçek dosyadır. Drive istenmişse yerel çıktı hazır olduğunda mevcut izinli Drive bağlantısı ile teslim et; aktarımı doğrulamadan Drive'a teslim edildi deme.
