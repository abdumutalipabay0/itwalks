// The film of the whole way: node firmware/sim/film/film.mjs OUT.mp4 --robot robot-NAME.json --physics walk/robot.xml [--drawing robot-NAME.json with more triangles] [--from s] [--to s] [--shots folder]
// A robot file with every triangle: TRIANGLES in robot_file.py. Needs Chrome, ffmpeg and ITWALKS_MUJOCO, the unpacked @mujoco/mujoco package. Made for a dog with twelve servos.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { start } from '../../../web/test/chrome.mjs';

const args = process.argv.slice(2), option = (n, usual) => { const i = args.indexOf('--' + n); return i < 0 ? usual : args.splice(i, 2)[1]; }, root = fileURLToPath(new URL('../../../', import.meta.url));
const robot = option('robot'), files = { '/film/robot.json': robot, '/film/drawing.json': option('drawing', robot), '/film/physics.json': option('physics') }, from = +option('from', 0), to = +option('to', 1e9), shots = option('shots'), every = +option('every', 30), out = args[0];
/** robot.xml of `walk` without its shapes to look at: for the physics alone. */
const physics = xml => JSON.stringify({ home: /<key [^>]*qpos="([^"]+)"/.exec(xml)[1].split(/\s+/).map(Number), xml: xml.replace(/<asset>[\s\S]*?<\/asset>/, '').replace(/<visual>[\s\S]*?<\/visual>/, '').replace(/<geom [^>]*(type="mesh"|mesh="|group="2")[^>]*\/>/g, '').replace(/<sensor>[\s\S]*?<\/sensor>/, '').replace(/<(light|camera) [^>]*\/>/g, '').replace(/ material="[^"]*"/g, '') });
const KIND = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };
const server = createServer((q, a) => {
  const p = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = files[p] || (p.startsWith('/mujoco/') ? join(process.env.ITWALKS_MUJOCO, normalize(p.slice(8))) : p.startsWith('/film/') ? fileURLToPath(new URL('.' + normalize(p.slice(5)), import.meta.url)) : join(root, normalize(p)));
  if (!existsSync(f) || statSync(f).isDirectory()) return a.writeHead(404).end();
  let x = readFileSync(f);
  if (p === '/film/physics.json' && f.endsWith('.xml')) x = physics(x.toString());
  if (/\/(flash|index)\.html$/.test(p)) x = x.toString().replace('<meta charset="utf-8">', '<meta charset="utf-8"><script src="/film/clock.js"></script><script>parent.dress(window)</script>');
  // nothing is written here: the board of the film is a made-up one. How it is written stands in cable.js, and web/test/flash.test.mjs does it with an emulated chip
  if (p.endsWith('/flash/cable.js')) x = x.toString().replace(/export async function flash\(port, manifest, base, on\) \{/, "export async function flash(port, manifest, base, on) { on.found('ESP32'); for (let i = 0; i <= 100; i++) { on.step(i / 100); await sleep(32) } return }\nasync function real(port, manifest, base, on) {");
  if (p.endsWith('/flash/firmware/manifest.json')) x = x.toString().replace(/"version": "[^"]+"/, '"version": "new"');
  a.writeHead(200, { 'content-type': KIND[extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(x);
});
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const chrome = await start({ gpu: true }), p = await chrome.open('web/icon.svg', { width: 1280, height: 720, dpr: 1.5 }); p.errors.length = 0;
await p.send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/film/film.html` });
await p.until('window.ready', 60000);
if (shots) mkdirSync(shots, { recursive: true });
const ff = out && spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', '30', '-i', '-', '-vf', 'format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', '19', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
let was = '', n = 0;
try {
  for (;;) {
    const s = await p.js('window.frame()');
    if (s.page !== was) console.log(s.t.toFixed(1), was = s.page);
    if (s.t >= from) {
      if (ff) { const r = await p.send('Page.captureScreenshot', { format: 'jpeg', quality: 95, optimizeForSpeed: true }); if (!ff.stdin.write(Buffer.from(r.data, 'base64'))) await new Promise(ok => ff.stdin.once('drain', ok)); }
      if (shots && n % every === 0) { const r = await p.send('Page.captureScreenshot', { format: 'png' }); writeFileSync(join(shots, `f${s.t.toFixed(1).padStart(5, '0')}.png`), Buffer.from(r.data, 'base64')); }
      n++;
    }
    if (s.over || s.t > to) break;
  }
} catch (e) { console.error(e.message); } finally { console.log(p.errors.slice(0, 4), n, 'pictures'); if (ff) { ff.stdin.end(); await new Promise(ok => ff.once('exit', ok)); } await chrome.stop(); server.close(); }
