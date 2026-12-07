// Inspect a local, authored HyperFrames composition at frame boundaries.
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { execFileSync } = require("node:child_process");

const modules = path.join(__dirname, "..", ".genstudio", "showreel-tools", "node_modules");

async function main() {
  const [composition, checksFile] = process.argv.slice(2);
  if (!composition || !checksFile) {
    throw new Error("Usage: node tools/showreel_check.cjs <index.html> <checks.json>");
  }
  const checks = JSON.parse(fs.readFileSync(checksFile, "utf8"));
  if (!checks.timeline || ![checks.width, checks.height, checks.fps].every(n => Number.isInteger(n) && n > 0)
      || !checks.separations?.length || !checks.transitions?.length || !checks.fonts?.length) {
    throw new Error("Provide timeline, integer width/height/fps, and nonempty fonts, separations, and transitions.");
  }
  const puppeteer = require(path.join(modules, "puppeteer-core"));
  const cli = path.join(modules, "hyperframes", "bin", "hyperframes.mjs");
  const chrome = process.env.SHOWREEL_CHROME || execFileSync(
    process.execPath, [cli, "browser", "path"], { encoding: "utf8" }
  ).trim();
  const browser = await puppeteer.launch({ executablePath: chrome, headless: true });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: checks.width, height: checks.height });
    await page.setRequestInterception(true);
    page.on("request", request => {
      if (["file:", "data:", "blob:"].includes(new URL(request.url()).protocol)) {
        void request.continue();
      } else {
        void request.abort();
      }
    });
    await page.goto(pathToFileURL(path.resolve(composition)).href);
    await page.evaluate(() => document.fonts.ready);
    const geometry = await page.evaluate(config => {
      const timeline = window.__timelines?.[config.timeline];
      if (!timeline) throw new Error("Composition did not register the requested timeline.");
      const canvas = document.createElement("canvas").getContext("2d");
      const root = document.querySelector("[data-composition-id]");
      if (!root) throw new Error("Composition root missing.");
      const rootBounds = root.getBoundingClientRect();
      const seek = frame => timeline.seek(frame / config.fps, false);
      function node(selector) {
        const matches = document.querySelectorAll(selector);
        if (matches.length !== 1) throw new Error("Expected one node: " + selector);
        return matches[0];
      }
      function span(entry) {
        if (!Number.isInteger(entry.from) || !Number.isInteger(entry.through)
            || entry.from < 0 || entry.through <= entry.from
            || entry.through / config.fps > timeline.duration() + 1e-4) {
          throw new Error("Invalid frame range: " + JSON.stringify(entry));
        }
        return Array.from({ length: entry.through - entry.from + 1 }, (_, i) => entry.from + i);
      }
      function visible(element) {
        for (let n = element; n; n = n.parentElement) {
          const style = getComputedStyle(n);
          if (style.display === "none" || style.visibility === "hidden" || +style.opacity < .02) return false;
        }
        return true;
      }
      function svgPoints(element, points) {
        const matrix = element.getScreenCTM();
        if (!matrix) throw new Error("SVG element lacks a screen transform.");
        return points.map(([x, y]) => new DOMPoint(x, y).matrixTransform(matrix));
      }
      function svgBounds(element) {
        const rect = element.getBBox();
        const corners = svgPoints(element, [
          [rect.x, rect.y], [rect.x + rect.width, rect.y],
          [rect.x + rect.width, rect.y + rect.height], [rect.x, rect.y + rect.height],
        ]);
        return [Math.min(...corners.map(p => p.x)), Math.max(...corners.map(p => p.x))];
      }
      function horizontalInk(element) {
        if (element instanceof SVGTextElement) {
          if (element.childElementCount || element.x.baseVal.numberOfItems !== 1
              || element.y.baseVal.numberOfItems !== 1 || element.hasAttribute("textLength")
              || ["dx", "dy", "rotate"].some(attr => element.hasAttribute(attr))) {
            throw new Error("Use a simple SVG text node with one x/y and no per-glyph offsets.");
          }
          const style = getComputedStyle(element);
          canvas.font = [style.fontStyle, style.fontWeight, style.fontSize, style.fontFamily].join(" ");
          canvas.textAlign = { start: "left", middle: "center", end: "right" }[style.textAnchor] || "left";
          canvas.direction = style.direction;
          canvas.letterSpacing = style.letterSpacing === "normal" ? "0px" : style.letterSpacing;
          const m = canvas.measureText(element.textContent);
          const x = element.x.baseVal.getItem(0).value;
          const y = element.y.baseVal.getItem(0).value;
          const l = x - m.actualBoundingBoxLeft;
          const r = x + m.actualBoundingBoxRight;
          const corners = svgPoints(element, [[l, y - m.actualBoundingBoxAscent],
            [r, y - m.actualBoundingBoxAscent], [r, y + m.actualBoundingBoxDescent],
            [l, y + m.actualBoundingBoxDescent]]);
          return [Math.min(...corners.map(p => p.x)), Math.max(...corners.map(p => p.x))];
        }
        if (!(element instanceof SVGGraphicsElement)) {
          throw new Error("Separation targets must be SVG text or authored SVG outlines, not CSS boxes.");
        }
        return svgBounds(element);
      }

      const separations = config.separations.map(entry => {
        const left = node(entry.left), right = node(entry.right);
        if (!Number.isFinite(entry.minPx) || entry.minPx < 0) throw new Error("Specify a nonnegative minPx.");
        const samples = [];
        for (const frame of span(entry)) {
          seek(frame);
          if (visible(left) && visible(right)) {
            samples.push({ frame, gap: horizontalInk(right)[0] - horizontalInk(left)[1] });
          }
        }
        if (samples.length < 2) throw new Error("Fewer than two visible separation samples.");
        const worst = samples.reduce((a, b) => a.gap <= b.gap ? a : b);
        return { ...entry, ...worst, samples: samples.length, passed: worst.gap >= entry.minPx };
      });

      const transitions = config.transitions.map(entry => {
        const carrier = node(entry.carrier);
        if (!(carrier instanceof SVGGeometryElement)) throw new Error("Carrier must be a single SVG path or shape.");
        if (!Number.isFinite(entry.maxStepPx) || entry.maxStepPx <= 0) throw new Error("Specify a per-frame maxStepPx.");
        const ink = node(entry.visible ?? entry.carrier);
        const aperture = node(entry.aperture);
        const frames = span(entry);
        const sample = frame => {
          seek(frame);
          const length = carrier.getTotalLength();
          const points = [0, .25, .5, .75, 1].map(f => carrier.getPointAtLength(length * f));
          const coordinates = svgPoints(carrier, points.map(p => [p.x, p.y])).map(
            p => [p.x - rootBounds.left, p.y - rootBounds.top]
          );
          const clip = getComputedStyle(aperture).clipPath;
          return { coordinates, inkVisible: visible(ink), apertureVisible: visible(aperture),
            clipped: clip.includes(entry.clipFragment), sameNode: node(entry.carrier) === carrier };
        };
        const forward = frames.map(sample);
        const backward = [...frames].reverse().map(sample).reverse();
        const distance = (a, b) => Math.max(...a.coordinates.map((p, i) =>
          Math.hypot(p[0] - b.coordinates[i][0], p[1] - b.coordinates[i][1])));
        const maxStep = Math.max(...forward.slice(1).map((a, i) => distance(a, forward[i])));
        const seekDelta = Math.max(...forward.map((a, i) => distance(a, backward[i])));
        const continuity = forward.every(a => a.sameNode && a.inkVisible && a.apertureVisible && a.clipped);
        const mask = document.getElementById(entry.clipFragment?.replace(/^#/, ""));
        const href = mask?.querySelector("use")?.getAttribute("href");
        const linkedMask = Boolean(carrier.id && href === "#" + carrier.id);
        return { ...entry, frames: frames.length, maxStep, seekDelta, continuity, linkedMask,
          passed: linkedMask && continuity && maxStep > 0 && maxStep <= entry.maxStepPx && seekDelta <= .1 };
      });
      return { separations, transitions };
    }, checks);

    const cdp = await page.createCDPSession();
    await cdp.send("DOM.enable");
    await cdp.send("CSS.enable");
    const { root } = await cdp.send("DOM.getDocument");
    const fonts = [];
    for (const entry of checks.fonts) {
      const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: entry.selector });
      if (!nodeId) throw new Error("Font target missing: " + entry.selector);
      const { fonts: seen } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
      fonts.push({ ...entry, seen, passed: seen.length > 0 &&
        seen.every(font => font.postScriptName === entry.postScriptName) });
    }
    const report = { ...geometry, fonts };
    console.log(JSON.stringify(report, null, 2));
    if (Object.values(report).flat().some(entry => !entry.passed)) process.exitCode = 2;
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
