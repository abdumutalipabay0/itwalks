// The board as a server on this computer, so that a phone or a browser can open its pages as they are:  node firmware/sim/serve.mjs [robot-NAME.json] [--ready] [--only 1,2] [--horns 1.8] [--port 8080] [--seed 3] [--speed 1] [--built]
// --only 1,2: only these joints are built. --horns 1.8: no horn sits a tooth off, each one 1.8 degrees, to one side or the other. http://localhost:8080 is what http://192.168.4.1 will be. A page is read from firmware/pages/ anew each time; with --built it is the one that lies in the program, itwalks/pages.h. /world tells how the robot really stands; {"volts": 9.5} sent there changes the world, {"reseat": 5} takes the horn of joint 5 off and puts it on again as it should be, {"dip": true} is a dip of the supply, {"gone": true} means that nobody hears it any more.
// Lines typed here go over the cable: hello, or {"do":"wifi"}.
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { extname, join, normalize } from 'node:path';
import { Board } from './board.js';

const args = process.argv.slice(2), option = (name, usual) => { const i = args.indexOf(name); return i < 0 ? usual : args.splice(i, 2)[1]; };
const port = +option('--port', 8080), seed = +option('--seed', 1), speed = +option('--speed', 1), only = option('--only', '').split(',').filter(Boolean).map(Number), horns = +option('--horns', NaN), ready = args.includes('--ready'), built = args.includes('--built'), file = args.find(a => !a.startsWith('--'));
const pages = fileURLToPath(new URL('../pages/', import.meta.url));
const KIND = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webp': 'image/webp' };
const robot = file && await readFile(file, 'utf8'), missing = only.length ? JSON.parse(robot).joints.map((_, j) => j).filter(j => !only.includes(j)) : [];
const board = (await Board.start({ seed, ready, robot, missing, ...isNaN(horns) ? {} : { horns: Array.from({ length: 32 }, (_, i) => i % 3 ? horns : -horns) } })).run(speed);
let gone = false;
const talking = new Set();
/** A page out of the program, as the board sends it. */
const inside = async path => { const m = new RegExp(`\\{"${path === '/index.html' ? '/' : path}", "([^"]+)", (\\w+),`).exec(await readFile(new URL('../itwalks/pages.h', import.meta.url), 'utf8')); if (!m) throw 0; const text = await readFile(new URL('../itwalks/pages.h', import.meta.url), 'utf8'), at = text.indexOf(m[2] + '[] = {') + m[2].length + 6; return [gunzipSync(Buffer.from(text.slice(at, text.indexOf('}', at)).split(',').map(Number))), m[1]]; };

const server = createServer(async (q, a) => {
  const path = new URL(q.url, 'http://x').pathname, parts = [];
  if (gone && path !== '/world') return void q.socket.destroy();
  for await (const p of q) parts.push(p);
  const body = Buffer.concat(parts).toString(), json = (x, code = 200) => { a.writeHead(code, { 'Content-Type': 'application/json' }); a.end(x); };
  try {
    if (path === '/world') {
      if (q.method === 'POST') { const { reseat, dip, gone: away, ...more } = JSON.parse(body); Object.assign(board.world, more); if (away !== undefined && (gone = away)) for (const s of talking) s.destroy(); if (reseat !== undefined) board.reseat(reseat); if (dip) board.dip(); }
      return json(JSON.stringify({ world: board.world, joints: board.robot?.joints.map(j => j.name), truth: board.robot ? board.truth : [], servos: board.servos }));
    }
    if (['/state', '/robot.json', '/do'].includes(path)) { const r = await board.fetch(path, { method: q.method, body }); return json(await r.text(), r.status); }
    if (built) { const [x, kind] = await inside(path); a.writeHead(200, { 'Content-Type': kind, 'Cache-Control': 'no-store' }); return void a.end(x); }
    const at = join(pages, normalize(path === '/' ? '/index.html' : path));
    if (!at.startsWith(pages)) throw 0;
    const x = await readFile(at);
    a.writeHead(200, { 'Content-Type': KIND[extname(at)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    a.end(x);
  } catch (e) { a.writeHead(e instanceof SyntaxError ? 400 : 404); a.end(); }
});
server.on('upgrade', (q, s) => {
  if (gone) return s.destroy();
  talking.add(s);
  s.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + createHash('sha1').update(q.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64') + '\r\n\r\n');
  const page = board.socket(), send = (what, x) => { const b = Buffer.from(x), h = b.length < 126 ? Buffer.from([0x80 | what, b.length]) : Buffer.from([0x80 | what, 126, b.length >> 8, b.length & 255]); s.write(Buffer.concat([h, b])); };
  let got = Buffer.alloc(0);
  page.onmessage = e => send(1, e.data);
  s.on('data', d => {
    got = Buffer.concat([got, d]);
    for (;;) {
      if (got.length < 6) return;
      let n = got[1] & 127, at = 2;
      if (n === 126) { n = got.readUInt16BE(2); at = 4; } else if (n === 127) return s.destroy();
      if (got.length < at + 4 + n) return;
      const x = Buffer.from(got.subarray(at + 4, at + 4 + n)).map((c, i) => c ^ got[at + i % 4]), what = got[0] & 15;
      got = got.subarray(at + 4 + n);
      if (what === 1) page.send(x.toString()); else if (what === 9) send(10, x); else if (what === 8) { send(8, x); s.end(); }
    }
  });
  s.on('close', () => { talking.delete(s); page.close(); });
  s.on('error', () => {});
});
server.listen(port, () => console.log(`http://localhost:${server.address().port}   ${board.robot ? board.robot.name : 'a board without a robot'}, ${board.state.state}`));
createInterface({ input: process.stdin }).on('line', l => l.trim() && console.log(board.hear(l, true)));
