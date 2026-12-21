// Sahi reel building blocks: not a template, only the parts every beat-driven
// reel needs. Put /*@sahi-reel-kit*/ inside a <script> in the scene; the
// executor inlines this file (renderers do not load local .js files).
// Everything is a pure function of time, so any frame can be rendered alone.
var sahiReel = (function () {
  var clamp = function (x) { return x < 0 ? 0 : x > 1 ? 1 : x; };
  var ease = {
    out: function (x) { return 1 - Math.pow(1 - clamp(x), 3); },
    expo: function (x) { x = clamp(x); return x === 1 ? 1 : 1 - Math.pow(2, -10 * x); },
    inOut: function (x) { x = clamp(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }
  };
  var progress = function (t, start, length, curve) {
    return (curve || ease.out)((t - start) / Math.max(length, 1e-6));
  };
  // One clock for picture and score: beat n is at n * 60 / bpm.
  var beats = function (bpm, first) {
    var len = 60 / bpm, zero = first || 0;
    return {
      at: function (n) { return zero + n * len; },
      snap: function (t) { return zero + Math.round((t - zero) / len) * len; },
      pulse: function (t) { var p = ((t - zero) / len) % 1; return t < zero ? 0 : Math.pow(1 - p, 3); }
    };
  };
  // Words appear when they are spoken. words: [{el, start}] with ASR times.
  var words = function (list, t, lead) {
    list.forEach(function (w) {
      var p = progress(t, w.start - (lead === undefined ? 0.08 : lead), 0.28, ease.expo);
      w.el.style.opacity = p;
      w.el.style.transform = 'translateY(' + ((1 - p) * 0.55) + 'em)';
    });
  };
  // Which scene is on screen, and how far into it we are. starts must ascend.
  var scene = function (starts, t) {
    var i = 0;
    while (i + 1 < starts.length && t >= starts[i + 1]) i++;
    return { index: i, local: t - starts[i] };
  };
  // A carrier line that draws itself and can morph between two shapes of equal length.
  var trace = function (ctx, from, to, mix, drawn) {
    var m = ease.inOut(mix), n = Math.max(2, Math.ceil(from.length * clamp(drawn)));
    ctx.beginPath();
    for (var i = 0; i < n && i < from.length; i++) {
      var x = from[i][0] + (to[i][0] - from[i][0]) * m, y = from[i][1] + (to[i][1] - from[i][1]) * m;
      if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    }
    ctx.stroke();
  };
  return { clamp: clamp, ease: ease, progress: progress, beats: beats, words: words, scene: scene, trace: trace };
})();
if (typeof module !== 'undefined') module.exports = sahiReel;
