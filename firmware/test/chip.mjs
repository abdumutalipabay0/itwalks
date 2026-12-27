// An emulated ESP32 on a made-up USB cable: Espressif's QEMU behind something that looks to a page like a port of Web Serial, with the two wires that restart the chip.
// So flash.html can be tried whole: the real esptool-js talks to the real boot program of the chip, writes, restarts it, and the program that it wrote answers.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { connect, createServer as listener } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** qemu: the program. image: what is on the chip already. stubborn: how often it does not go into its boot program although it is told to, as a board without the two wires; then only somebody who holds BOOT helps (hold = true). -> {script, log, starts, stop} */
export async function chip(qemu, { stubborn = false, image } = {}) {
  const folder = mkdtempSync(join(tmpdir(), 'chip-')), flash = join(folder, 'flash.bin'), me = { log: '', starts: [], hold: false };
  writeFileSync(flash, Buffer.concat([image || Buffer.alloc(0), Buffer.alloc((4 << 20) - (image?.length || 0), 255)]));      // without an image: as it comes out of the bag
  let p = null, line = null, page = null, dtr = false, rts = false, held = false;
  const off = () => new Promise(ok => { if (!p) return ok(); const q = p; p = null; line?.destroy(); line = null; q.once('exit', ok); q.kill(); });
  const on = async boot => {
    await off();
    me.starts.push(boot ? 'boot' : 'run');
    const at = await new Promise(ok => { const l = listener().listen(0, '127.0.0.1', () => { const { port } = l.address(); l.close(() => ok(port)); }); });
    const q = p = spawn(qemu, ['-display', 'none', '-monitor', 'none', '-serial', `tcp:127.0.0.1:${at},server,nodelay`, '-machine', 'esp32', '-drive', `file=${flash},if=mtd,format=raw`, '-global', `driver=esp32.gpio,property=strap_mode,value=${boot ? '0x0f' : '0x12'}`, '-global', 'driver=timer.esp32.timg,property=wdt_disable,value=true'], { stdio: 'ignore' });                 // it waits for us before it starts
    for (let k = 0; !line && k < 200; k++) line = await new Promise(ok => { const c = connect(at, '127.0.0.1', () => ok(c)); c.setNoDelay(true); c.on('error', () => { ok(null); }); }) || await new Promise(ok => setTimeout(ok, 50, null));
    if (!line) throw new Error('the emulated chip does not start');
    let first = '', up;
    const awake = new Promise(ok => { up = ok; });                            // the emulator takes a moment to start; a real chip is there at once
    line.on('data', d => { if (p !== q) return; if (!boot) me.log = (me.log + d.toString('latin1')).slice(-20000); page?.(2, d); if (first !== null && /waiting for download|entry 0x|invalid header/.test(first += d.toString('latin1'))) { first = null; up(); } });
    await Promise.race([awake, new Promise(ok => setTimeout(ok, 15000))]);
  };
  let last = Promise.resolve();
  const signals = s => {                                                      // the circuit on every board: RTS alone pulls EN, DTR alone pulls BOOT
    dtr = s.dataTerminalReady ?? dtr; rts = s.requestToSend ?? rts;
    const low = rts && !dtr;
    if (held && !low) { const boot = me.hold || dtr && !rts && !stubborn; last = last.then(() => on(boot)); }
    if (low && !held) last = last.then(off);
    held = low;
  };
  const server = createServer();
  server.on('upgrade', (q, s) => {
    s.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + createHash('sha1').update(q.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64') + '\r\n\r\n');
    let got = Buffer.alloc(0);
    const send = (what, d) => { const h = d.length < 126 ? Buffer.from([0x80 | what, d.length]) : d.length < 65536 ? Buffer.from([0x80 | what, 126, d.length >> 8, d.length & 255]) : null; if (!h) { for (let i = 0; i < d.length; i += 60000) send(what, d.subarray(i, i + 60000)); return; } s.write(Buffer.concat([h, d])); };
    page = send;
    s.on('data', d => {
      got = Buffer.concat([got, d]);
      for (;;) {
        if (got.length < 6) return;
        let n = got[1] & 127, at = 2;
        if (n === 126) { n = got.readUInt16BE(2); at = 4; } else if (n === 127) { n = Number(got.readBigUInt64BE(2)); at = 10; }
        if (got.length < at + 4 + n) return;
        const x = Buffer.from(got.subarray(at + 4, at + 4 + n)).map((c, i) => c ^ got[at + i % 4]), what = got[0] & 15;
        got = got.subarray(at + 4 + n);
        if (what === 1) { signals(JSON.parse(x)); last = last.then(() => send(1, Buffer.from('done'))); }
        else if (what === 2) last = last.then(() => new Promise(ok => { if (!line) return ok(); if (line.write(me.starts.at(-1) === 'run' && x.at(-1) === 10 ? Buffer.concat([x, Buffer.alloc(128, 10)]) : x)) ok();      // the emulated chip holds the end of a line back until more comes. A real one does not
          else line.once('drain', ok); }));
        else if (what === 8) s.end();
      }
    });
    s.on('close', () => { if (page === send) page = null; });
    s.on('error', () => {});
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  await on(false);
  // what the page gets instead of the browser's own ports
  me.script = `{let ws=null,to=null,wait=[];const port=Object.assign(new EventTarget(),{connected:true,readable:null,writable:null,getInfo:()=>({usbVendorId:0x10C4,usbProductId:0xEA60}),
    async open(){if(ws)throw new DOMException('The port is already open.','InvalidStateError');ws=new WebSocket('ws://127.0.0.1:${server.address().port}');ws.binaryType='arraybuffer';await new Promise((ok,no)=>{ws.onopen=ok;ws.onerror=no});
      const make=()=>{port.readable=new ReadableStream({start(c){to=c},cancel(){to=null;if(ws)make()}})};make();ws.onmessage=e=>typeof e.data==='string'?wait.shift()?.():to?.enqueue(new Uint8Array(e.data));port.writable=new WritableStream({write(b){ws.send(b)}})},
    setSignals(s){ws.send(JSON.stringify(s));return new Promise(ok=>wait.push(ok))},async getSignals(){return{}},async close(){const w=ws;ws=null;to=null;port.readable=port.writable=null;w?.close()},async forget(){}});
    window.asked=0;Object.defineProperty(navigator,'serial',{value:Object.assign(new EventTarget(),{requestPort:async()=>{window.asked++;return port},getPorts:async()=>[port]})})}`;
  me.stop = async () => { server.close(); server.closeAllConnections?.(); await off(); rmSync(folder, { recursive: true, force: true }); };
  return me;
}
