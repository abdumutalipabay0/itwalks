// The board to play with, used as the pages use it: over a WebSocket, fetch and Web Serial. Run: node --test firmware/sim/board.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Board, crc32 } from './board.js';

const robot = readFileSync(new URL('robot-dog.json', import.meta.url), 'utf8');
const close = (a, b, by) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < by, `${i}: ${v}, not ${b[i]}`));
const standing = b => { assert.ok(b.ask({ do: 'stand' }).ok); b.advance(9); assert.equal(b.state.state, 'standing'); return b; };

test('whatever the wires, the ways and the horns: after the setup it stands as it should', async () => {
  for (const seed of [1, 2, 3, 4]) for (const travel of [180, 270]) {
    const b = await Board.start({ robot, seed, travel });
    assert.deepEqual([b.state.state, b.state.need], ['setup', 'wires']);
    assert.ok(b.servos.some(s => s.way < 0) && b.servos.some(s => s.way > 0) && b.servos.some((s, i) => s.plug !== i));
    b.setUp();
    const { setup } = b.ask({ do: 'setup' });
    assert.deepEqual([setup.plug, setup.way], [b.servos.map(s => s.plug), b.servos.map(s => s.way)]);
    standing(b);
    close(b.truth, b.robot.joints.map(j => j.stand), .8);
    b.ask({ do: 'drive', forward: 1, for: 2 });
    b.advance(1.5);
    close(b.truth, b.pose.deg, 9);                         // a servo comes a little later than it is told
    assert.ok(b.robot.joints.some((j, i) => Math.abs(b.truth[i] - j.stand) > 5));
  }
});

test('a horn that sits a tooth off is seen, and the leg turns by a tooth', async () => {
  const b = await Board.start({ robot, seed: 5 }), tooth = 360 / 25, i = b.servos.findIndex(s => Math.abs(s.horn) > 9);
  assert.ok(i >= 0);
  b.ask({ do: 'find' });
  while (b.state.state === 'finding') { const m = b.look(); b.ask(m ? { do: 'moved', ...m } : { do: 'nothing' }); }
  b.ask({ do: 'zero' });
  b.advance(4);
  const zero = b.robot.joints[i].zero, off = b.truth[i] - zero;
  assert.ok(Math.abs(off) > 9);
  while (Math.abs(b.truth[i] - zero) > .4) { b.ask({ do: 'trim', joint: i, by: Math.sign(zero - b.truth[i]) * .5 }); b.advance(.3); }        // as a person does it: until the leg fits
  assert.deepEqual(b.state.zero.tooth, [i]);
  b.ask({ do: 'tooth', joint: i });
  b.advance(1);
  assert.ok(Math.abs(Math.abs(b.truth[i] - zero) - tooth) < .6);
  b.servos[i].horn -= Math.sign(b.servos[i].horn) * tooth;       // the horn comes off and goes on again
  assert.ok(Math.abs(b.truth[i] - zero) < .6);
  assert.deepEqual(b.state.zero.tooth, []);
});

test('the two dogs with their horns as the jig puts them, and up to half a tooth off: nobody hears of a tooth', async () => {
  // the shaft stands anywhere in its middle; with 25 teeth and four quarters to try, a thread of the horn comes to within 1.8 degrees of a hole of the jig
  const byJig = phase => { let best = 99; for (let tooth = 0; tooth < 25; tooth++) for (let quarter = 0; quarter < 4; quarter++) { const off = (phase + tooth * 14.4 + quarter * 90 + 45) % 90 - 45; if (Math.abs(off) < Math.abs(best)) best = off; } return best; };
  for (const name of ['dog-ds3235', 'dog-mg996r']) for (const travel of name === 'dog-ds3235' ? [180, 270] : [180]) for (const how of ['jig', 'half']) {
    const file = readFileSync(new URL(`../../web/flash/robots/${name}.json`, import.meta.url), 'utf8'), horns = Array.from({ length: 12 }, (_, i) => how === 'jig' ? byJig(i * 7.3 % 14.4) : i % 2 ? 7.2 : -7.2);
    assert.ok(how === 'half' || horns.every(h => Math.abs(h) <= 1.81) && horns.some(h => Math.abs(h) > 1));
    const b = await Board.start({ robot: file, seed: 3, travel, horns }), zero = b.robot.joints.map(j => j.zero);
    b.ask({ do: 'find' });
    while (b.state.state === 'finding') { const m = b.look(); b.ask(m ? { do: 'moved', ...m } : { do: 'nothing' }); }
    b.ask({ do: 'zero' }); b.advance(4);
    b.truth.forEach((t, i) => assert.ok(Math.abs(Math.abs(t - zero[i]) - Math.abs(horns[i])) < .4));      // so the legs stand when the phone shows them for the first time
    const fit = () => zero.forEach((z, joint) => { for (let k = 0; k < 40 && Math.abs(b.truth[joint] - z) > .4; k++) { b.ask({ do: 'trim', joint, by: Math.sign(z - b.truth[joint]) * .5 }); b.advance(.2); assert.deepEqual([b.state.zero.tooth, b.state.zero.short], [[], []], `${name} ${how} ${b.robot.joints[joint].says}`); } });
    fit(); b.ask({ do: 'travel', deg: travel }); b.advance(.5); fit(); b.ask({ do: 'done' });
    close(standing(b).truth, b.robot.joints.map(j => j.stand), .8);
    b.advance(50); assert.equal(b.state.state, 'standing');
    b.advance(15); assert.deepEqual([b.state.state, b.state.why.code], ['ready', 'idle'], 'a minute without a command: standing heats the knees');
  }
});

test('a plug that is not in, a dip, a wire that comes off, an empty battery', async () => {
  const b = await Board.start({ robot, missing: [4] });
  b.ask({ do: 'find' });
  while (b.state.find?.asks === 'moved') { const m = b.look(); b.ask(m ? { do: 'moved', ...m } : { do: 'nothing' }); }
  assert.equal(b.state.find.asks, 'missing');
  assert.match(b.state.find.say, /front right hip/);
  b.world.missing = [];
  b.ask({ do: 'again' });
  while (b.state.find) { const m = b.look(); b.ask(m ? { do: 'moved', ...m } : { do: 'nothing' }); }
  assert.equal(b.state.need, 'zero');
  b.setUp();
  standing(b).dip();
  b.advance(1);
  assert.equal(b.state.why.code, 'power_dip');
  standing(b).world.loose = true;
  b.advance(1);
  assert.equal(b.state.why.code, 'servo_board_lost');
  b.world.loose = false;
  standing(b).world.volts = 9;
  b.advance(12);
  assert.deepEqual([b.state.state, b.state.battery], ['low', 'low']);
});

test('what is missing is not built yet: it walks in the air, and does not stand up until it is whole', async () => {
  const missing = [0, 3, 4, 5, 6, 7, 8, 9, 10, 11], b = await Board.start({ robot, seed: 4, missing, ready: true }), far = () => { const t = b.truth.slice(); return seconds => { b.advance(seconds); return b.truth.map((v, i) => Math.abs(v - t[i])); }; };
  assert.deepEqual([b.state.state, b.state.need, b.state.built], ['ready', '', [1, 2]]);
  assert.equal(b.ask({ do: 'stand' }).code, 'not_whole');
  assert.ok(b.ask({ do: 'step' }).ok);
  b.advance(1);
  assert.ok(far()(.7).every((d, i) => (d > 1) === [1, 2].includes(i)));
  b.power();                                               // off and on in the middle of a step
  assert.deepEqual([b.state.state, b.state.built], ['ready', [1, 2]]);
  b.world.missing = [];
  // in the body the plugs of the first leg go elsewhere: its zero stays, and only that of the others is asked
  const p = b.servos.map(s => s.plug), before = b.ask({ do: 'setup' }).setup.trim; b.servos.forEach((s, i) => { s.plug = p[(i + 5) % 12]; });
  assert.ok(b.ask({ do: 'find', fresh: true }).ok);
  while (b.state.state === 'finding') { const m = b.look(); b.ask(m ? { do: 'moved', ...m } : { do: 'nothing' }); }
  assert.deepEqual([b.state.need, b.state.built], ['zero', undefined]);
  b.ask({ do: 'zero' }); b.advance(4);
  assert.deepEqual(b.state.zero.asks, missing);
  assert.deepEqual([1, 2].map(j => b.state.zero.trim[j]), [1, 2].map(j => before[j]));
  b.servos.forEach((s, joint) => missing.includes(joint) && b.ask({ do: 'trim', joint, to: -s.way * Math.round(s.horn * 2) / 2 })); b.advance(1); b.ask({ do: 'done' });
  close(standing(b).truth, b.robot.joints.map(j => j.stand), .8);
});

test('over a WebSocket and fetch, in real time', async () => {
  const b = (await Board.start({ robot, ready: true })).run(5), ws = b.socket(), news = [], answers = {};
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.event) news.push(m); else answers[m.re]?.(m); };
  await new Promise(ok => { ws.onopen = ok; });
  let id = 0;
  const ask = m => new Promise(ok => { answers[++id] = ok; ws.send(JSON.stringify({ id, ...m })); });
  const until = async what => { for (let k = 0; k < 400; k++) { if (news.some(what)) return; await new Promise(ok => setTimeout(ok, 10)); } throw new Error('it took too long: ' + JSON.stringify(news.at(-1))); };
  assert.ok((await ask({ do: 'watch', hz: 10 })).ok);
  assert.ok((await ask({ do: 'stand' })).ok);
  await until(s => s.state === 'standing');
  await until(s => s.event === 'pose' && s.deg.length === 12);
  assert.equal((await (await b.fetch('/state')).json()).state, 'standing');
  assert.equal(await (await b.fetch('/robot.json')).text(), robot);
  assert.equal((await (await b.fetch('/do', { method: 'POST', body: '{"do":"find"}' })).json()).code, 'servos_on');
  assert.equal((await b.fetch('/robot.json', { method: 'PUT', body: robot })).status, 422);
  assert.ok(!(await ask({ do: 'wifi' })).password);
  ws.close();
  b.stop();
});

test('over a cable, from a board that was just flashed', async () => {
  const b = (await Board.start()).run(3), port = b.port(), out = new TextEncoder(), answers = {};
  await port.open({ baudRate: 115200 });
  (async () => {
    let rest = '';
    for await (const x of port.readable) {
      const lines = (rest + new TextDecoder().decode(x)).split('\n');
      rest = lines.pop();
      for (const l of lines) if (l[0] === '{') { const m = JSON.parse(l); answers[m.re]?.(m); }           // everything else is the chip talking to itself
    }
  })();
  const to = port.writable.getWriter();
  let id = 0;
  const ask = m => new Promise(ok => { answers[++id] = ok; to.write(out.encode(JSON.stringify({ id, ...m }) + '\n')); });
  const hello = await ask({ do: 'hello' });
  assert.deepEqual([hello.state.state, hello.protocol], ['new', 1]);
  assert.match((await ask({ do: 'wifi' })).password, /^\w{4}-\w{4}$/);
  assert.ok((await ask({ do: 'put', size: robot.length, crc: crc32(robot) })).ok);
  let a;
  for (let at = 0; at < robot.length; at += hello.part) a = await ask({ do: 'part', at, text: robot.slice(at, at + hello.part) });
  assert.equal(a.robot, 'dog');
  assert.equal((await ask({ do: 'state' })).state.need, 'wires');
  assert.ok((await ask({ do: 'restart' })).ok);
  await new Promise(ok => setTimeout(ok, 400));
  assert.equal((await ask({ do: 'hello' })).state.robot, 'dog');
  b.stop();
});

test('as a server', { timeout: 20000 }, async () => {
  const p = spawn(process.execPath, [fileURLToPath(new URL('serve.mjs', import.meta.url)), fileURLToPath(new URL('robot-dog.json', import.meta.url)), '--ready', '--port', '0']);
  try {
    const at = await new Promise(ok => { let s = ''; p.stdout.on('data', d => { s += d; const m = /http:\/\/localhost:\d+/.exec(s); if (m) ok(m[0]); }); });
    assert.match(await (await fetch(at)).text(), /<!doctype html>/i);
    assert.equal((await fetch(at + '/../board.js')).status, 404);
    const ws = new WebSocket(at.replace('http', 'ws') + '/ws');
    const m = await new Promise(ok => { ws.onmessage = e => ok(JSON.parse(e.data)); });
    assert.deepEqual([m.event, m.state], ['state', 'ready']);
    ws.send('{"id":1,"do":"stand"}');
    await new Promise(ok => { ws.onmessage = e => JSON.parse(e.data).state === 'standing' && ok(); });
    const w = await (await fetch(at + '/world', { method: 'POST', body: '{"volts":9.9}' })).json();
    assert.equal(w.world.volts, 9.9);
    assert.equal(w.truth.length, 12);
    ws.close();
  } finally { p.kill(); }
});
