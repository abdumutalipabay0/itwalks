/* Asks for the limits and learns to walk in a real browser: headless Chrome, real workers, plain http without cross-origin isolation, MuJoCo from another origin as from a CDN.

     ITWALKS_MUJOCO=path/to/package node web/test/browser.mjs [robot] [walks] [workers]        CHROME=path/to/chrome if it is somewhere else */
import {spawn} from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), [robot = 'dog', walks = '2500', workers = '3'] = process.argv.slice(2), at = process.env.ITWALKS_MUJOCO
const chrome = process.env.CHROME || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(p => fs.existsSync(p))
if (!at || !chrome) { console.log('skipped: needs ITWALKS_MUJOCO (the unpacked @mujoco/mujoco package) and Chrome'); process.exit() }
const TYPES = {'.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.html': 'text/html'}
const serve = (dir, cors) => new Promise(ok => {
  const s = http.createServer((q, a) => {
    const f = path.join(dir, path.normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)))
    if (q.url === '/') return a.writeHead(200, {'content-type': 'text/html'}).end('<!doctype html><title>test</title>')
    if (!f.startsWith(dir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return a.writeHead(404).end()
    a.writeHead(200, {'content-type': TYPES[path.extname(f)] || 'application/octet-stream', ...cors && {'access-control-allow-origin': '*'}}).end(fs.readFileSync(f))
  }).listen(0, '127.0.0.1', () => ok([s, `http://127.0.0.1:${s.address().port}`]))
})
const [site, page] = await serve(root, false), [cdn, far] = await serve(path.resolve(at), true)
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'itwalks-chrome-')), child = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${home}`, '--no-first-run', '--disable-extensions', page + '/'], {stdio: ['ignore', 'ignore', 'pipe']})
let code = 1
try {
  const port = await new Promise((ok, no) => { let s = ''; child.stderr.on('data', d => { s += d; const m = s.match(/DevTools listening on ws:\/\/[^:]+:(\d+)/); if (m) ok(m[1]) }); setTimeout(() => no(new Error('Chrome did not start: ' + s)), 20000) })
  let tab
  while (!(tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page' && t.url.startsWith(page)))) await new Promise(ok => setTimeout(ok, 100))
  const ws = new WebSocket(tab.webSocketDebuggerUrl), wait = new Map()
  await new Promise(ok => { ws.onopen = ok })
  let id = 0
  const cdp = (method, params = {}) => new Promise(ok => { wait.set(++id, ok); ws.send(JSON.stringify({id, method, params})) })
  ws.onmessage = e => {
    const m = JSON.parse(e.data)
    if (m.id) { wait.get(m.id)(m.result); wait.delete(m.id) }
    if (m.method === 'Runtime.consoleAPICalled') console.log('  ', ...m.params.args.map(a => a.value))
    if (m.method === 'Runtime.exceptionThrown') console.log('   uncaught:', m.params.exceptionDetails.exception?.description)
  }
  await cdp('Runtime.enable')
  while ((await cdp('Runtime.evaluate', {expression: "document.readyState + ' ' + location.origin"})).result.value !== 'complete ' + page) await new Promise(ok => setTimeout(ok, 50))      // Chrome lists the page before it is there
  const run = async (what, f, arg) => {
    const r = await cdp('Runtime.evaluate', {expression: `(${f})(${JSON.stringify(arg)})`, awaitPromise: true, returnByValue: true})
    if (r.exceptionDetails) throw new Error(`${what}: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`)
    console.log(what, JSON.stringify(r.result.value)); return r.result.value
  }
  const arg = {robot, walks: +walks, workers: +workers, mujocoUrl: far + '/mujoco.js'}
  const asked = await run('limits', async ({robot, workers, mujocoUrl}) => {            // the first question on the page, and a second one right after it
    const {createEngine} = await import('/web/engine.js'), json = await (await fetch(`/skills/itwalks/robots/${robot}.json`)).json(), e = createEngine({mujocoUrl, workers})
    await e.ready
    const ask = async servo => { const t = performance.now(); let first = 0; const {level, max_kg} = await e.limits(json, {servo, onProgress: () => { first ||= performance.now() - t }}); return {servo, level, ...max_kg, first_ms: Math.round(first), all_ms: Math.round(performance.now() - t)} }
    const older = ask('DS3218').then(() => 'answered', x => x.name), out = {cold: await ask('MG996R'), older: await older, warm: await ask('STS3215')}
    e.close()
    return out
  }, arg)
  const full = await run('training', async ({robot, walks, workers, mujocoUrl}) => {
    const {createEngine, Walker, steerText} = await import('/web/engine.js'), json = await (await fetch(`/skills/itwalks/robots/${robot}.json`)).json(), t0 = performance.now(), e = createEngine({mujocoUrl, workers})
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
  const small = await run('no workers', async ({robot, mujocoUrl}) => {                // a page that may not start workers still works, only slower, and stays alive
    const {createEngine} = await import('/web/engine.js'), json = await (await fetch(`/skills/itwalks/robots/${robot}.json`)).json(), e = createEngine({mujocoUrl, workers: 2, workerUrl: '/web/no-such-file.js'})
    await e.ready
    let gap = 0, last = performance.now()
    const beat = setInterval(() => { const t = performance.now(); gap = Math.max(gap, t - last); last = t }, 5), gait = await e.train(json, {budget: 200})
    clearInterval(beat); e.close()
    return {workers: e.workers, walks: gait.evals, seconds: gait.seconds, longest_freeze_ms: Math.round(gap)}
  }, arg)
  if (asked.older === 'AbortError' && asked.cold.holds > 0 && full.workers === +workers && !full.isolated && full.walks >= +walks && full.verdict !== 'DOES NOT WALK' && small.workers === 0 && (!full.turn || full.turned_in_1s > 0)) { console.log('ok'); code = 0 } else console.log('NOT ok')
} finally { child.kill(); await new Promise(ok => child.once('exit', ok)); site.close(); cdn.close(); fs.rmSync(home, {recursive: true, force: true, maxRetries: 5}) }
process.exit(code)
