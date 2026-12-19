#!/usr/bin/env node
/**
 * GenStudio Deterministic WebGL / MapLibre 3D / Three.js Frame-by-Frame Renderer
 * Drives any local HTML page exposing `window.__gsReady` (Promise) and `window.__gsSeek(tSec)`
 * through headless Chrome/Edge with hardware WebGL and pipes crisp frames directly to FFmpeg.
 *
 * Cross-device: uses local Chrome/Edge or HyperFrames/Playwright cached Chromium (zero cloud billing).
 */
import fs from "fs";
import path from "path";
import http from "http";
import { fileURLToPath } from "url";
import { spawn } from "child_process";
import { chromium } from "playwright";

function parseArgs(argv) {
  const args = { fps: 30, duration: 5, width: 1920, height: 1080, snapshot: "", query: "", mount: "" };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--html") args.html = argv[++i];
    else if (a === "--out") args.out = argv[++i];
    else if (a === "--fps") args.fps = Number(argv[++i]);
    else if (a === "--duration") args.duration = Number(argv[++i]);
    else if (a === "--width") args.width = Number(argv[++i]);
    else if (a === "--height") args.height = Number(argv[++i]);
    else if (a === "--snapshot") args.snapshot = argv[++i];
    else if (a === "--at") args.at = Number(argv[++i]);
    else if (a === "--query") args.query = argv[++i];
    else if (a === "--mount") args.mount = argv[++i];
  }
  if (!args.html || (!args.out && !args.snapshot)) {
    console.error("Usage: node tools/render_webgl.mjs --html <scene.html> (--out <out.mp4> | --snapshot <frame.png> --at <sec>) [--duration 5] [--fps 30] [--width 1920] [--height 1080]");
    process.exit(1);
  }
  return args;
}

function findBrowserExecutable() {
  const home = process.env.USERPROFILE || process.env.HOME || "";
  const candidates = [
    process.env.CHROME_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  const hfCache = path.join(home, ".cache", "hyperframes", "chrome", "chrome-headless-shell");
  if (fs.existsSync(hfCache)) {
    const dirs = fs.readdirSync(hfCache);
    for (const d of dirs) {
      const exe = path.join(hfCache, d, "chrome-headless-shell-win64", "chrome-headless-shell.exe");
      if (fs.existsSync(exe)) return exe;
    }
  }
  return undefined;
}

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
  ".ttf": "font/ttf",
  ".woff2": "font/woff2",
};

async function main() {
  const args = parseArgs(process.argv);
  const htmlAbs = path.resolve(args.html);
  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  const repoRoot = path.resolve(scriptDir, "..");
  const htmlDir = path.dirname(htmlAbs);
  const htmlFile = path.basename(htmlAbs);
  const managed = process.env.GENSTUDIO_MANAGED_WORKSPACE ? fs.realpathSync(process.env.GENSTUDIO_MANAGED_WORKSPACE) : null;
  if(managed&&!fs.realpathSync(htmlAbs).startsWith(managed+path.sep))throw Error("Scene outside managed project");
  const permittedExt=new Set([".html",".js",".mjs",".css",".json",".png",".jpg",".jpeg",".webp",".svg",".ttf",".woff",".woff2",".mp4",".webm",".wav",".mp3"]);

  const server = http.createServer((req, res) => {
    let urlPath;try{urlPath=decodeURIComponent((req.url||"/").split("?")[0]);}catch{res.writeHead(400);return res.end();}
    if(managed&&(req.method!=="GET"||urlPath.includes("\\")||urlPath.split("/").some(x=>x===".."||x.startsWith(".")))){res.writeHead(403);return res.end();}
    let filePath;
    if (urlPath.startsWith("/_genstudio/")) {
      filePath = path.join(repoRoot, urlPath.slice("/_genstudio/".length));
    } else if (args.mount && urlPath.startsWith("/_media/")) {
      filePath = path.join(path.resolve(args.mount), urlPath.slice("/_media/".length));
    } else {
      filePath = path.join(htmlDir, urlPath.replace(/^\/+/, ""));
    }
    if(managed){
      try{
        const real=fs.realpathSync(filePath);
        const roots=[path.join(managed,"scenes"),path.join(managed,"build"),path.join(managed,"assets"),path.join(repoRoot,"engine"),path.join(repoRoot,"node_modules","d3"),path.join(repoRoot,"node_modules","gsap"),path.join(repoRoot,"node_modules","roughjs")];
        if(!roots.some(root=>real.startsWith(root+path.sep))||!permittedExt.has(path.extname(real).toLowerCase()))throw Error("outside");
        filePath=real;
      }catch{res.writeHead(403);return res.end();}
    }
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream", "Access-Control-Allow-Origin": "*" });
      fs.createReadStream(filePath).pipe(res);
    } else {
      res.writeHead(404);
      res.end("Not found: " + urlPath);
    }
  });

  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  const executablePath = findBrowserExecutable();
  console.log(`[render_webgl] Browser: ${executablePath || "playwright-default"} | Port: ${port}`);

  const browser = await chromium.launch({
    executablePath,
    headless: true,
    chromiumSandbox: !!managed,
    args: [
      ...(!managed?["--no-sandbox","--disable-setuid-sandbox"]:[]),
      "--enable-webgl",
      "--ignore-gpu-blocklist",
      "--use-gl=angle",
      ...(process.platform==="win32"?["--use-angle=d3d11"]:[]),
      "--disable-dev-shm-usage",
    ],
  });

  const context=await browser.newContext({viewport:{width:args.width,height:args.height},deviceScaleFactor:1,serviceWorkers:managed?"block":"allow"});
  if(managed){
    const origin="http://127.0.0.1:"+port;
    await context.route("**/*",route=>{const url=new URL(route.request().url());return url.origin===origin?route.continue():route.abort();});
    if(typeof context.routeWebSocket!=="function")throw Error("Managed renderer requires WebSocket interception");
    await context.routeWebSocket("**/*",ws=>ws.close());
  }
  const page=await context.newPage();

  page.on("console", (msg) => {
    if (msg.type() === "error") console.error("[page error]", msg.text());
  });
  page.on("pageerror", (err) => console.error("[pageexception]", err.message));

  const qs = args.query ? (args.query.startsWith("?") ? args.query : "?" + args.query) : "";
  await page.goto(`http://127.0.0.1:${port}/${encodeURIComponent(htmlFile)}${qs}`, {
    waitUntil: "networkidle",
    timeout: 60000,
  });

  await page.evaluate(async () => {
    if (window.__gsReady) await window.__gsReady;
  });

  if (args.snapshot) {
    const t = args.at != null ? args.at : 0;
    await page.evaluate(async (sec) => {
      if (window.__gsSeek) await window.__gsSeek(sec);
    }, t);
    fs.mkdirSync(path.dirname(path.resolve(args.snapshot)), { recursive: true });
    await page.screenshot({ path: path.resolve(args.snapshot), type: "png" });
    console.log(`[render_webgl] Snapshot saved: ${args.snapshot} (t=${t}s)`);
  } else {
    const outAbs = path.resolve(args.out);
    fs.mkdirSync(path.dirname(outAbs), { recursive: true });
    const totalFrames = Math.round(args.duration * args.fps);
    const ff = spawn("ffmpeg", [
      "-y",
      "-f", "image2pipe",
      "-vcodec", "mjpeg",
      "-framerate", String(args.fps),
      "-i", "-",
      "-c:v", "libx264",
      "-preset", "medium",
      "-crf", "16",
      "-pix_fmt", "yuv420p",
      "-movflags", "+faststart",
      outAbs,
    ], { stdio: ["pipe", "inherit", "pipe"] });

    let ffErr = "";
    ff.stderr.on("data", (d) => { ffErr += d.toString(); });

    for (let f = 0; f < totalFrames; f++) {
      const t = f / args.fps;
      await page.evaluate(async (sec) => {
        if (window.__gsSeek) await window.__gsSeek(sec);
      }, t);
      const buf = await page.screenshot({ type: "jpeg", quality: 95 });
      if (!ff.stdin.write(buf)) {
        await new Promise((r) => ff.stdin.once("drain", r));
      }
      if (f % 30 === 0 || f === totalFrames - 1) {
        console.log(`[render_webgl] Frame ${f + 1}/${totalFrames} (${t.toFixed(2)}s)`);
      }
    }
    ff.stdin.end();
    const exitCode = await new Promise((r) => ff.on("close", r));
    if (exitCode !== 0) {
      console.error("[ffmpeg error]", ffErr.slice(-800));
      process.exit(exitCode);
    }
    console.log(`[render_webgl] Rendered OK: ${outAbs}`);
  }

  await browser.close();
  server.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
