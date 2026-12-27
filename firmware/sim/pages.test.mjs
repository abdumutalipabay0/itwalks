// The pages of the board on a phone in headless Chrome, with the made-up robot in front of it. Needs Chrome. Run: node --test firmware/sim/pages.test.mjs
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHROME, sleep, start } from '../../web/test/chrome.mjs';
import { board, Person } from './person.mjs';

const file = f => fileURLToPath(new URL(f, import.meta.url)), dog = file('robot-dog.json'), otto = file('../test/robot-otto.json'), dog8 = file('../test/robot-dog8.json'), ds = file('../../web/flash/robots/dog-ds3235.json');
const near = (truth, robot, key, by) => robot.joints.forEach((j, i) => assert.ok(Math.abs(truth[i] - j[key]) < by, `${j.says}: ${truth[i].toFixed(1)}, not ${j[key]}`));
const REST = "[...document.querySelectorAll('button')].some(b=>b.textContent==='The rest is not built yet'&&b.offsetParent)";
/** Opens the menu and taps the row that begins with these words. */
const menu = async (me, words) => { await me.p.click('#dots'); if (words) await me.js(w => [...document.querySelectorAll('#more button')].find(b => b.textContent.startsWith(w)).click(), words); };
let chrome;
before(async () => { if (CHROME) chrome = await start(); });
after(() => chrome?.stop());
const it = (name, more, f) => test(name, { skip: !CHROME && 'needs Chrome', timeout: 240000, ...more }, f);
/** b: the board, me: a person with a phone. Afterwards the page must not have complained. */
async function meet(robot, options, more, f, before) {
  const b = await board(robot, ...options), me = await Person.with(chrome, b, more, before);
  try { await f(me, b); assert.deepEqual(me.p.errors.filter(e => !e.includes('favicon')), []); } finally { await me.p.close(); b.stop(); }
}

for (const [name, robot, options] of [['the dog', dog, ['--seed', 4]], ['a robot on two legs', otto, ['--seed', 6]], ['a dog with eight servos', dog8, ['--seed', 2]]])
  it(`${name}: wires in any order, servos the wrong way round, a horn a tooth off; at the end it walks`, {}, () => meet(robot, [...options, '--speed', 2, '--built'], {}, async (me, b) => {
    const R = JSON.parse(readFileSync(robot, 'utf8'));
    await me.on('wires');
    const w = await b.world();
    assert.ok(w.servos.some(s => s.way < 0) && w.servos.some((s, i) => s.plug !== i));
    await me.tap('Start');
    await me.wires();
    await me.on('zero');
    await me.tap('Go on');
    await me.on('leg');
    assert.equal(await me.zero(), 0, 'one horn sits a tooth off, but every servo reaches all that it has to');
    await me.tap('Stand');
    await me.on('drive');
    await sleep(700);
    near((await b.world()).truth, R, 'stand', 1);
    const [x, y, d] = await me.js(() => { const r = document.querySelector('.stick').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width]; });
    await me.touch('touchStart', x, y); await me.touch('touchMove', x, y - d * .3);
    await me.p.until("look.S.state==='walking'&&look.S.stick[0]>.9");
    await sleep(600);
    const t = (await b.world()).truth;
    assert.ok(R.joints.some((j, i) => Math.abs(t[i] - j.stand) > 4), 'the legs move');
    await me.touch('touchEnd');
    await me.p.until("look.S.state==='standing'");
    await me.tap(R.lies ? 'Lie down' : 'Let go');
    await me.on('ready');
  }));

it('a servo that does not move, two at once, the same one twice, one step back', {}, () => meet(dog, ['--seed', 3, '--speed', 2], {}, async (me, b) => {
  await me.on('wires');
  await b.world({ missing: [7] });
  await me.tap('Start');
  await me.on('what');
  const [first] = await me.find(1);
  await me.on('what');
  await me.answer(first);                            // the same again: it asks
  await me.on('taken');
  assert.match(await me.js("document.querySelector('.say p').textContent"), /before/);
  await me.tap('No');
  await me.on('what');
  while (await me.js('look.S.find.done')) { await me.tap('Undo'); await sleep(150); }
  await me.tap('Two at once');
  await me.on('two');
  await me.tap('Again');
  await me.on('what');
  assert.equal(await me.wires(), 'missing');
  await me.on('missing');
  assert.match(await me.js("document.querySelector('.say p').textContent"), /back left hip/);
  await b.world({ missing: [] });
  await me.tap('Again');
  await me.on('what');
  await me.wires();
  await me.on('zero');
}));

it('the page is closed and opened again, the phone turned: it goes on where it was', {}, () => meet(dog, ['--seed', 5, '--speed', 2], {}, async (me, b) => {
  await me.on('wires');
  await me.tap('Start');
  await me.find(3);
  const reload = async () => { await me.p.send('Page.reload'); await sleep(300); await me.p.until('window.look&&look.shown'); };
  await reload();
  await me.on('what');
  assert.equal(await me.js('look.S.find.done'), 3);
  await me.wires(); await me.on('zero'); await me.tap('Go on'); await me.on('leg');
  for (let k = 0; k < 2; k++) { const s = await me.shown; await me.fit(+s.split(':')[1]); await me.tap('It fits'); await me.p.until(`look.shown!=='${s}'`); }
  const here = await me.shown;
  await reload();
  await me.on('leg');
  assert.equal(await me.shown, here);
  await me.p.send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2, mobile: true });
  await sleep(400);
  assert.equal(await me.shown, here);
  await me.fit(+here.split(':')[1]);
  await me.tap('It fits');
  await me.p.until(`look.shown!=='${here}'`);
}));

it('two arrows tapped wrongly: it swings all feet together, and one sees who goes against the others', {}, () => meet(dog, ['--seed', 9, '--speed', 2], {}, async (me, b) => {
  await me.on('wires'); await me.tap('Start');
  const wrong = [4, 11]; await me.on('what');
  while ((await me.js('look.S.state')) === 'finding') { await me.on('what', 'which'); await me.answer(undefined, wrong); }
  await me.on('zero'); await me.tap('Go on');
  // legs that nearly stand right are not touched, so nobody would notice
  for (let k = 0; k < 12; k++) { await me.on('leg'); const s = await me.shown; await me.tap('It fits'); await me.p.until(`look.shown!=='${s}'`); }
  await me.on('same');
  const seen = [];
  for (let k = 0; k < 60; k++) { seen.push((await b.world()).truth); await sleep(60); }
  const swing = j => Math.max(...seen.map(t => t[j])) - Math.min(...seen.map(t => t[j]));
  assert.ok([0, 1, 2, 4].some(j => swing(j) > 8), 'the legs swing');
  assert.deepEqual(await me.odd(), wrong);
  await me.tap('No, one goes another way'); await me.on('odd');
  assert.deepEqual(await me.js('look.rounds()'), [[0, 3, 6, 9], [1, 4, 7, 10], [2, 5, 8, 11]]);
  await me.zero();
  assert.deepEqual(await me.odd(), []);
  await me.on('ready');
}));

it('a servo that comes to its end because its horn sits a tooth off: horn off, horn on', {}, async () => {
  const r = JSON.parse(readFileSync(dog, 'utf8')), t = mkdtempSync(join(tmpdir(), 'dog-')), f = join(t, 'robot-short.json');
  for (const j of r.joints) Object.assign(j, { least: 950, most: 2050, travel: 99 });      // it hardly turns as far as the joint has to
  delete r.servo.travels; r.body = 'short'; writeFileSync(f, JSON.stringify(r));
  try {
    await meet(f, ['--seed', 3, '--speed', 2], {}, async (me, b) => {
      await me.on('wires'); await me.tap('Start'); await me.wires(); await me.on('zero'); await me.tap('Go on');
      assert.equal(await me.zero(), 1);
      await me.tap('Stand'); await me.on('drive'); await sleep(500);
      near((await b.world()).truth, r, 'stand', 1);
    });
  } finally { rmSync(t, { recursive: true }); }
});

it('one leg on a table first: it walks in the air and holds; then more, and at the end it is whole and drives', {}, () => meet(ds, ['--seed', 4, '--speed', 2, '--only', '1,2'], {}, async (me, b) => {
  const R = JSON.parse(readFileSync(ds, 'utf8')), text = () => me.js("document.querySelector('.say').textContent"), all = R.joints.map((_, j) => j), built = () => me.js('look.S.built');
  const swings = async () => { const seen = []; for (let k = 0; k < 30; k++) { seen.push((await b.world()).truth); await sleep(50); } return all.filter(j => Math.max(...seen.map(t => t[j])) - Math.min(...seen.map(t => t[j])) > 3); };
  await me.on('wires'); await me.tap('Start');
  assert.equal(await me.wires(), 'missing'); await me.on('missing');
  assert.match(await text(), /2 of 12 moved.*all there is/);
  await me.tap('The rest is not built yet'); await me.on('zero');
  assert.match(await text(), /2 of 12 found.*Clamp it to a table/);
  await me.tap('Go on');
  const first = []; await me.zero(first);
  assert.deepEqual(first, [1, 2]);
  await me.on('part');
  assert.match(await text(), /Clamp it to a table.*hands away/);
  assert.deepEqual(await me.js('[look.trunk(),...look.body.links.map((_,l)=>look.there(l))].map(Number).slice(0,5)'), [0, 0, 1, 1, 1], 'the trunk is a ghost, the fork that carries the leg is not');
  await me.tap('Walk'); await me.on('stepping');
  assert.deepEqual(await swings(), [1, 2]);
  await me.tap('Hold still'); await me.on('holding'); await sleep(1500);
  const t = (await b.world()).truth; for (const j of [1, 2]) assert.ok(Math.abs(t[j] - R.joints[j].stand) < 1);
  assert.match(await me.js("document.querySelector('.clock').textContent"), /^0:0\d$/);
  assert.match(await text(), /kitchen scale.*30\u00a0minutes/);
  await me.p.send('Page.reload'); await sleep(300); await me.on('holding');                    // the phone fell asleep meanwhile
  assert.deepEqual(await swings(), []);
  await me.tap('Let go'); await me.on('part');
  assert.ok((await b.world()).servos.every(s => !s.on));
  // the second leg, and the shoulder of the first. Not all plugs have to be through
  await b.world({ missing: [6, 7, 8, 9, 10, 11] });
  await me.tap('I built more'); await me.on('what');
  assert.equal(await me.js('look.S.find.done'), 2);
  await me.find(4);
  await me.on('what', 'which'); await me.tap('Nothing'); await me.p.until(REST); await me.tap('The rest is not built yet'); await me.on('zero');
  assert.deepEqual(await built(), [0, 1, 2, 3, 4, 5]);
  await me.tap('Go on');
  const second = []; await me.zero(second);
  assert.deepEqual(second, [0, 3, 4, 5], 'only the new ones');
  await me.on('part');
  assert.match(await text(), /On its stand/);
  await me.tap('Hold still'); await me.on('holding');
  // the rest, by way of the menu
  await b.world({ missing: [] });
  await menu(me, 'I built more'); assert.match(await me.js("document.querySelector('#more').textContent"), /Hands away.*jumps/); await me.p.click('#more .hot');
  await me.on('what'); await me.wires(); await me.on('zero');
  assert.match(await text(), /All 12 found/);
  await me.tap('Go on');
  const last = []; await me.zero(last);
  assert.deepEqual(last, [6, 7, 8, 9, 10, 11]);
  await me.on('ready'); assert.equal(await built(), undefined);
  await me.tap('Stand'); await me.on('drive'); await sleep(700);
  near((await b.world()).truth, R, 'stand', 1);
}));

it('the dog with its horns as the jig puts them, or half a tooth off: no word of a tooth, and it rests after a minute', {}, async () => {
  for (const horns of [1.8, 7.2]) await meet(ds, ['--seed', 2, '--speed', horns > 2 ? 2 : 6, '--horns', horns], {}, async (me, b) => {
    const text = () => me.js("document.querySelector('.say').textContent");
    await me.on('wires'); await me.tap('The horns are not on'); await me.on('middle'); assert.match(await text(), /its cap of the jig/); await me.tap('Done'); await me.on('wires');
    await me.js(() => { window.said = []; new MutationObserver(() => window.said.push(document.querySelector('#toast').textContent)).observe(document.querySelector('#toast'), { childList: true, characterData: true, subtree: true }); });
    await me.tap('Start'); await me.wires(); await me.on('zero'); await me.tap('Go on');
    assert.equal(await me.zero(), 0); await me.on('ready');
    assert.deepEqual(await me.js('window.said'), []);
    if (horns > 2) return;
    await me.tap('Stand'); await me.on('drive'); near((await b.world()).truth, JSON.parse(readFileSync(ds, 'utf8')), 'stand', 1);
    await me.p.until("look.S.why.code==='idle'", 20000); await me.on('ready'); assert.match(await text(), /It lay down.*standing heats the servos/);
  });
});

it('one leg, and an arrow tapped wrongly: it swings by itself, and one tap puts it right', {}, () => meet(dog, ['--seed', 6, '--speed', 2, '--only', '4,5'], {}, async me => {
  await me.on('wires'); await me.tap('Start'); await me.on('what');
  while ((await me.js("look.S.find&&look.S.find.asks")) === 'moved') { await me.on('what', 'which'); await me.answer(undefined, [5]); }
  await me.on('missing'); await me.tap('The rest is not built yet'); await me.on('zero'); await me.tap('Go on');
  for (let k = 0; k < 2; k++) { await me.on('leg'); const s = await me.shown; await me.tap('It fits'); await me.p.until(`look.shown!=='${s}'`); }
  await me.on('same');
  assert.deepEqual([await me.odd(), await me.js('look.rounds()')], [[5], [[4], [5]]]);
  await me.zero();
  assert.deepEqual(await me.odd(), []); await me.on('part');
}));

it('one servo alone: the number of its plug, and it swings by 30 degrees', {}, async () => {
  for (const [robot, options] of [[dog, ['--seed', 4]], [null, []], [dog, ['--seed', 4, '--ready']]]) await meet(robot, options, {}, async (me, b) => {
    await me.on('wires', 'robot', 'ready');
    const before = await me.shown, plug = !robot || before === 'ready' ? null : (await b.world()).servos[7].plug, taken = before === 'ready' ? (await b.world()).servos.map(s => s.plug).sort((a, b) => a - b) : [];
    if (before === 'wires') await me.tap('Try one servo'); else await menu(me, 'Try a servo');
    await me.on('try');
    assert.deepEqual(await me.js("[...document.querySelectorAll('.plugs button')].flatMap((b,i)=>b.disabled?[i]:[])"), taken, 'what belongs to the robot is left alone');
    const n = plug ?? [...Array(16).keys()].find(p => !taken.includes(p));
    await me.tap(String(n)); await me.p.until(`look.S.state==='trying'&&look.S.try.plug===${n}`);
    if (plug !== null) {
      const seen = []; for (let k = 0; k < 90; k++) { seen.push((await b.world()).servos[7].at); await sleep(50); }
      assert.ok(Math.abs(Math.max(...seen) - 30) < 1 && Math.abs(seen.at(0)) < 31 && Math.min(...seen) < 1, `${Math.min(...seen)} to ${Math.max(...seen)}`);
    }
    await sleep(1000); assert.match(await me.js("document.querySelector('.stick15 .is').getAttribute('transform')"), /rotate/);
    await b.world({ dip: true }); await me.p.until("document.querySelector('.say').textContent.includes('power dipped')"); assert.equal(await me.shown, 'try');
    await me.tap(String(n)); await me.p.until("look.S.state==='trying'");
    await me.tap('Stop'); await me.p.until("look.S.state!=='trying'"); assert.equal(await me.shown, 'try');
    await me.tap(String(n)); await me.p.until("look.S.state==='trying'");
    await me.p.send('Page.reload'); await sleep(300); await me.on('try');
    assert.deepEqual(await me.js("[document.querySelectorAll('.plugs button').length,document.querySelector('.plugs .on').textContent]"), [16, String(n)]);
    await me.tap('Done'); await me.on(before === 'ready' ? 'ready' : before);
    assert.ok(!(await b.world()).servos.some(s => s.on));
  });
});

it('it lets go while it looks for the wires: one reads why', {}, () => meet(dog, ['--seed', 3], {}, async (me, b) => {
  await me.on('wires'); await me.tap('Start'); await me.find(1);
  await b.world({ dip: true });
  await me.on('wires');
  assert.match(await me.js("document.querySelector('.say').textContent"), /It let go.*power dipped/);
  await me.tap('Start'); await me.on('what');
  await me.tap('Stop'); await me.on('wires');
  assert.match(await me.js("document.querySelector('.say').textContent"), /Stopped/);
  await me.tap('The horns are not on'); await me.on('middle');
  await sleep(4000);
  assert.ok((await b.world()).servos.every(s => s.on), 'all in the middle');
  await me.tap('Done'); await me.on('wires');
}));

it('the WiFi goes away while it walks: it stands still, and the page comes back by itself', {}, () => meet(dog, ['--ready'], {}, async (me, b) => {
  await me.on('ready');
  await me.tap('Stand');
  await me.on('drive');
  const [x, y, d] = await me.js(() => { const r = document.querySelector('.stick').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width]; });
  await me.touch('touchStart', x, y); await me.touch('touchMove', x, y - d * .3);
  await me.p.until("look.S.state==='walking'");
  await b.world({ gone: true });
  await me.p.until("document.querySelector('#lost')", 8000);
  await sleep(1500);
  await b.world({ gone: false });
  const s = await b.state();
  assert.deepEqual([s.state, s.why.code], ['standing', 'silence']);
  await me.p.until("!document.querySelector('#lost')", 15000);
  assert.equal(await me.shown, 'drive');
  await sleep(500);
  assert.equal((await b.state()).state, 'standing', 'the finger is still down, and has to press again');
  await me.touch('touchEnd');
  await me.touch('touchStart', x, y); await me.touch('touchMove', x + d * .3, y);
  await me.p.until("look.S.state==='walking'&&look.S.stick[2]<-.9");
  await me.tap('Stop');
  await me.p.until("look.S.state==='standing'");
  await me.touch('touchEnd');
  me.p.errors.length = 0;                            // Chrome counts the lost connections
}));

it('a dip of the supply, a battery that runs empty: said in words, and what to do', {}, () => meet(dog, ['--ready'], {}, async (me, b) => {
  await me.on('ready'); await me.tap('Stand'); await me.on('drive');
  await b.world({ dip: true });
  await me.on('ready');
  assert.match(await me.js("document.querySelector('.say').textContent"), /power dipped/);
  await me.tap('Stand'); await me.on('drive');
  await b.world({ volts: 9.3 });
  await me.on('low');
  assert.match(await me.js("document.querySelector('.say').textContent"), /Charge it/);
}));

it('the menu: no stray words, the battery in volts, and nothing jumps before somebody has read "Hands away"', {}, async () => {
  for (const [robot, options, page] of [[null, [], 'robot'], [ds, ['--seed', 4], 'wires'], [ds, ['--seed', 4, '--ready', '--only', '1,2'], 'part'], [ds, ['--ready'], 'ready']]) await meet(robot, [...options, '--speed', 2], {}, async (me, b) => {
    const words = () => me.js("document.querySelector('#more').innerText"), open = () => me.js("document.querySelector('#more').open"), on = async () => (await b.world()).servos.filter(s => s.on).length;
    await me.on(page); await menu(me);
    assert.doesNotMatch(await words(), /undefined|false|null|NaN/, page); assert.ok(await me.js("[...document.querySelector('#more').childNodes].every(n=>n.nodeType===1)"));
    if (robot) assert.match(await words(), /Battery: 11\.8 volts/);
    await me.js("document.querySelector('#more').close()");
    for (const row of ['Find the wires again', 'Set the zero again', 'All servos to the middle']) {
      await menu(me); if (!(await words()).includes(row)) { await me.js("document.querySelector('#more').close()"); continue; } await me.js("document.querySelector('#more').close()");
      await menu(me, row); assert.match(await words(), /^Hands away\.\s+.*jump/s, row); await sleep(900); assert.equal(await on(), 0, 'nothing moves yet');
      await me.p.click('#more .dark'); assert.match(await words(), /Servos off/); await me.js("document.querySelector('#more').close()"); assert.ok(!await open()); assert.equal(await me.shown, page);
    }
    await menu(me, 'All servos to the middle'); await me.p.click('#more .hot'); await me.on('middle'); if (robot) { await sleep(2500); assert.ok(await on() > 1); }
  });
});

it('the battery is out and the cable is in: it lets go, says so, and begins again only with a battery', {}, () => meet(ds, ['--seed', 4, '--ready', '--only', '1,2'], {}, async (me, b) => {
  const text = () => me.js("document.querySelector('.say').textContent"), on = async () => (await b.world()).servos.some(s => s.on), pulses = async () => (await b.state()).state;
  await me.on('part'); await me.tap('Hold still'); await me.on('holding'); await b.world({ volts: 0 }); await me.on('part');
  assert.match(await text(), /^No battery\..*let go.*Plug it in, then hands away/); assert.equal(await me.js("document.querySelector('#volts').textContent"), 'No battery');
  await me.tap('Walk'); await me.p.until("document.querySelector('#toast').classList.contains('on')"); assert.match(await me.js("document.querySelector('#toast').textContent"), /The battery is out/); assert.equal(await pulses(), 'stopped');
  await b.world({ volts: 11.8 }); await me.p.until("document.querySelector('.say').textContent.startsWith('Let it walk')"); assert.ok(!await on());
  await me.tap('Hold still'); await me.on('holding'); await me.p.until('look.S.air?.there');
  await b.world({ loose: true }); await me.on('board'); assert.match(await text(), /^Pull the battery plug\..*may still push/);       // the servo board hears nothing and goes on
  assert.ok(await on()); await b.world({ loose: false }); await me.on('part'); assert.match(await text(), /It is back, and all servos are loose/); assert.ok(!await on());
}));

it('no message lies on a button', {}, async () => {
  for (const [width, height] of [[320, 568], [390, 844], [844, 390], [820, 1180]]) await meet(ds, ['--seed', 4, '--speed', 4, '--horns', 7.2], { width, height, mobile: true }, async me => {
    const clear = async () => { await me.p.until("document.querySelector('#toast').classList.contains('on')"); await sleep(350); assert.deepEqual(await me.js(() => { const t = document.querySelector('#toast').getBoundingClientRect(); return [...document.querySelectorAll('#main button, #main .say, header button')].filter(b => b.offsetParent && !b.closest('.pic')).filter(b => { const r = b.getBoundingClientRect(); return r.bottom > t.top + 1 && r.top < t.bottom - 1 && r.right > t.left + 1 && r.left < t.right - 1; }).map(b => b.textContent); }), [], `${width}x${height} ${await me.shown}`); };
    await me.on('wires'); await me.tap('Start'); await me.wires(); await me.on('zero'); await me.tap('Go on');
    for (;;) { await me.on('leg', 'same'); const s = await me.shown; if (s === 'same') break; await me.tap('It fits'); await me.p.until(`look.shown!=='${s}'`); }
    await me.tap('No, one goes another way'); await me.on('odd'); await me.p.until("document.querySelector('.dot').checkVisibility({visibilityProperty:true})");
    await me.p.click('.pic .dot:nth-child(1)'); await clear(); await me.p.click('.pic .dot:nth-child(1)'); await sleep(200); await clear();
    await me.tap('None, all the same'); await clear();                               // it goes along to the next page
  });
});

it('a robot of its own from the phone, and what is no robot', {}, () => meet(null, [], {}, async me => {
  await me.on('robot');
  const give = text => me.js(t => { const f = document.querySelector('#main input[type=file]'), d = new DataTransfer(); d.items.add(new File([t], 'x.json')); f.files = d.files; f.dispatchEvent(new Event('change')); }, text);
  await give('{"a":1}');
  await me.p.until("document.querySelector('#toast').textContent.includes('no robot file')");
  await give(readFileSync(dog, 'utf8'));
  await me.on('wires');
  assert.equal(await me.js('look.S.robot'), 'dog');
}));

it('without 3D: the same in words', {}, () => meet(dog, ['--seed', 2, '--speed', 2], {}, async me => {
  await me.on('wires');
  assert.ok(await me.js("document.body.classList.contains('words')"));
  await me.tap('Start');
  await me.on('what');
  assert.match(await me.js("document.querySelector('.dot').textContent"), /Front left leg/);
  const [j] = await me.find(1);
  await me.on('what');
  assert.ok(await me.js(j => !look.S.find.left.includes(j), j));
}, "HTMLCanvasElement.prototype.getContext=()=>null"));

it('where a WebSocket does not get through, it asks', {}, () => meet(dog, ['--ready'], {}, async me => {
  await me.on('ready'); await me.tap('Stand'); await me.on('drive');
  const [x, y, d] = await me.js(() => { const r = document.querySelector('.stick').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width]; });
  await me.touch('touchStart', x, y); await me.touch('touchMove', x, y - d * .3);
  await me.p.until("look.S.state==='walking'"); await sleep(1500);
  assert.equal(await me.js('look.S.state'), 'walking');
  await me.touch('touchEnd'); await me.p.until("look.S.state==='standing'");
}, 'window.WebSocket=class{constructor(){setTimeout(()=>this.onclose&&this.onclose(),50)}close(){}}'));

it('every button is large enough for a thumb and on the screen, on every phone', {}, async () => {
  const check = (me, name) => me.js(n => [...document.querySelectorAll('#app button, #app .stick')].filter(b => b.offsetParent).flatMap(b => { const r = b.getBoundingClientRect(), t = b.textContent || b.getAttribute('aria-label'); return r.width < 43.5 || r.height < 43.5 ? [`${n}: ${t} is ${r.width.toFixed()} x ${r.height.toFixed()}`] : !b.closest('.tiles') && (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) ? [`${n}: ${t} is cut off`] : b.scrollWidth > b.clientWidth + 1 ? [`${n}: ${t} is too long`] : !b.closest('.pic, .tiles, header') && [...document.querySelectorAll('.say p')].some(p => { const q = p.getBoundingClientRect(); return q.bottom > r.top + 1 && q.right > r.left && q.top < r.bottom && q.left < r.right; }) ? [`${n}: ${t} lies on the words`] : []; }), name);
  const bad = [];
  for (const [width, height] of [[320, 568], [360, 640], [390, 664], [430, 932], [667, 375], [844, 390], [820, 1180], [1280, 800]]) await meet(dog, ['--seed', 4, '--speed', 6], { width, height, mobile: width < 900 }, async (me, b) => {
    const look = async () => { let now; for (let k = 0; k < 20 && (!now || now.length); k++) { await sleep(120); now = await check(me, `${width}x${height} ${await me.shown}`); } bad.push(...now); };      // a slow machine is still laying out the page
    await me.on('wires'); await look(); await me.tap('Start'); await me.on('what'); await look(); await me.p.click('.dot'); await me.on('which'); await look(); await me.tap('Another leg');
    await me.wires(); await me.on('zero'); await look(); await me.tap('Go on'); await me.on('leg'); await look(); await me.tap('Servos off'); await me.on('zero');
  });
  for (const [width, height] of [[320, 568], [390, 664], [667, 375], [820, 1180]]) await meet(ds, ['--seed', 4, '--speed', 6, '--only', '1,2'], { width, height, mobile: width < 900 }, async me => {      // one leg, and one servo
    const look = async () => { let now; for (let k = 0; k < 20 && (!now || now.length); k++) { await sleep(120); now = await check(me, `${width}x${height} ${await me.shown}`); } bad.push(...now); };      // a slow machine is still laying out the page
    await me.on('wires'); await me.tap('Try one servo'); await me.on('try'); await look(); await me.tap('12'); await me.p.until("look.S.try"); await look(); await me.tap('Done'); await me.on('wires');
    await me.tap('Start'); await me.on('what'); await me.find(1); await me.on('what'); await me.tap('Nothing'); await me.p.until(REST); await look();
    await me.wires(); await me.on('missing'); await look(); await me.tap('The rest is not built yet'); await me.on('zero'); await look(); await me.tap('Go on');
    for (const n of ['leg', 'leg', 'same']) { await me.on(n); const s = await me.shown; await look(); await me.tap(n === 'leg' ? 'It fits' : 'No, one goes another way'); await me.p.until(`look.shown!=='${s}'`); }
    await me.on('odd'); await look(); await me.zero(); await me.on('part'); await look(); await me.tap('Walk'); await me.on('stepping'); await look(); await me.tap('Hold still'); await me.on('holding'); await look();
  });
  for (const [width, height] of [[320, 568], [667, 375], [1280, 800]]) await meet(dog, ['--ready', '--speed', 6], { width, height, mobile: width < 900 }, async me => { await me.on('ready'); bad.push(...await check(me, `${width}x${height} ready`)); await me.tap('Stand'); await me.on('drive'); bad.push(...await check(me, `${width}x${height} drive`)); });
  assert.deepEqual(bad, []);
});

test('the page in the program: one file, nothing from elsewhere, small', async () => {
  const b = await board(null, '--built');
  try {
    const r = await fetch(b.base), t = await r.text(), size = readFileSync(file('../itwalks/pages.h')).length;
    assert.ok(t.length < 200000 && size < 720000);
    const out = /(?:src|href)="(?!data:)[^"]*|url\((?!data:|#)[^)]*|https?:\/\/(?!www\.w3\.org)[^'"`\s]*/.exec(t);
    assert.equal(out && out[0], null);
    assert.equal((await fetch(b.base + '/app.js')).status, 404);
  } finally { b.stop(); }
});
