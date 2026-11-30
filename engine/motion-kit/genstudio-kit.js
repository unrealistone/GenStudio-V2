/* GenStudio Motion-Kit v1.0 — Seek-Safe Deterministic Motion Primitives
 * Works offline with HyperFrames + GSAP + Rough.js + D3.
 * Rules:
 *  - ZERO Math.random() / Date.now() — deterministic seed only.
 *  - ZERO tl.call() DOM mutations — every tween is seek-safe for parallel frame workers.
 *  - Brand-parameterized via CSS variables (--gs-bg, --gs-ink, --gs-accent, --gs-font-display, --gs-font-body).
 */
(function (global) {
  "use strict";

  function applyBrandTokens(tokens) {
    var root = document.documentElement;
    Object.keys(tokens || {}).forEach(function (key) {
      root.style.setProperty("--gs-" + key, tokens[key]);
    });
  }

  /**
   * Wrap each word in an overflow:hidden clip mask so words rise crisply without flat opacity fade.
   */
  function splitWordsMasked(el) {
    var text = (el.textContent || "").trim();
    el.textContent = "";
    var words = text.split(/\s+/);
    var inners = [];
    words.forEach(function (w, idx) {
      var mask = document.createElement("span");
      mask.style.display = "inline-block";
      mask.style.overflow = "hidden";
      mask.style.verticalAlign = "bottom";
      mask.style.paddingBottom = "0.08em";
      var inner = document.createElement("span");
      inner.style.display = "inline-block";
      inner.textContent = w + (idx < words.length - 1 ? "\u00A0" : "");
      mask.appendChild(inner);
      el.appendChild(mask);
      inners.push(inner);
    });
    return inners;
  }

  function maskedWordReveal(tl, el, atSec, opts) {
    opts = opts || {};
    var inners = splitWordsMasked(el);
    tl.fromTo(
      inners,
      { yPercent: 115, opacity: 0.001 },
      {
        yPercent: 0,
        opacity: 1,
        duration: opts.duration || 0.65,
        stagger: opts.stagger || 0.055,
        ease: opts.ease || "power3.out",
      },
      atSec
    );
    return inners;
  }

  function maskedClipWipe(tl, el, atSec, opts) {
    opts = opts || {};
    var dir = opts.direction || "left";
    var fromClip =
      dir === "bottom"
        ? "inset(100% 0% 0% 0%)"
        : dir === "right"
        ? "inset(0% 0% 0% 100%)"
        : "inset(0% 100% 0% 0%)";
    tl.fromTo(
      el,
      { clipPath: fromClip },
      {
        clipPath: "inset(0% 0% 0% 0%)",
        duration: opts.duration || 0.85,
        ease: opts.ease || "power3.inOut",
      },
      atSec
    );
  }

  /**
   * Subtle 2.5D parallax camera push on a high-res background/midground/foreground stack.
   */
  function parallaxMove(tl, el, startSec, duration, opts) {
    opts = opts || {};
    tl.fromTo(
      el,
      {
        scale: opts.fromScale || 1.0,
        x: opts.fromX || 0,
        y: opts.fromY || 0,
      },
      {
        scale: opts.toScale || 1.06,
        x: opts.toX || 0,
        y: opts.toY || 0,
        duration: duration,
        ease: opts.ease || "sine.inOut",
      },
      startSec
    );
  }

  /**
   * Draw an SVG stroke path deterministically (routes, arrows, hand-drawn highlights, charts).
   */
  function svgStrokeDraw(tl, pathEl, atSec, opts) {
    opts = opts || {};
    var len = pathEl.getTotalLength ? pathEl.getTotalLength() : 600;
    pathEl.style.strokeDasharray = String(len);
    pathEl.style.strokeDashoffset = String(len);
    tl.fromTo(
      pathEl,
      { strokeDashoffset: len },
      {
        strokeDashoffset: 0,
        duration: opts.duration || 1.1,
        ease: opts.ease || "power2.inOut",
      },
      atSec
    );
  }

  /**
   * Build a deterministic Rough.js hand-drawn SVG underline or box (fixed seed = zero flicker).
   */
  function drawRoughAccent(svgEl, kind, coords, opts) {
    if (!global.rough) return null;
    opts = opts || {};
    var rc = global.rough.svg(svgEl);
    var cfg = {
      seed: opts.seed || 42,
      roughness: opts.roughness != null ? opts.roughness : 1.4,
      stroke: opts.stroke || getComputedStyle(document.documentElement).getPropertyValue("--gs-accent").trim() || "#B84A27",
      strokeWidth: opts.strokeWidth || 4,
      fill: opts.fill || undefined,
      fillStyle: opts.fillStyle || "hachure",
    };
    var node = null;
    if (kind === "line") {
      node = rc.line(coords[0], coords[1], coords[2], coords[3], cfg);
    } else if (kind === "rect") {
      node = rc.rectangle(coords[0], coords[1], coords[2], coords[3], cfg);
    } else if (kind === "ellipse") {
      node = rc.ellipse(coords[0], coords[1], coords[2], coords[3], cfg);
    }
    if (node) svgEl.appendChild(node);
    return node;
  }

  /**
   * Inject a fixed-seed static SVG paper/film grain overlay (zero frame-to-frame flicker).
   */
  function mountFixedGrain(container, opacity) {
    var op = opacity != null ? opacity : 0.04;
    var svgNS = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("aria-hidden", "true");
    svg.style.cssText =
      "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:999;opacity:" + op + ";mix-blend-mode:multiply;";
    svg.innerHTML =
      '<filter id="gsFixedGrain"><feTurbulence type="fractalNoise" baseFrequency="0.72" numOctaves="3" seed="17" stitchTiles="stitch"/></filter>' +
      '<rect width="100%" height="100%" filter="url(#gsFixedGrain)"/>';
    (container || document.body).appendChild(svg);
    return svg;
  }

  global.GenStudioKit = {
    applyBrandTokens: applyBrandTokens,
    splitWordsMasked: splitWordsMasked,
    maskedWordReveal: maskedWordReveal,
    maskedClipWipe: maskedClipWipe,
    parallaxMove: parallaxMove,
    svgStrokeDraw: svgStrokeDraw,
    drawRoughAccent: drawRoughAccent,
    mountFixedGrain: mountFixedGrain,
  };
})(window);
