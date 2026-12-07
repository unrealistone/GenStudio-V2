#!/usr/bin/env node
/**
 * GenStudio Fast GPU 3D-to-MP4 Renderer (Three.js / WebGL2 + Chrome WebCodecs + FFmpeg -c:v copy)
 *
 * Zero-copy GPU encoding: captures frames directly from `<canvas id="gl-canvas">` (or `window.__gsCanvas`)
 * via Chrome's native WebCodecs `VideoEncoder` (hardware H.264 Annex-B), remuxes losslessly to MP4 with
 * `ffmpeg -c:v copy`, and writes an in-memory 2x2 verification sheet in the same pass (zero extra FFmpeg time).
 *
 * Page contract:
 *   - `window.__gsReady` (Promise) or `window.__hf.buildReady` (Record<string, Promise>)
 *   - `window.__gsSeek(timeSec, frameIdx)` or `window.addEventListener("hf-seek", e => ...)`
 *   - Optional `window.__gsCanvas` (HTMLCanvasElement to encode; defaults to `#gl-canvas`)
 *   - Optional `window.__GS_CONFIG` injected before load when `--config <file.json>` is passed
 *
 * Usage:
 *   node tools/render_webcodecs.mjs --html <scene.html> --out <out.mp4> [--sheet <2x2.png>] [--config <cfg.json>] [--fps 30] [--duration 9] [--width 1920] [--height 1080] [--bitrate 16000000]
 */
import fs from "fs";
import path from "path";
import http from "http";
import { fileURLToPath, pathToFileURL } from "url";
import { spawnSync } from "child_process";
import { createRequire } from "module";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
function loadPlaywright() {
  const candidates = [
    path.join(repoRoot, "package.json"),
    path.join(repoRoot, "tools", ".runtime", "motion-tools", "package.json"),
    path.join(repoRoot, "tools", ".runtime", "showreel-tools", "package.json"),
  ];
  for (const pkg of candidates) {
    if (!fs.existsSync(pkg)) continue;
    try {
      return createRequire(pkg)("playwright");
    } catch {}
  }
  throw new Error("Playwright not found in repo root or tools/.runtime/*/node_modules");
}
const { chromium } = loadPlaywright();

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".hdr": "application/octet-stream",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".bin": "application/octet-stream",
};

function findBrowserExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return undefined;
}

function parseArgs(argv) {
  const args = { fps: 0, duration: 0, width: 1920, height: 1080, bitrate: 16_000_000, sheet: "", config: "", fileUrl: false };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--html") args.html = argv[++i];
    else if (a === "--out") args.out = argv[++i];
    else if (a === "--sheet") args.sheet = argv[++i];
    else if (a === "--config") args.config = argv[++i];
    else if (a === "--fps") args.fps = Number(argv[++i]);
    else if (a === "--duration") args.duration = Number(argv[++i]);
    else if (a === "--width") args.width = Number(argv[++i]);
    else if (a === "--height") args.height = Number(argv[++i]);
    else if (a === "--bitrate") args.bitrate = Number(argv[++i]);
    else if (a === "--file-url") args.fileUrl = true;
  }
  if (!args.html || !args.out) {
    console.error("Usage: node tools/render_webcodecs.mjs --html <scene.html> --out <out.mp4> [--sheet <2x2.png>] [--config <cfg.json>] [--fps 30] [--duration 9]");
    process.exit(1);
  }
  return args;
}

async function main() {
  const t0 = performance.now();
  const args = parseArgs(process.argv);
  const cfgObj = args.config ? JSON.parse(fs.readFileSync(path.resolve(args.config), "utf-8")) : null;
  if (!args.fps) args.fps = cfgObj?.fps || 30;
  if (!args.duration) args.duration = cfgObj?.duration || 9;

  const htmlAbs = path.resolve(args.html);
  const htmlDir = path.dirname(htmlAbs);
  const htmlFile = path.basename(htmlAbs);
  const outAbs = path.resolve(args.out);
  const sheetAbs = args.sheet ? path.resolve(args.sheet) : outAbs.replace(/\.mp4$/i, "_sheet.png");
  fs.mkdirSync(path.dirname(outAbs), { recursive: true });
  fs.mkdirSync(path.dirname(sheetAbs), { recursive: true });
  const rawH264 = outAbs.replace(/\.mp4$/i, ".h264");

  let h264Done, sheetDone;
  const pH264 = new Promise((r) => (h264Done = r));
  const pSheet = new Promise((r) => (sheetDone = r));

  const server = http.createServer((req, res) => {
    const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
    if (req.method === "POST" && (urlPath === "/_upload_h264" || urlPath === "/_upload_sheet")) {
      const bufs = [];
      req.on("data", (c) => bufs.push(c));
      req.on("end", () => {
        const buf = Buffer.concat(bufs);
        if (urlPath === "/_upload_h264") {
          fs.writeFileSync(rawH264, buf);
          h264Done(buf.length);
        } else {
          fs.writeFileSync(sheetAbs, buf);
          sheetDone(buf.length);
        }
        res.writeHead(200);
        res.end("OK");
      });
      return;
    }
    const safePath = path.normalize(urlPath.replace(/^\/+/, "")).replace(/^(\.\.[/\\])+/, "");
    const filePath = urlPath.startsWith("/_genstudio/")
      ? path.join(repoRoot, urlPath.slice("/_genstudio/".length))
      : path.join(htmlDir, safePath);
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      res.writeHead(200, { "Content-Type": MIME[path.extname(filePath).toLowerCase()] || "application/octet-stream" });
      fs.createReadStream(filePath).pipe(res);
    } else {
      res.writeHead(404);
      res.end("Not found");
    }
  });

  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;

  const tLaunch = performance.now();
  const browser = await chromium.launch({
    executablePath: findBrowserExecutable(),
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--use-angle=d3d11",
      "--enable-webgl",
      "--enable-gpu-rasterization",
      "--enable-accelerated-video-encode",
      "--ignore-gpu-blocklist",
      `--window-size=${args.width},${args.height}`,
    ],
  });

  const context = await browser.newContext({ viewport: { width: args.width, height: args.height }, deviceScaleFactor: 1 });
  let page = await context.newPage();
  const attachBridge = async (p) => {
    p.on("pageerror", (e) => console.error("[PAGEERROR]", e.message));
    if (cfgObj) {
      await p.addInitScript((c) => { window.__GS_CONFIG = c; }, cfgObj);
    }
    await p.exposeFunction("__gsPushH264", (b64) => {
      h264ChunksFromBridge.push(Buffer.from(b64, "base64"));
    });
    await p.exposeFunction("__gsFinishH264", () => {
      const buf = Buffer.concat(h264ChunksFromBridge);
      fs.writeFileSync(rawH264, buf);
      h264ChunksFromBridge = [];
      h264Done(buf.length);
    });
    await p.exposeFunction("__gsWriteSheet", (b64) => {
      const buf = Buffer.from(b64, "base64");
      fs.writeFileSync(sheetAbs, buf);
      sheetDone(buf.length);
    });
  };
  let useFileUrl = args.fileUrl;
  let h264ChunksFromBridge = [];
  await attachBridge(page);

  if (useFileUrl) {
    await page.goto(pathToFileURL(htmlAbs).href, { waitUntil: "domcontentloaded" });
  } else {
    try {
      await page.goto(`http://127.0.0.1:${port}/${htmlFile}`, { waitUntil: "domcontentloaded" });
    } catch (e) {
      if (String(e?.message || "").includes("ERR_NETWORK_ACCESS_DENIED")) {
        useFileUrl = true;
        await page.close();
        page = await context.newPage();
        await attachBridge(page);
        await page.goto(pathToFileURL(htmlAbs).href, { waitUntil: "domcontentloaded" });
      } else {
        throw e;
      }
    }
  }
  await page.evaluate(async () => {
    if (window.__gsReady) await window.__gsReady;
    else if (window.__hf?.buildReady) await Promise.all(Object.values(window.__hf.buildReady));
  });
  const launchSec = (performance.now() - tLaunch) / 1000;

  const totalFrames = Math.round(args.duration * args.fps);
  const stats = await page.evaluate(
    async ({ totalFrames, fps, width, height, bitrate, useFileUrl }) => {
      const canvas = window.__gsCanvas || document.getElementById("gl-canvas") || document.querySelector("canvas");
      if (!canvas) throw new Error("No <canvas> element found");
      const glEl = document.getElementById("gl-canvas") || canvas;
      const gl = glEl ? (glEl.getContext("webgl2") || glEl.getContext("webgl")) : null;
      let glRenderer = gl ? "webgl" : "2d-canvas";
      if (gl) {
        const dbg = gl.getExtension("WEBGL_debug_renderer_info");
        if (dbg) glRenderer = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL);
      }

      const sheet = document.createElement("canvas");
      sheet.width = width;
      sheet.height = height;
      const sctx = sheet.getContext("2d", { alpha: false });
      const sheetFrames = [
        Math.round(totalFrames * 0.08),
        Math.round(totalFrames * 0.36),
        Math.round(totalFrames * 0.66),
        Math.round(totalFrames * 0.90),
      ];

      const configs = [
        { codec: "avc1.64002a", width, height, bitrate, framerate: fps, hardwareAcceleration: "prefer-hardware", avc: { format: "annexb" } },
        { codec: "avc1.4d002a", width, height, bitrate, framerate: fps, hardwareAcceleration: "prefer-hardware", avc: { format: "annexb" } },
        { codec: "avc1.64002a", width, height, bitrate, framerate: fps, hardwareAcceleration: "no-preference", avc: { format: "annexb" } },
      ];
      let chosen = null;
      for (const cfg of configs) {
        try {
          if ((await VideoEncoder.isConfigSupported(cfg)).supported) {
            chosen = cfg;
            break;
          }
        } catch {}
      }
      if (!chosen) throw new Error("No WebCodecs H.264 encoder supported");

      const chunks = [];
      let encErr = null;
      const encoder = new VideoEncoder({
        output: (chunk) => {
          const u8 = new Uint8Array(chunk.byteLength);
          chunk.copyTo(u8);
          chunks.push(u8);
        },
        error: (e) => (encErr = e),
      });
      encoder.configure(chosen);

      const tLoop = performance.now();
      for (let f = 0; f < totalFrames; f++) {
        if (encErr) throw encErr;
        const t = f / fps;
        if (window.__gsSeek) window.__gsSeek(t, f);
        else window.dispatchEvent(new CustomEvent("hf-seek", { detail: { time: t } }));

        const tileIdx = sheetFrames.indexOf(f);
        if (tileIdx !== -1) {
          const tx = (tileIdx % 2) * (width / 2);
          const ty = Math.floor(tileIdx / 2) * (height / 2);
          sctx.drawImage(canvas, tx, ty, width / 2, height / 2);
        }

        const vf = new VideoFrame(canvas, {
          timestamp: Math.round((f * 1_000_000) / fps),
          duration: Math.round(1_000_000 / fps),
        });
        encoder.encode(vf, { keyFrame: f % fps === 0 });
        vf.close();

        while (encoder.encodeQueueSize > 8) {
          await new Promise((r) => setTimeout(r, 1));
        }
      }

      await encoder.flush();
      encoder.close();
      const loopSec = (performance.now() - tLoop) / 1000;

      if (useFileUrl) {
        const toB64 = (u8) => {
          let bin = "";
          const step = 0x8000;
          for (let i = 0; i < u8.length; i += step) {
            bin += String.fromCharCode(...u8.subarray(i, i + step));
          }
          return btoa(bin);
        };
        const batchMax = 1024 * 1024;
        let batch = [];
        let batchBytes = 0;
        const flushBatch = async () => {
          if (!batch.length) return;
          const merged = new Uint8Array(batchBytes);
          let off = 0;
          for (const c of batch) { merged.set(c, off); off += c.length; }
          await window.__gsPushH264(toB64(merged));
          batch = [];
          batchBytes = 0;
        };
        for (const c of chunks) {
          batch.push(c);
          batchBytes += c.length;
          if (batchBytes >= batchMax) await flushBatch();
        }
        await flushBatch();
        await window.__gsFinishH264();
        const sheetBlob = await new Promise((res) => sheet.toBlob(res, "image/png"));
        const sheetU8 = new Uint8Array(await sheetBlob.arrayBuffer());
        await window.__gsWriteSheet(toB64(sheetU8));
      } else {
        const [sheetBlob] = await Promise.all([
          new Promise((res) => sheet.toBlob(res, "image/png")),
          fetch("/_upload_h264", { method: "POST", body: new Blob(chunks) }),
        ]);
        await fetch("/_upload_sheet", { method: "POST", body: sheetBlob });
      }

      return { glRenderer, codec: chosen.codec, loopSec };
    },
    { totalFrames, fps: args.fps, width: args.width, height: args.height, bitrate: args.bitrate, useFileUrl }
  );

  await Promise.all([pH264, pSheet]);
  await browser.close();
  server.close();

  const tMux = performance.now();
  const mux = spawnSync(
    "ffmpeg",
    ["-y", "-r", String(args.fps), "-f", "h264", "-i", rawH264, "-c:v", "copy", "-movflags", "+faststart", outAbs],
    { encoding: "utf-8" }
  );
  if (mux.status !== 0) {
    console.error(mux.stderr);
    process.exit(mux.status || 1);
  }
  fs.unlinkSync(rawH264);
  const muxSec = (performance.now() - tMux) / 1000;
  const totalSec = (performance.now() - t0) / 1000;

  console.log(
    JSON.stringify(
      {
        out: outAbs,
        sheet: sheetAbs,
        size_bytes: fs.statSync(outAbs).size,
        gl_renderer: stats.glRenderer,
        launch_sec: Number(launchSec.toFixed(2)),
        loop_sec: Number(stats.loopSec.toFixed(2)),
        mux_sec: Number(muxSec.toFixed(2)),
        total_sec: Number(totalSec.toFixed(2)),
        effective_fps: Number((totalFrames / stats.loopSec).toFixed(1)),
      },
      null,
      2
    )
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
