"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const guard = require("./guard.cjs");

const root = path.resolve(__dirname, "..");

function makeSeen(overrides = {}) {
  return {
    skills: new Set(overrides.skills ?? []),
    read: new Set(overrides.read ?? []),
    ran: overrides.ran ?? ["brain_search", "route_project.py"],
    urls: new Set(),
    failed: new Set(),
    unmet: new Map(),
  };
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sahi-gate-test-"));
try {
  // 1. Non-Sahi video task is NOT blocked by Sahi gate
  const nonSahi = {
    text: "Genel teknoloji videosu -go",
    production: { kind: "video", brand: "other", workspace: tmp },
  };
  assert.equal(
    guard.decide({ name: "Bash", input: { command: "python tools/production_run.py assemble --project x" }, root, cwd: root, active: nonSahi, repoGranted: false, userText: "devam -go", seen: makeSeen() }),
    null,
    "Non-Sahi task should not trigger Sahi gate"
  );

  const brainNotes = [
    path.join(os.tmpdir(), "brain/wiki/Video Üretimi/Motion Graphics/Dikey editoryal video tasarımı ve görsel-anlatım eşleşmesi.md"),
    path.join(os.tmpdir(), "brain/wiki/Ses Tasarımı/Doğal Türkçe bulut seslendirme ve telaffuz doğrulaması.md"),
    path.join(os.tmpdir(), "brain/wiki/Video Üretimi/Ses Tasarımı/Doğal Türkçe bulut seslendirme ve telaffuz doğrulaması.md"),
  ];
  // 2. -sahi flag triggers hard gate on visual/render/assemble/finish even after AI Brain read
  const sahiTask = {
    text: "Dune 3 videosu -sahi -go",
    production: { kind: "video", brand: "sahi", workspace: tmp },
  };
  const blocked = guard.decide({
    name: "Bash",
    input: { command: "node tools/render_webcodecs.mjs --html scene.html --out out.mp4" },
    root, cwd: root, active: sahiTask, repoGranted: false, userText: "-sahi -go", seen: makeSeen({ skills: ["sahi-canvas"], read: brainNotes }),
  });
  assert.match(blocked || "", /Sahi \(-sahi\) zorunluluğu/);
  assert.match(blocked || "", /color_script\.json/);
  assert.match(blocked || "", /type_script\.json/);

  // 3. Voice step is NOT blocked by visual Sahi gate (prevents deadlocks)
  const voiceRes = guard.decide({
    name: "Bash",
    input: { command: 'python tools/production_run.py voice --project x --style "Canlı ve net bir giriş, sayılarda hafif vurgu, cümleler arası doğal nefes ve sakin net kapanış."' },
    root, cwd: root, active: sahiTask, repoGranted: false, userText: "-sahi -go", seen: makeSeen(),
  });
  // May only ask for BRAND.md brain notes if missing, NOT Sahi visual gate
  assert.doesNotMatch(voiceRes || "", /Sahi \(-sahi\) zorunluluğu/);

  // 4. Satisfying all pillars + generating real JSON outputs UNBLOCKS render/assemble
  fs.writeFileSync(path.join(tmp, "color_script.json"), "{}");
  fs.writeFileSync(path.join(tmp, "type_script.json"), "{}");
  const fullSeen = makeSeen({
    skills: ["genstudio-color", "genstudio-typography", "sahi-style", "sahi-canvas"],
    read: [
      path.join(root, "brands/sahi/BRAND.md"),
      path.join(root, "brands/sahi/canvas-kit/sahi-canvas-kit.js"),
      path.join(os.tmpdir(), "brain/wiki/Video Üretimi/Motion Graphics/Dikey editoryal video tasarımı ve görsel-anlatım eşleşmesi.md"),
      path.join(os.tmpdir(), "brain/wiki/Video Üretimi/Ses Tasarımı/Doğal Türkçe bulut seslendirme ve telaffuz doğrulaması.md"),
    ],
  });
  const allowed = guard.decide({
    name: "Bash",
    input: { command: "node tools/render_webcodecs.mjs --html scene.html --out out.mp4" },
    root, cwd: root, active: sahiTask, repoGranted: false, userText: "-sahi -go", seen: fullSeen,
  });
  assert.equal(allowed, null, "Fully satisfied Sahi task must be allowed to render");

  // 5. Detection works for both -sahi flag and "Sahi Futbol" / "Sahi Sinema"
  assert.equal(guard.isSahiTask({ text: "Yeni video -sahi -go" }, ""), true);
  assert.equal(guard.isSahiTask({ text: "Sahi Futbol Beşiktaş maçı -go" }, ""), true);
  assert.equal(guard.isSahiTask({ text: "Dune 3 videosu -go" }, ""), false);

  console.log("PASS: sahi-enforcement-test.cjs (5/5 checks OK)");
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
