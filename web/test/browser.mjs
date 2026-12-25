/* Asks for the limits and learns to walk in a real browser: headless Chrome, real workers, plain http without cross-origin isolation, MuJoCo from another origin as from a CDN.
   How the pages open is in cold.test.mjs.

     ITWALKS_MUJOCO=path/to/package node web/test/browser.mjs [robot] [walks] [workers]        CHROME=path/to/chrome if it is somewhere else */
import {missing, start} from './chrome.mjs'

const [robot = 'dog', walks = '2500', workers = '3'] = process.argv.slice(2)
if (missing) { console.log('skipped: ' + missing); process.exit() }
const chrome = await start()
let code = 1
try {
  const p = await chrome.open('web/known.html')      // any page of the site: only its address counts here
  const run = async (what, f, arg) => { const v = await p.js(f, arg); console.log(what, JSON.stringify(v)); return v }
  const arg = {robot, walks: +walks, workers: +workers}
  const asked = await run('limits', async ({robot, workers}) => {            // the first question on the page, and a second one right after it
    const {createEngine} = await import(new URL('engine.js', location)), json = await (await fetch(`../skills/itwalks/robots/${robot}.json`)).json(), e = createEngine({workers})
    await e.ready
    const ask = async servo => { const t = performance.now(); let first = 0; const {level, max_kg} = await e.limits(json, {servo, onProgress: () => { first ||= performance.now() - t }}); return {servo, level, ...max_kg, first_ms: Math.round(first), all_ms: Math.round(performance.now() - t)} }
    const older = ask('DS3218').then(() => 'answered', x => x.name), out = {cold: await ask('MG996R'), older: await older, warm: await ask('STS3215')}
    e.close()
    return out
  }, arg)
  const full = await run('training', async ({robot, walks, workers}) => {
    const {createEngine, Walker, steerText} = await import(new URL('engine.js', location)), json = await (await fetch(`../skills/itwalks/robots/${robot}.json`)).json(), t0 = performance.now(), e = createEngine({workers})
    await e.ready
    const loaded = performance.now() - t0
    let gap = 0, last = performance.now(), calls = 0                                  // how long does the page freeze?
    const beat = setInterval(() => { const t = performance.now(); gap = Math.max(gap, t - last); last = t }, 5)
    const gait = await e.train(json, {budget: walks, onProgress: () => calls++}), trained = performance.now(), x = await e.exam(json, gait)
    const t1 = performance.now(), exam_s = +((t1 - trained) / 1000).toFixed(1), {gait: driven, result} = await e.finish(json, gait, x), finish_s = +((performance.now() - t1) / 1000).toFixed(1)
    clearInterval(beat)
    const w = new Walker(e.mj, await e.live(json, driven))
    for (let i = 0; i < 250; i++) w.step()
    const walker_5s = +w.qpos[0].toFixed(3)
    w.reset()
    for (let i = 0; i < 60; i++) w.step([0, 0, 1, 1])
    const turned = +w.feel()[2].toFixed(2)
    const r = {isolated: crossOriginIsolated, cores: navigator.hardwareConcurrency, workers: e.workers, load_ms: Math.round(loaded), train_s: gait.seconds, exam_s, walks: gait.evals, progress_calls: calls, longest_freeze_ms: Math.round(gap), verdict: x.verdict, speed: +x.speed.toFixed(3), walked: x.disturbed.walked, walker_5s, finish_s, steering: steerText(result), turned_in_1s: turned, turn: driven.drive?.turn || 0}
    w.delete(); e.close()
    return r
  }, arg)
  const small = await run('no workers', async ({robot}) => {                // a page that may not start workers still works, only slower, and stays alive
    const {createEngine} = await import(new URL('engine.js', location)), json = await (await fetch(`../skills/itwalks/robots/${robot}.json`)).json(), e = createEngine({workers: 2, workerUrl: new URL('no-such-file.js', location)})
    await e.ready
    let gap = 0, last = performance.now()
    const beat = setInterval(() => { const t = performance.now(); gap = Math.max(gap, t - last); last = t }, 5), gait = await e.train(json, {budget: 200})
    clearInterval(beat); e.close()
    return {workers: e.workers, walks: gait.evals, seconds: gait.seconds, longest_freeze_ms: Math.round(gap)}
  }, arg)
  if (asked.older === 'AbortError' && asked.cold.holds > 0 && full.workers === +workers && !full.isolated && full.walks >= +walks && full.verdict !== 'DOES NOT WALK' && small.workers === 0 && (!full.turn || full.turned_in_1s > 0) && !p.errors.filter(e => !/no-such-file/.test(e)).length) { console.log('ok'); code = 0 } else console.log('NOT ok', p.errors)
} finally { await chrome.stop() }
process.exit(code)
