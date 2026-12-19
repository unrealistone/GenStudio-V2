"use strict";
// These are explicit deliverable signals, not a general natural-language
// classifier. A format description is not an instruction to produce a video.
const tr=s=>String(s??"").toLocaleLowerCase("tr").replace(/ı/g,"i").normalize("NFKD").replace(/\p{M}/gu,"");
const TEXT=/\b(?:metin|metni|metnini|senaryo|senaryoyu|senaryosunu|anlatim metni|script)\b[^.!?\n]{0,75}\b(?:yaz|yazalim|yazacaksin|yazmani|yazar misin|hazirla|hazirlayalim|olustur|olusturalim)\b/;
const VIDEO=/\b(?:video(?:yu|su|sunu|muz)?|reels|shorts)\b[^.!?\n]{0,65}\b(?:yap|yapalim|yapacagiz|yapacaksin|uret\w*|hazirla\w*|olustur\w*|cikar\w*)\b|\b(?:yap|uret|hazirla|olustur)\s+(?:bir\s+)?(?:video|reels|shorts)\b/;
const TOPICS=/\b(?:konu(?:lar|lari)?|haber adaylari|icerik fikirleri)\b[^.!?\n]{0,55}\b(?:oner|onerir misin|oneriler)\b/;
const FOLLOW=/^\s*(?:tamam\b|simdi\b|peki\b|devam\b)|\b(?:bu konu|bu haber|bu metin|ayni konu)\b/;
const NEW=/\b(?:baska|yeni)\s+(?:kanal|marka|konu|video|gorev)\b/;
function scriptOnly(text){const s=tr(text);return TEXT.test(s)&&!VIDEO.test(s);}
function topicsOnly(text){const s=tr(text);return TOPICS.test(s)&&!/(?:\b(?:sonra|ardindan|secip)\b[^.!?\n]{0,50}\b(?:video(?:yu|su)?|reels|shorts)\b[^.!?\n]{0,40}\b(?:yap|uret|hazirla|olustur)\b|\b(?:videoyu|videosunu)\s+(?:yap|uret|hazirla|olustur)\b)/.test(s);}
function profile(text){const s=tr(text);const brand=/\bsahi\b/.test(s)?"sahi":/\bunrealistone\b/.test(s)?"unrealistone":null;const channel=/\bsahi\s+futbol\b/.test(s)?"futbol":/\bsahi\s+(?:teknoloji|tech)\b/.test(s)?"teknoloji":/\bsahi\s+belgesel\b/.test(s)?"belgesel":null;const v={brand,channel,news:/\b(?:gundem|haber)\b/.test(s)};if(/\bgemini\b/.test(s)&&/\b(?:tts|seslendirm\w*|seslendi+r\w*|ses klon\w*|style|expression\w*)\b/.test(s)&&!/\b(?:gemini kullanma|gemini istemiyorum)\b/.test(s))v.voiceProvider="gemini";if(/\b(?:ses klon\w*|kendi sesim\w*)\b/.test(s))v.clone=true;return v;}
function carry(previous,text){const current=profile(text),s=tr(text);if(current.brand)return current;if(previous&&(FOLLOW.test(s)||voiceOnly(text)||current.voiceProvider==="gemini")&&!NEW.test(s))return {...previous,...(current.voiceProvider?{voiceProvider:current.voiceProvider}:{}),...(current.clone?{clone:true}:{}),news:current.news||previous.news===true};return current;}
// Only a synthesis request, not a discussion of speech or a complete video.
function voiceOnly(text){
  const s=tr(text);
  return !VIDEO.test(s)&&!TEXT.test(s)&&!/\b(?:nasil|neden|mumkun mu|yapabilir mi|elestir|istemiyorum|seslendirme yapma|arastir|incele)\b/.test(s)&&/\b(?:seslendi+r(?:in|elim|ir misin|meni)?|seslendirme(?:sini)?\s+(?:yap|hazirla|uret)|ses\s+(?:uret|olustur))\b/.test(s);
}
module.exports={scriptOnly,topicsOnly,voiceOnly,profile,carry};
