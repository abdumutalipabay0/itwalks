// A person with a phone in front of the made-up robot: looks at the robot, taps on the page. For the tests of the pages and for the film.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { sleep } from '../../web/test/chrome.mjs';

const here = f => fileURLToPath(new URL(f, import.meta.url));

/** Starts the board as a server. -> {base, world, state, stop} */
export async function board(robot, ...options) {
  const p = spawn(process.execPath, [here('serve.mjs'), ...robot ? [robot] : [], '--port', '0', ...options.map(String)], { stdio: ['pipe', 'pipe', 'inherit'] });
  const base = await new Promise((ok, no) => { let s = ''; p.stdout.on('data', d => { s += d; const m = /http:\/\/localhost:\d+/.exec(s); if (m) ok(m[0]); }); p.once('exit', () => no(new Error('no server: ' + s))); });
  return {
    base,
    world: async m => (await fetch(base + '/world', m ? { method: 'POST', body: JSON.stringify(m) } : {})).json(),
    state: async () => (await fetch(base + '/state')).json(),
    stop: () => p.kill(),
  };
}

export class Person {
  constructor(page, board) { this.p = page; this.b = board; }
  /** Opens the page of the board on a phone. more: what open() of chrome.mjs takes. */
  static async with(chrome, b, more = {}, before) {
    const p = await chrome.open('web/icon.svg', { width: 390, height: 844, mobile: true, dpr: 2, ...more });
    if (before) await p.send('Page.addScriptToEvaluateOnNewDocument', { source: before });
    p.errors.length = 0;
    await p.send('Page.navigate', { url: b.base + '/?look' });
    return new Person(p, b);
  }
  js(...a) { return this.p.js(...a); }
  get shown() { return this.js('window.look?.shown'); }
  on(...names) { return this.p.until(`window.look&&${JSON.stringify(names)}.includes(look.shown.split(':')[0])`, 30000, names.join(' or ')); }
  async tap(text) {                                 // a button by its words
    const i = await this.js(t => { document.querySelectorAll('[data-t]').forEach(b => b.removeAttribute('data-t')); const b = [...document.querySelectorAll('button')].find(b => (b.textContent.trim() || b.getAttribute('aria-label')) === t && b.offsetParent && !b.disabled); b?.setAttribute('data-t', '1'); return !!b; }, text);
    if (!i) throw new Error(`no button "${text}" on ${await this.shown}`);
    await this.p.click('[data-t]');
  }
  async touch(what, x, y) { await this.p.send('Input.dispatchTouchEvent', { type: what, touchPoints: what === 'touchEnd' ? [] : [{ x, y }] }); }
  says(j, way) { return this.js((j, w) => { const x = look.body.joints[j], s = `${x.says}: ${w > 0 ? x.plus : x.minus}`; return s[0].toUpperCase() + s.slice(1); }, j, way); }
  /** Looks at the robot, then taps what moved. One plug. -> the joint, or null if nothing moved. wrong: taps this one instead. against: of these joints it takes the wrong arrow. */
  async answer(wrong, against = []) {
    const plug = await this.js('look.S.find.plug'), w = await this.b.world();
    const i = w.servos.findIndex((s, k) => s.plug === plug && !w.world.missing.includes(k)), j = wrong ?? i, was = await this.js('look.at.plug');
    if (j < 0) await this.tap('Nothing');
    else {
      const part = await this.js(j => look.body.parts.findIndex(p => p.joints.includes(j)), j);
      if ((await this.shown).startsWith('what')) { await this.p.until("document.querySelector('.dot').checkVisibility({visibilityProperty:true})"); await this.p.click(`.pic .dot:nth-child(${part + 1})`); await this.on('which'); }
      await this.tap(await this.says(j, against.includes(j) ? -w.servos[j].way : w.servos[j].way));
    }
    if (wrong === undefined) await this.p.until(`look.at.plug!==${JSON.stringify(was)}||look.S.state!=='finding'||look.S.find.asks!=='moved'`, 15000, 'the next plug');
    return j < 0 ? null : j;
  }
  /** Answers until n more servos are found. -> the joints */
  async find(n) { const got = []; while (got.length < n) { await this.on('what', 'which'); const j = await this.answer(); if (j !== null) got.push(j); } return got; }
  /** Answers until all are found, or something is missing. */
  async wires() { await this.on('what', 'which'); for (let k = 0; k < 60; k++) { const s = await this.js('({s:look.S.state,a:look.S.find&&look.S.find.asks})'); if (s.s !== 'finding' || s.a !== 'moved') return s.a || s.s; await this.on('what', 'which'); await this.answer(); } }
  /** Turns a leg with the two buttons until it stands as in the picture, as far as one sees that: half a degree. */
  async fit(j) {
    for (let k = 0; k < 120; k++) {
      const w = await this.b.world(), [zero, ratio] = await this.js(j => [look.body.joints[j].zero, look.body.joints[j].ratio || 1], j), off = (zero - w.truth[j]) * ratio;
      if (Math.abs(off) < .45) return;
      const label = (await this.says(j, off)).split(': ')[1];
      await this.js(l => { document.querySelectorAll('[data-t]').forEach(b => b.removeAttribute('data-t')); [...document.querySelectorAll('.trim button')].find(b => b.getAttribute('aria-label') === l).setAttribute('data-t', '1'); }, label);
      const before = await this.js(j => look.S.zero.trim[j], j);
      await this.p.click('[data-t]');
      await this.p.until(`look.S.zero.trim[${j}]!==${before}`, 5000, 'the trim');
      await sleep(40);
    }
    throw new Error('it never fits');
  }
  /** Every joint, then whether all go the right way, then how far they turn, and a horn if it has to be. asked: the joints it is asked about go in here. -> how many horns */
  async zero(asked = []) {
    let horns = 0;
    for (let k = 0; k < 120; k++) {
      await this.on('leg', 'same', 'odd', 'travel', 'tooth', 'horn', 'ready', 'part');
      const s = await this.shown, [name, n] = s.split(':'), j = +n, next = () => this.p.until(`look.shown!=='${s}'`, 8000, 'the page after ' + s);
      if (name === 'ready' || name === 'part') return horns;
      if (name === 'leg') { if (!asked.includes(j)) asked.push(j); await this.fit(j); await this.tap('It fits'); await next(); }
      if (name === 'same') { await this.tap((await this.odd()).length ? 'No, one goes another way' : 'Yes'); await next(); }
      if (name === 'odd') {
        const all = await this.js(k => look.rounds()[k], j), wrong = (await this.odd()).filter(x => all.includes(x));
        if (all.length === 1) { if (wrong.length) { await this.tap('No, the other way'); await sleep(400); } await this.tap('Yes'); await next(); continue; }
        if (wrong.length) await this.p.until("document.querySelector('.dot').checkVisibility({visibilityProperty:true})");
        for (const x of wrong) { await this.p.click(`.pic .dot:nth-child(${all.indexOf(x) + 1})`); await sleep(400); }
        if ((await this.shown) === s) { await this.tap('None, all the same'); await next(); }
      }
      if (name === 'travel') { await this.travel(); await next(); }
      if (name === 'tooth') { horns++; await this.tap('Put it right'); await next(); }
      if (name === 'horn') { await sleep(500); await this.b.world({ reseat: j }); await this.tap('Done'); await next(); }
    }
  }
  /** The joints that go against the picture. */
  async odd() { const w = await this.b.world(), s = (await (await fetch(this.b.base + '/do', { method: 'POST', body: '{"do":"setup"}' })).json()).setup; return s.way.flatMap((v, j) => s.plug[j] >= 0 && v !== w.servos[j].way ? [j] : []); }
  /** Compares the robot with the two pictures. */
  async travel() {
    await this.p.until('look.at.shows&&look.S.zero.there'); await sleep(300);
    const { joint, deg } = await this.js('look.at.shows'), zero = await this.js(j => look.body.joints[j].zero, joint), at = (await this.b.world()).truth[joint];
    await this.tap(Math.abs(at - zero - deg) < Math.abs(at - zero - 1.5 * deg) ? 'Only so far: a servo of 180 degrees' : 'As far as this: a servo of 270 degrees');
  }
}
