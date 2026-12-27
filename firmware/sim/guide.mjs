// The pictures of the pages in the guides of both dogs, and the way in one look for the README:  node firmware/sim/guide.mjs [dog]
// The pages are the real ones, on a phone in headless Chrome, with the made-up board behind them. One strip of pages for a step: pictures/phone_08.webp. Needs Chrome and cwebp. After every change of a page or of the dog.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sleep, start } from '../../web/test/chrome.mjs';
import { board, Person } from './person.mjs';

const file = f => fileURLToPath(new URL(f, import.meta.url)), dog = resolve(process.argv[2] || file('../../dog')), tmp = mkdtempSync(join(tmpdir(), 'guide-'));
const chrome = await start({ gpu: true }), data = (f, kind) => `data:${kind};base64,${readFileSync(f).toString('base64')}`, size = { width: 390, height: 700, dpr: 2 };
/** A picture of pictures, on nothing. -> webp */
async function draw(html, width, height, to, q = 84) {
  const p = await chrome.open('web/icon.svg', { width, height }), png = join(tmp, 'drawn.png');
  await p.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } }); await p.send('Page.navigate', { url: 'about:blank' }); await sleep(200);
  await p.js(async h => { document.documentElement.innerHTML = h; await Promise.all([...document.images].map(i => i.decode())); await document.fonts.ready; await new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok))); }, html);
  await p.shot(png, { x: 0, y: 0, width, height }); await p.close(); execFileSync('cwebp', ['-quiet', '-q', String(q), '-m', '6', '-sharp_yuv', png, '-o', to]);
}
const page = (png, width, height, css = '') => `<img src="${png}" style="width:${width}px;height:${height}px;box-sizing:border-box;border:1.5px solid #b9bfc6;border-radius:26px;${css}">`;

for (const [name, folder] of [['ds3235', '.'], ['mg996r', 'mg996r']]) {
  const robot = file(`../../web/flash/robots/dog-${name}.json`), asks = !!JSON.parse(readFileSync(robot, 'utf8')).servo.travels, seen = {}, out = join(dog, folder, 'pictures');
  const snap = async (me, n) => { await sleep(700); const f = join(tmp, n + '.png'); await me.p.shot(f); seen[n] = data(f, 'image/png'); };
  const strip = (step, ...names) => draw(`<body style="margin:0;display:flex;gap:30px;justify-content:center">${names.map(n => n === 'flash' ? page(seen[n], 838, 531, 'border-radius:20px') : page(seen[n], 296, 531)).join('')}`, 1600, 531, join(out, `phone_${step}.webp`));
  { // one leg. With this seed its hip hangs on plug 0 and its knee on plug 1, as the guide says
    const b = await board(robot, '--seed', 391, '--speed', 2, '--only', '1,2', '--horns', 1.2), me = await Person.with(chrome, b, size);
    await me.on('wires'); await me.tap('Try one servo'); await me.on('try'); await me.tap('0'); await me.p.until("+(document.querySelector('.is').getAttribute('transform')||'0').replace(/[^-\\d.]/g,'')<-24"); await snap(me, 'try'); await me.tap('Done'); await me.on('wires');
    await me.tap('Start'); await me.on('what'); await snap(me, 'what');
    await me.p.click('.pic .dot:nth-child(1)'); await me.on('which'); await snap(me, 'which'); await me.tap('Another leg');
    await me.find(2); await me.on('what'); await me.tap('Nothing'); await me.p.until("[...document.querySelectorAll('button')].some(b=>b.textContent==='The rest is not built yet'&&b.offsetParent)"); await snap(me, 'rest');
    await me.tap('The rest is not built yet'); await me.on('zero'); await me.tap('Go on'); await me.on('leg'); await me.fit(1); await snap(me, 'hip');
    await me.zero(); await me.on('part'); await me.tap('Hold still'); await me.on('holding'); await me.p.until('look.S.air.for>=12'); await snap(me, 'hold'); b.stop(); await me.p.close();
  }
  { // the whole dog
    const b = await board(robot, '--seed', 4, '--speed', 4, '--horns', 1.2), me = await Person.with(chrome, b, size);
    await me.on('wires'); await me.tap('Start'); await me.wires(); await me.on('zero'); await snap(me, 'found'); await me.tap('Go on'); await me.on('leg'); await me.fit(0); await snap(me, 'shoulder');
    while ((await me.shown).startsWith('leg')) { const s = await me.shown; await me.fit(+s.split(':')[1]); await me.tap('It fits'); await me.p.until(`look.shown!=='${s}'`); }
    await me.on('same'); await snap(me, 'same'); await me.tap('Yes'); if (asks) { await me.on('travel'); await me.p.until('look.at.shows&&look.S.zero.there'); await snap(me, 'travel'); await me.travel(); } await me.on('ready'); await snap(me, 'ready');
    await me.tap('Stand'); await me.on('drive'); await snap(me, 'drive'); await me.p.until("look.S.why.code==='idle'", 40000); await me.on('ready'); await snap(me, 'idle'); b.stop(); await me.p.close();
  }
  { // the computer
    const p = await chrome.open('web/icon.svg', { width: 1200, height: 760, dpr: 1.5 }), f = join(tmp, 'flash.png'); await p.send('Page.addScriptToEvaluateOnNewDocument', { source: "Object.defineProperty(navigator,'serial',{value:Object.assign(new EventTarget(),{requestPort:async()=>{},getPorts:async()=>[]})})" });
    await p.send('Page.navigate', { url: p.url.replace('web/icon.svg', 'web/flash.html') + '#dog-' + name }); await p.until("document.body&&document.body.dataset.page==='start'&&document.querySelector('input:checked')"); await sleep(3000); await p.shot(f); await p.close(); seen.flash = data(f, 'image/png');
  }
  await strip('03', 'flash', 'try'); await strip('08', 'what', 'which', 'rest', 'hip', 'hold'); await strip('16', 'found', 'shoulder', 'same', ...asks ? ['travel'] : []); await strip('17', 'ready', 'drive', 'idle');
  if (folder !== '.') continue;
  // print, screw, plug in anywhere, one button, your phone. The bed: BLENDER=yes python dog/dog.py look bed
  const pic = n => data(join(out, n + '.webp'), 'image/webp'), img = (src, css) => `<img src="${src}" style="position:absolute;${css}">`, tiles = [
    ['Print', img(pic('bed'), 'width:134%;left:-17%;top:4%')], ['Screw together', img(pic('step06_thigh'), 'width:176%;left:-40%;top:-6%')], ['Plug in anywhere', img(pic('step13_tray'), 'width:330%;left:-128%;top:-20%')],
    ['Load the program', img(seen.flash, 'width:184%;left:0;top:-3%')], ['Drive', page(seen.drive, 228, 409, 'position:absolute;left:40px;top:22px')]];
  await draw(`<style>@font-face{font-family:S;font-weight:700;src:url(${data(file('../../web/home/font/instrument-sans-bold.woff2'), 'font/woff2')})}body{margin:0;display:flex;gap:16px;font:700 30px/1 S;letter-spacing:-.02em;color:#15181c;text-align:center}
    div{flex:1}i{display:block;position:relative;height:300px;border-radius:22px;overflow:hidden;background:#eef0f2;margin-bottom:18px}</style><body>${tiles.map(([word, x]) => `<div><i>${x}</i>${word}</div>`).join('')}`, 1600, 356, join(out, 'way.webp'), 86);
}
await chrome.stop(); rmSync(tmp, { recursive: true, force: true });
