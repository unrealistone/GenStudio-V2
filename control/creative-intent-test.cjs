process.env.GENSTUDIO_NO_PLAN_GATE="1"; // tests exercise other gates; the plan gate has its own test
"use strict";
const assert=require('node:assert/strict'),i=require('./creative-intent.cjs');
const first='Sahi Teknoloji için bir gündem videosu yapalım. Test olacak bu seni sınayacağım. Gündem araştırması yap ve bana konular öner. -go';
const next='tamam şimdi repodaki skillerimize ve dilimize göre bir metin yaz, repo ve ai braini iyi oku. dikey video olacak. -go';
assert(i.topicsOnly(first));assert(i.scriptOnly(next));
assert.deepEqual(i.carry(i.profile(first),next),{brand:'sahi',channel:'teknoloji',news:true});
assert(!i.scriptOnly('Sahi Futbol için bir video yapacağız. Önce metin yaz. -go'));
assert(!i.scriptOnly('Bu metni oku ve eleştir. -go'));
assert(!i.topicsOnly('Konu öner ve sonra videoyu üret. -go'));
assert(!i.carry(i.profile(first),'başka kanal için yeni metin yaz. -go').brand);
assert.equal(i.carry(i.profile(first),'Sahi Futbol için senaryo yaz. -go').channel,'futbol');
console.log('PASS: explicit script/topic scope and confirmed brand continuity');

assert(i.voiceOnly("tamam neyse, seslendir bunu bakalım benim ses klonumla gemini flash tts kullanarak. ücretli api kullanma onayını veriyorum. -onay -go"));
assert(i.voiceOnly("Son Instinct v3 metnini benim ses klonumla Gemini Flash TTS kullanarak seslendir. -go"));
assert(!i.voiceOnly("Sahi için video üret. Gemini ile seslendir. -go"));
assert(!i.voiceOnly("Gemini ile seslendirme nasıl yapılır?"));

assert(i.voiceOnly("tamam şimdi seslendiir bakalım -go"));
assert(i.voiceOnly("bunu seslendir -go"));
assert(!i.voiceOnly("seslendirme nasıl yapılır -go"));
assert(!i.voiceOnly("seslendirirken kullanılan ifadeleri araştır -go"));
assert.equal(i.carry(i.profile("Gemini Flash TTS ve benim ses klonum"),"tamam şimdi seslendiir bakalım -go").voiceProvider,"gemini");

const existingVoice=i.profile("Sahi Teknoloji için Gemini Flash TTS ve benim ses klonum");
const styleResearch=i.carry(existingVoice,"gemini de style kısmı ve expressionlar var onları da araştır -go");
assert.equal(styleResearch.brand,"sahi");assert.equal(styleResearch.channel,"teknoloji");assert.equal(styleResearch.clone,true);
assert.equal(i.carry(styleResearch,"tamam şimdi seslendiir bakalım -go").voiceProvider,"gemini");
