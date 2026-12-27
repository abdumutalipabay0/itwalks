// A board to play with, for whoever builds the pages: no ESP32, no servos, and still everything answers as the real one does. It runs the same program (core.js is brain.cpp
// for the browser); only the world around it is made up here: a servo board, servos whose wires are mixed up, some that turn the other way, a horn that sits a tooth off, a battery.
//
//   import { Board } from './board.js';
//   const b = await Board.start({ robot: await (await fetch('robot-dog.json')).text() });      // or without robot: a board that was just flashed
//   b.ask({ do: 'find' })                        one message, the answer at once
//   b.run()                                      time passes. b.advance(3): three seconds at once, for tests
//   b.socket()  b.fetch('/state')  b.port()      the same behind a WebSocket, fetch, and a port of Web Serial: the pages need not know
//   b.truth                                      how the robot really stands: degrees of every joint, whatever the program believes
//   b.world                                      what the world is like, see WORLD. Change it while it runs: b.world.volts = 9.5
import packed from './core.js';

export const WORLD = {
  plugs: null,              // plug of each joint; null: mixed up
  ways: null,               // 1 or -1 for each joint; null: some are the other way round
  horns: null,              // how far the horn of each servo sits off, degrees; null: a little, and one of them a whole tooth
  travel: 180,              // how far the servos really turn between 500 and 2500 us: 180 or 270
  missing: [],              // joints whose plug is not in, or that are not built yet
  boards: 1, data: 21, clock: 22,        // servo boards, and the pins on which they hang. 0: none
  loose: false,             // the wire of the servo board is off
  volts: 11.8,              // battery. null: no wire measures it. 0: it is off
  speed: 350,               // degrees a second of a servo
  seed: 1,                  // another one mixes the wires another way
};

let program;
const unpack = async () => {
  const raw = Uint8Array.from(atob(packed), c => c.charCodeAt(0));
  return WebAssembly.compile(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
};
const utf8 = new TextEncoder(), text = new TextDecoder();
export const crc32 = s => {                       // as `put` wants it
  let c = -1;
  for (const b of typeof s === 'string' ? utf8.encode(s) : s) { c ^= b; for (let k = 0; k < 8; k++) c = c >>> 1 ^ (c & 1 ? 0xEDB88320 : 0); }
  return (~c >>> 0).toString(16).padStart(8, '0');
};

export class Board {
  static async start(options = {}) {
    program ||= unpack();
    const { robot, files, ready, ...world } = options, b = new Board(await program, world, files);
    b.power();
    if (robot) b.load(typeof robot === 'string' ? robot : JSON.stringify(robot));
    if (ready) b.setUp();
    return b;
  }

  constructor(program, world, files) {
    this.program = program;
    this.world = { ...WORLD, ...world };
    this.files = new Map(Object.entries(files || {}).map(([k, v]) => [k, typeof v === 'string' ? utf8.encode(v) : v]));      // what stays when the power goes
    this.now = 0; this.dice = this.world.seed * 7919 + 1; this.listeners = new Set(); this.pins = {}; this.servos = []; this.again = 0; this.regs = [0, 1].map(() => new Uint8Array(256));
    this.dip();
  }

  // ------------------------------------------------------------ the program
  power() {                                       // it gets power, or starts again
    const memory = () => new Uint8Array(this.c.memory.buffer), name = p => { const m = memory(); let e = p; while (m[e]) e++; return text.decode(m.subarray(p, e)); };
    const there = (d, c, a) => !this.world.loose && d === this.world.data && c === this.world.clock && a >= 0x40 && a < 0x40 + this.world.boards;
    this.c = new WebAssembly.Instance(this.program, { board: {
      ms: () => this.now >>> 0,
      random: () => Math.floor(this.chance() * 2 ** 32),
      restart: () => { this.again = this.now + 500; },
      put: (d, c, a, p, n) => a === 0x70 && there(d, c, 0x40) ? (this.regs.slice(0, this.world.boards).forEach((_, k) => this.write(k, memory().slice(p, p + n))), 1) : there(d, c, a) ? (this.write(a - 0x40, memory().slice(p, p + n)), 1) : 0,
      get: (d, c, a, from, p, n) => { if (!there(d, c, a)) return 0; for (let i = 0; i < n; i++) memory()[p + i] = this.regs[a - 0x40][from + i & 255]; return n; },
      pulse: (pin, us) => { this.pins[pin] = us; },
      volts: () => this.world.volts === null ? -1 : this.world.volts / this.divider,
      read: (f, at, p, n) => { const x = this.files.get(name(f)); if (!x) return -1; const part = x.subarray(at, at + n); memory().set(part, p); return part.length; },
      write: (f, at, p, n) => { const k = name(f), old = at ? this.files.get(k) : new Uint8Array(0), x = new Uint8Array(old.length + n); x.set(old); x.set(memory().slice(p, p + n), old.length); this.files.set(k, x); return 1; },
      rename: (a, b) => { const x = this.files.get(name(a)); if (!x) return 0; this.files.set(name(b), x); this.files.delete(name(a)); return 1; },
      remove: f => { this.files.delete(name(f)); },
    } }).exports;
    this.c._initialize();
    this.pins = {};
    this.c.begin();
    this.body();
  }
  chance() { this.dice = this.dice * 1103515245 + 12345 >>> 0; return (this.dice >>> 8 & 0xffff) / 65536; }
  said(n) { return text.decode(new Uint8Array(this.c.memory.buffer, this.c.output(), n)); }
  hear(line, cable) {                             // one line, as it is. -> the answer as text, '' if there is none
    const b = utf8.encode(line).subarray(0, this.c.size() - 1), m = new Uint8Array(this.c.memory.buffer);
    m.set(b, this.c.input()); m[this.c.input() + b.length] = 0;
    const answer = this.said(this.c.hear(cable ? 1 : 0));
    if (/"(put|part|forget)"/.test(line)) this.body();
    return answer;
  }
  ask(message, cable = true) { return JSON.parse(this.hear(typeof message === 'string' ? message : JSON.stringify(message), cable)); }
  get state() { return JSON.parse(this.said(this.c.tell())); }
  get pose() { return JSON.parse(this.said(this.c.pose())); }
  load(file) {                                    // a robot file, as the page sends it
    this.ask({ do: 'put', size: utf8.encode(file).length, crc: crc32(file) });
    let a;
    for (let at = 0; at < file.length; at += 1000) { a = this.ask({ do: 'part', at, text: file.slice(at, at + 1000) }); if (!a.ok) throw new Error(a.say); }
    return a;
  }

  // ------------------------------------------------------------ the world
  body() {                                        // which robot hangs on it now
    const raw = this.files.get('robot.json');
    this.robot = raw ? JSON.parse(text.decode(raw)) : null;
    this.divider = this.robot?.battery?.divider || 4;
    const J = this.robot?.joints || [], w = this.world, was = this.servos.key, key = (this.robot?.body || '') + J.length;
    if (was === key) return;
    const count = Math.max(J.length, 16 * Math.max(1, w.boards)), order = [...Array(count).keys()];
    for (let i = count - 1; i > 0; i--) { const k = Math.floor(this.chance() * (i + 1)); [order[i], order[k]] = [order[k], order[i]]; }
    const pins = this.robot?.servo?.board === 'pins' && !w.boards && [13, 18, 19, 23, 25, 26, 27, 32, 33, 4, 16, 17, 14], tooth = 360 / (this.robot?.servo?.teeth || 25), off = Math.floor(this.chance() * J.length);
    this.servos = J.map((j, i) => ({
      plug: j.plug ?? w.plugs?.[i] ?? (pins ? pins[order.filter(k => k < J.length)[i]] : order[i]), way: j.way ?? w.ways?.[i] ?? (this.chance() < .5 ? -1 : 1),
      horn: w.horns?.[i] ?? (j.plug !== undefined ? 0 : Math.round((this.chance() * 8 - 4) * 10) / 10 + (i === off ? tooth : 0)), at: this.chance() * 50 - 25, on: false }));       // at: degrees from the middle of the servo
    this.servos.key = key;
  }
  write(b, m) {                                   // to the servo board, a PCA9685: its registers
    const r = this.regs[b];
    if (m[0] === 0xFD && m[1] & 0x10) { for (let c = 0; c < 16; c++) { r[8 + 4 * c] = 0; r[9 + 4 * c] = 0x10; } return; }
    if (m[0] === 0xFE && !(r[0] & 0x10)) return;
    for (let i = 1; i < m.length; i++) r[m[0] + i - 1 & 255] = m[i];
  }
  dip() { for (const r of this.regs) { r.fill(0); r[0] = 0x11; r[0xFE] = 0x1E; for (let c = 0; c < 16; c++) r[9 + 4 * c] = 0x10; } }       // its power went away for a moment
  pulse(plug) {                                   // us that a plug gets, 0: none
    if (!this.world.boards) return this.pins[plug] || 0;
    const r = this.regs[plug >> 4], c = 6 + 4 * (plug & 15);
    if (!r || plug >= 16 * this.world.boards || r[0] & 0x10 || r[c + 3] & 0x10) return 0;
    return ((r[c + 2] | (r[c + 3] & 15) << 8) - (r[c] | (r[c + 1] & 15) << 8)) * 1e6 * (r[0xFE] + 1) / 25e6;
  }
  get truth() {
    return this.servos.map((s, i) => { const j = this.robot.joints[i]; return j.zero + s.way * (s.at + s.horn) / (j.ratio || 1); });
  }
  step() {                                        // 20 ms
    this.now += 20;
    if (this.again && this.now >= this.again) { this.again = 0; this.power(); }
    this.c.step();
    const most = this.world.speed * .02;
    this.servos.forEach((s, i) => {
      const us = this.world.missing.includes(i) || this.world.volts === 0 ? 0 : this.pulse(s.plug);
      s.on = us > 0;
      if (s.on) s.at += Math.max(-most, Math.min(most, (us - 1500) * this.world.travel / 2000 - s.at));
    });
    this.now % 100 || this.tellAll();
    for (const l of this.listeners) if (l.hz && this.now - l.posed >= 1000 / l.hz) { l.posed = this.now; l.tell(this.said(this.c.pose())); }
  }
  advance(seconds) { for (let k = Math.round(seconds * 50); k > 0; k--) this.step(); return this; }
  run(speed = 1) {                                // real time, until stop()
    this.stop();
    let from = performance.now(), done = 0;
    this.timer = setInterval(() => { const due = (performance.now() - from) * speed / 20; if (due - done > 500) done = due - 1; for (; done < due; done++) this.step(); }, 20);
    this.timer.unref?.();
    return this;
  }
  stop() { clearInterval(this.timer); }

  // ------------------------------------------------------------ as link.h: who hears what
  listen(tell) { const l = { tell, seen: -1, told: -1e9, posed: 0, hz: 0 }; this.listeners.add(l); return l; }
  tellAll() {
    for (const l of this.listeners) if (l.open !== false && (l.seen !== this.c.changed() || this.now - l.told >= 1000)) { l.seen = this.c.changed(); l.told = this.now; l.tell(this.said(this.c.tell())); }
  }
  talk(l, line, cable) { const a = this.hear(line, cable); if (this.c.watch() >= 0) l.hz = this.c.watch(); if (a) l.tell(a); }

  socket() {                                      // new WebSocket('ws://192.168.4.1/ws')
    const s = new EventTarget(), fire = (type, more) => { const e = Object.assign(new Event(type), more); s['on' + type]?.(e); s.dispatchEvent(e); };
    const l = this.listen(data => queueMicrotask(() => s.readyState === 1 && fire('message', { data })));
    l.open = false;
    s.readyState = 0;
    s.send = data => { if (s.readyState !== 1) throw new DOMException('not open', 'InvalidStateError'); this.talk(l, String(data), false); };
    s.close = () => { if (s.readyState > 1) return; s.readyState = 3; this.listeners.delete(l); queueMicrotask(() => fire('close')); };
    queueMicrotask(() => { if (s.readyState) return; s.readyState = 1; l.open = true; fire('open'); this.tellAll(); });
    return s;
  }
  async fetch(path, init = {}) {                  // fetch('/state'), '/robot.json', '/do'
    const p = new URL(path, 'http://192.168.4.1/').pathname, way = (init.method || 'GET').toUpperCase(), json = (x, status = 200) => new Response(x, { status, headers: { 'Content-Type': 'application/json' } });
    if (way === 'GET' && p === '/state') return json(this.said(this.c.tell()));
    if (way === 'GET' && p === '/robot.json') return this.files.has('robot.json') ? json(this.files.get('robot.json')) : new Response('', { status: 404 });
    if (way === 'POST' && p === '/do') return json(this.hear(String(init.body), false));
    if (way === 'PUT' && p === '/robot.json') {
      const file = typeof init.body === 'string' ? init.body : await new Response(init.body).text();
      let a = this.ask({ do: 'put', size: utf8.encode(file).length }, false);
      for (let at = 0; a.ok && at < file.length; at += 1000) a = this.ask({ do: 'part', at, text: file.slice(at, at + 1000) }, false);
      return json(JSON.stringify(a), a.ok ? 200 : 422);
    }
    return new Response('', { status: 404 });
  }
  port() {                                        // what navigator.serial.requestPort() gives: a board on a cable
    let l, to, line = '', quiet;
    const port = Object.assign(new EventTarget(), {
      readable: null, writable: null,
      getInfo: () => ({ usbVendorId: 0x10C4, usbProductId: 0xEA60 }), getSignals: async () => ({}), setSignals: async () => {}, forget: async () => {},
      open: async () => {
        if (l) throw new DOMException('The port is already open.', 'InvalidStateError');
        l = this.listen(x => to?.enqueue(utf8.encode(x + '\n')));
        l.open = false;
        port.readable = new ReadableStream({ start: c => { to = c; }, cancel: () => { to = null; } });
        port.writable = new WritableStream({ write: b => {
          for (const c of text.decode(b)) {
            if (c !== '\n' && c !== '\r') { line += c; continue; }
            if (line) { if (line[0] === '{') { l.open = true; clearTimeout(quiet); quiet = setTimeout(() => { if (l) l.open = false; }, 10000); quiet.unref?.(); } this.talk(l, line, true); }
            line = '';
          }
        } });
        to.enqueue(utf8.encode('ets Jul 29 2019 12:21:46\r\nrst:0x1 (POWERON_RESET)\r\n'));      // a real chip talks too when it starts
      },
      close: async () => { this.listeners.delete(l); l = null; port.readable = port.writable = null; },
    });
    return port;
  }

  // ------------------------------------------------------------ a person with good eyes, for tests and for a quick start
  look() {                                        // what moves now, and which way: {joint, way}, or null
    const plug = this.state.find?.plug, i = this.servos.findIndex((s, k) => s.plug === plug && !this.world.missing.includes(k));
    return i < 0 ? null : { joint: i, way: this.servos[i].way };
  }
  reseat(joint) {                                 // the horn comes off and goes on again, on the tooth where the leg fits best
    const s = this.servos[joint], j = this.robot.joints[joint], tooth = 360 / (this.robot.servo.teeth || 25);
    s.horn -= Math.round((this.truth[joint] - j.zero) * (j.ratio || 1) * s.way / tooth) * tooth;
  }
  setUp() {                                       // finds the wires and sets the zero, in no time. What is missing is not built yet
    this.ask({ do: 'find' });
    for (let k = 0; k < 99 && this.state.state === 'finding' && this.state.find.asks === 'moved'; k++) { const m = this.look(); this.ask(m ? { do: 'moved', ...m } : { do: 'nothing' }); }
    if (this.world.missing.length) this.ask({ do: 'enough' });
    this.ask({ do: 'zero' });
    this.advance(this.servos.length * .2 + 1);
    if (this.world.travel !== 180) this.ask({ do: 'travel', deg: this.world.travel });
    this.servos.forEach((s, joint) => { if (Math.abs(s.horn) > 180 / (this.robot.servo.teeth || 25)) s.horn -= Math.sign(s.horn) * 360 / (this.robot.servo.teeth || 25); this.ask({ do: 'trim', joint, to: -s.way * Math.round(s.horn * 2) / 2 }); });
    this.advance(1);
    this.ask({ do: 'done' });
    return this;
  }
}
