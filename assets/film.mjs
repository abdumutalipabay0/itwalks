// Film a robot.html or race.html page: node film.mjs page.html out.gif [seconds] [width] [height]
// CLEAN=1 leaves out the panels. Needs Google Chrome (or CHROME=path) and ffmpeg.
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
const [page, out, secs = "6", W = "1000", H = "560"] = process.argv.slice(2);
const dir = mkdtempSync(join(tmpdir(), "film-")), port = 9000 + Math.floor(Math.random() * 900), fps = 15;
const chrome = spawn(process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${dir}/profile`, "--use-angle=metal", `--window-size=${W},${H}`, "file://" + resolve(page) + (process.env.CLEAN ? "#clean" : "")], { stdio: "ignore" });
const wait = ms => new Promise(r => setTimeout(r, ms));
let tab;
for (let i = 0; i < 50 && !tab; i++) { await wait(200); try { tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type == "page"); } catch {} }
const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
let id = 0; const waiting = new Map(); ws.onmessage = e => { const m = JSON.parse(e.data); waiting.get(m.id)?.(m.result); };
const send = (method, params = {}) => new Promise(r => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
await send("Emulation.setDeviceMetricsOverride", { width: +W, height: +H, deviceScaleFactor: 1, mobile: false });
await send("Runtime.evaluate", { expression: "document.getElementById('bar').style.display='none'" });
await wait(800);
for (let k = 0; k < secs * fps; k++) {
  await send("Runtime.evaluate", { expression: `itwalks.seek(${1 + k / fps});new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))`, awaitPromise: true });
  writeFileSync(join(dir, `f${String(k).padStart(4, "0")}.png`), Buffer.from((await send("Page.captureScreenshot", { format: "png" })).data, "base64"));
}
chrome.kill(); await wait(500);
spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(fps), "-i", join(dir, "f%04d.png"), "-vf", "split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle", out], { stdio: "inherit" });
rmSync(dir, { recursive: true, force: true });
