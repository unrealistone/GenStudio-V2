"use strict";
// The -go brief: what the system itself found for this task, given to the agent once at the start so the
// work is done right from the first step (no end-of-task inspection, no hunting). Kept small on purpose:
// it is paid for in tokens on every following turn.
const fs = require("node:fs");
const path = require("node:path");
const { candidates, scan } = require("./candidates.cjs");
const lessons = require("./lessons.cjs");

const MAX = 6500;
const one = (s, n) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

// Parts of the job and the inventory query for each. The system proposes the split; the agent may refine it.
const STAGES = {
  video: [
    ["Araştırma ve kaynak", "research source fact check claims news archive fetch"],
    ["Metin", "script narration writing story news text"],
    ["Ses", "voice tts clone narration audio master loudness"],
    ["Görsel ve sahne", "visual image archive givemotion ft-motion reelforge-gpu hyperframes motion graphics scene animation"],
    ["Altyazı", "subtitle caption word timed kinetic"],
    ["Kurgu ve render", "edit cut timeline render assemble ffmpeg"],
    ["Kalite ve teslim", "quality gate delivery verify check"],
  ],
  audio: [["Ses", "voice tts clone narration audio master loudness"]],
  script: [["Araştırma ve kaynak", "research source fact check claims news archive fetch"], ["Metin", "script narration writing story news text"]],
};

function partsFor(active) {
  const kind = active.production?.kind;
  if (kind === "video" && !require("./checks.cjs").videoNeeds(active).captions)
    return STAGES.video.filter(([stage]) => stage !== "Altyazı");
  if (STAGES[kind]) return STAGES[kind];
  return [["İş", active.text]];
}

function brainNotes(brainRoot, text, limit = 3) {
  if (!brainRoot) return [];
  const words = [...new Set(String(text).toLocaleLowerCase("tr").match(/[\p{L}\p{N}]{4,}/gu) ?? [])];
  if (!words.length) return [];
  const out = [];
  const walk = (d, depth) => {
    if (depth > 4 || out.length > 400) return;
    let entries = [];
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (e.name.startsWith(".")) continue;
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full, depth + 1);
      else if (e.name.endsWith(".md")) out.push(full);
    }
  };
  walk(path.join(brainRoot, "wiki"), 0);
  return out.map(f => {
    let head = "";
    try { head = fs.readFileSync(f, "utf8").slice(0, 3000); } catch {}
    const hay = (path.basename(f) + " " + head).toLocaleLowerCase("tr");
    return { f, head, score: words.filter(w => hay.includes(w)).length };
  }).filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, limit)
    .map(x => "- " + path.relative(brainRoot, x.f) + ": " + one(x.head.replace(/^---[\s\S]*?---/, ""), 160));
}

// Everything the guard will ask for later, listed once at the start so no step is refused and redone.
function checklist(root, active) {
  const kind = active.production?.kind;
  if (!kind) return [];
  const guard = require("./guard.cjs");
  const skill = k => k;
  const sahi = active.production.brand === "sahi" && kind === "video";
  const read = [skill("genstudio-script")];
  if (kind !== "script") read.push(skill("genstudio-audio-edit"));
  if (kind === "video") read.push(skill("genstudio-director"), skill("genstudio-visuals"), skill("genstudio-motion-craft"));
  if (active.production.brand) read.push("brands/" + active.production.brand + "/BRAND.md");
  if (sahi) read.push(skill("genstudio-color"), skill("genstudio-typography"), skill("sahi-style"), skill("sahi-canvas"), "brands/sahi/canvas-kit/sahi-canvas-kit.js");
  const out = ["Önce hepsini tek seferde Read ile oku (skill = .agents/skills/<ad>/SKILL.md): " + read.join(", ")];
  const notes = guard.brandNotes(root, active);
  if (notes.length) out.push("AI Brain notları: " + notes.map(n => path.posix.basename(n)).join(" ; "));
  if (kind === "video") out.push("Üretimden önce: route_project.py ile rota" + (sahi ? "; color_palette.py ve type_system.py ile iş klasöründe color_script.json ve type_script.json" : "") + ".");
  if (kind !== "script") out.push("Ses tek kayıttır: metni kontrol edip bir kez voice çalıştır; aynı metin yeniden ücretli üretilmez (yalnız kullanıcı isterse --retake).");
  if (sahi) out.push("Sahne: tek HTML, hareket yapı taşları için <script> içinde /*@sahi-reel-kit*/. 3 sn'den uzun durağan kare teslimi kapatır.");
  return out;
}

function build({ root, active, jobPrompt, brainRoot, repo }) {
  const out = [];
  out.push("# GenStudio görevi (-go)");
  out.push("İş: " + one(active.text, 300));
  out.push("Çalışma biçimi: İşi şimdi baştan sona yap. Kullanıcıya soru, onay veya ara durum sorma. Bir yol çalışmazsa aşağıdaki diğer adayla veya başka bir yöntemle devam et; bağımsız parçaları bekletme. Her parçada o parçanın skill'ini en baştan uygula (sonradan düzeltme turu yok). Teslim gerçek çıktıdır. Yanıtların kısa ve sade olsun.");
  out.push("Sistem şunları işlem anında zorlar: bir skill'e ait aracı (ve metin/altyazı çıktısını) o skill'in SKILL.md'sini okumadan çalıştıramazsın; az önce başarısız olan çağrıyı aynen tekrarlayamazsın; haber metni claims.json'daki kaynaklar gerçekten açılmadan üretilmez; kural/denetim dosyaları -repo olmadan, sistem kayıtları hiç değişmez. Bir skill adımının ölçülebilir kontrolü geçmezse sonraki aşama kapanır; düzeltip aynı adımı yeniden çalıştır.");
  if (active.production?.kind === "video") {
    const needs = require("./checks.cjs").videoNeeds(active);
    if (needs.motion) out.push('Yeni motion sahnesinde catalog üzerinden GiveMotion, FT-Motion, HyperFrames, ReelForge GPU ve diğer uygun motorları karşılaştır. Seçtiğin motorun visual bağlamı ve creative render operatorünü kullan. Gerçek klipleri koru. Sesi ve altyazıyı GenStudio bir kez bağlar.');
    const names = {music:"müzik",sfx:"ses efektleri",captions:"zamanlı altyazı (assemble --captions ile bağla)",motion:"anlatımla eşleşen hareket",footage:"gerçek görüntü"};
    out.push("Bu işte gerekli parçalar: " + Object.keys(needs).filter(k=>needs[k]).map(k=>names[k]).join(", ") + ". Sahneye işlevine göre dağıt. Her parçanın çıktısını sonraki adıma bağla.");
  }
  if (active.production?.brand === "sahi" && active.production.kind !== "audio")
    out.push("Sahi: Açılışı kaynakta doğrulanan somut olaydan kur. Ç1 ve O5’in merak uyandıran olay örgüsüne bak. O3 yalnız ağız örneği, giriş ve hikâye onaylanmadı. Örnek cümleleri kopyalama. Kesik özet ve uydurma tepki kullanma.");
  const todo = checklist(root, active);
  if (todo.length) out.push("\n## Hazırlık listesi\n" + todo.map(t => "- " + t).join("\n"));
  if (active.learn) out.push("-learn: yalnız inceleme ve taslak hazırla; kalıcı bilgi veya yetenek değişikliği yapma (knowledge/LEARNING.md).");
  if (jobPrompt) out.push("\n## İş kaydı\n" + one(jobPrompt, 1400));

  const seen = new Set();
  const lines = [];
  const catalog = scan({root, cwd: root});
  for (const [part, query] of repo && !active.production ? [] : partsFor(active)) {
    const list = candidates(root, query, 6, catalog).filter(c => !seen.has(c.path)).slice(0, todo.length ? 2 : 3);
    list.forEach(c => seen.add(c.path));
    if (list.length) lines.push("- " + part + ": " + list.map(c => c.path + " (" + one(c.description, todo.length ? 40 : 70) + ")").join("; "));
  }
  if (active.production?.news) lines.push("- Araştırmanın kendisi: platformun web araçları; her iddia kaynağıyla claims.json'a (genstudio-script/references/dogruluk-kontrolu.md).");
  if (lines.length) out.push("\n## Parçalar ve sistemin bulduğu en uygun hazır araçlar\nHer parçaya başlamadan o parçanın adaylarını karşılaştır, işe en uygun olanı seç ve kullan; skill ise SKILL.md'yi oku ve kurallarını üretim girdisine uygula. Varsayılana veya kendi yazacağın koda kaçma; hazır araç yetmiyorsa bunu karşılaştırmayla gör. Daha fazla aday: node tools/plan_parts.cjs candidates \"ihtiyaç\".\n" + lines.join("\n"));

  const ls = lessons.relevant(root, active.text, todo.length ? 3 : 5);
  if (ls.length) out.push("\n## Geçmiş hatalardan dersler\n" + ls.map(l => "- `" + one(l.failed, 90) + "` → " + one(l.error, 90) + " → düzelten: `" + one(l.fixed, 110) + "`").join("\n"));

  const notes = brainNotes(brainRoot, active.text);
  if (brainRoot) out.push("\n## AI Brain (" + brainRoot + ")\n" + (notes.length ? notes.join("\n") + "\nİlgili notları oku ve kararlarına uygula." : "Konuyla eşleşen not bulunamadı; gerekirse wiki/Dizin.md'den bak."));
  else out.push("\n## AI Brain ve Drive\nBu ortamda yerel yol yok; erişim Modal genstudio-drive köprüsüyle (modal_exec_python, ortam genstudio). AI Brain'de konu ara: `python tools/modal_bridge.py snippet brain --query \"<konu>\"`, notu oku: `snippet cat --src \"Obsidian/AI Brain/...\"`, Drive'da gez: `snippet ls --src GenStudio`. Üretim işinde ilk üretim adımından önce AI Brain araması zorunludur.");

  let text = out.join("\n");
  if (text.length > MAX) text = text.slice(0, MAX - 20) + "\n[…]";
  return text;
}

module.exports = { build, STAGES };
