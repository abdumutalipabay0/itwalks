/* Headless Chrome for the tests that need a real browser: our own small driver over the DevTools protocol, no dependencies.  (MIT)
   Every page gets a browser context of its own, so nothing is cached: a cold start. MuJoCo, which the page loads from a CDN, comes from ITWALKS_MUJOCO instead. */
import {spawn} from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), MUJOCO = process.env.ITWALKS_MUJOCO && path.resolve(process.env.ITWALKS_MUJOCO)
export const CHROME = process.env.CHROME || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(p => fs.existsSync(p))
export const missing = !MUJOCO || !CHROME ? 'needs ITWALKS_MUJOCO (the unpacked @mujoco/mujoco package) and Chrome' : false
const TYPES = {'.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.html': 'text/html', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.mp4': 'video/mp4', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.woff2': 'font/woff2'}
export const sleep = ms => new Promise(ok => setTimeout(ok, ms))

/** What a rule does to a request. rules: [{file: 'power.json' or a function of the path, late: ms or a function of the path}, {file, missing: true} or, for a file of MuJoCo, {file, other: true}: one byte of it is another]. -> null, 'missing', 'other', or ms to wait. */
const told = (rules, p) => { const r = rules.find(r => typeof r.file === 'function' ? r.file(p) : path.basename(p) === r.file); return !r ? null : r.missing ? 'missing' : r.other ? 'other' : typeof r.late === 'function' ? r.late(p) : r.late }

/** Starts Chrome and a web server for this folder. gpu: with the graphics card of this Mac, for pictures. ITWALKS_NO_CARD=1: without any, like the machines of GitHub. */
export async function start({gpu = false} = {}) {
  const pages = new Map(), site = http.createServer(async (q, a) => {
    const [, id, ...rest] = decodeURIComponent(new URL(q.url, 'http://x').pathname).split('/'), rules = pages.get(id) || [], f = path.join(ROOT, path.normalize(rest.join('/')))
    const what = told(rules, f); pages.get(id)?.asked.push(path.basename(f))
    if (typeof what === 'number') await sleep(what)
    if (what === 'missing' || !f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return a.writeHead(404, {'content-type': 'text/plain'}).end('not here')
    a.writeHead(200, {'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store'}).end(fs.readFileSync(f))
  })
  await new Promise(ok => site.listen(0, '127.0.0.1', ok))
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'itwalks-chrome-')), child = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${home}`, '--no-first-run', '--disable-extensions', '--hide-scrollbars', ...gpu ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--enable-unsafe-swiftshader', ...process.env.ITWALKS_NO_CARD ? ['--use-angle=swiftshader'] : []],
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', 'about:blank'], {stdio: ['ignore', 'ignore', 'pipe']})
  const stop = async () => { if (child.exitCode === null && !child.killed) { child.kill(); await new Promise(ok => { const hard = setTimeout(() => child.kill('SIGKILL'), 5000); child.once('exit', () => { clearTimeout(hard); ok() }) }) } child.stderr.destroy(); site.close(); site.closeAllConnections?.(); fs.rmSync(home, {recursive: true, force: true, maxRetries: 5}) }
  process.once('exit', () => child.kill())    // also when a test fails in between, or when somebody stops it
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(s, () => process.exit(1))
  const ws = new WebSocket(await new Promise((ok, no) => {
    let s = ''; child.stderr.on('data', d => { s += d; const m = s.match(/DevTools listening on (ws:\S+)/); if (m) ok(m[1]) }); child.once('exit', () => no(new Error('Chrome ended: ' + s))); setTimeout(() => no(new Error('Chrome did not start: ' + s)), 60000).unref()
  }).catch(async e => { await stop(); throw e }))
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no })
  const waits = new Map(), heard = new Map(); let id = 0
  const send = (method, params = {}, sessionId) => new Promise((ok, no) => { waits.set(++id, [ok, no, method]); ws.send(JSON.stringify({id, method, params, ...sessionId && {sessionId}})) })
  ws.onmessage = e => {
    const m = JSON.parse(e.data)
    if (m.id) { const [ok, no, what] = waits.get(m.id); waits.delete(m.id); m.error ? no(new Error(`${what}: ${m.error.message}`)) : ok(m.result) } else heard.get(m.sessionId)?.(m)
  }

  /** Opens a page of the site, or a file:// address. -> {js, until, errors, asked, click, type, close}. errors: whatever Chrome or the page itself calls an error, also in the workers; what the test takes away on purpose does not count. */
  async function open(file, {rules = [], hash = '', width = 1280, height = 800, mobile = false, reduced = false, cores = 3, dpr = 1} = {}) {
    const key = 'p' + (pages.size + 1), errors = [], all = [], taken = u => told(rules, new URL(u, 'http://x').pathname) === 'missing'
    pages.set(key, Object.assign(rules.slice(), {asked: all}))
    const {browserContextId} = await send('Target.createBrowserContext'), {targetId} = await send('Target.createTarget', {url: 'about:blank', browserContextId, width, height}), {sessionId: s} = await send('Target.attachToTarget', {targetId, flatten: true})
    const sessions = [s], mujoco = async (m, session) => {      // the CDN
      const u = m.params.request.url, f = path.join(MUJOCO, u.split('mujoco@')[1].split('/').slice(1).join('/')), what = told(rules, f), base = {requestId: m.params.requestId}
      if (typeof what === 'number') await sleep(what)
      if (what === 'missing') return send('Fetch.failRequest', {...base, errorReason: 'NameNotResolved'}, session).catch(() => {})
      const body = fs.readFileSync(f); if (what === 'other') body[body.length - 1] ^= 1
      return send('Fetch.fulfillRequest', {...base, responseCode: 200, responseHeaders: [{name: 'content-type', value: TYPES[path.extname(f)]}, {name: 'access-control-allow-origin', value: '*'}], body: body.toString('base64')}, session).catch(() => {})
    }
    const listen = async session => {         // a worker knows fewer of these commands than a page
      for (const [x, a] of [['Runtime.enable', {}], ['Log.enable', {}], ['Network.enable', {}], ['Fetch.enable', {patterns: [{urlPattern: '*jsdelivr*'}]}]]) await send(x, a, session).catch(e => { if (session === s) throw e })
    }
    const hear = session => m => {
      const p = m.params, where = session === s ? '' : 'in a worker: '
      if (m.method === 'Runtime.exceptionThrown') { const x = p.exceptionDetails; errors.push(where + (x.exception?.description || x.text)) }
      if (m.method === 'Runtime.consoleAPICalled' && /^(error|assert)$/.test(p.type)) errors.push(where + 'console: ' + p.args.map(a => a.value ?? a.description).join(' '))
      if (m.method === 'Log.entryAdded' && p.entry.level === 'error' && !(p.entry.url && taken(p.entry.url))) errors.push(where + `${p.entry.source}: ${p.entry.text} ${p.entry.url || ''}`)
      if (m.method === 'Fetch.requestPaused') mujoco(m, session)
      if (m.method === 'Target.attachedToTarget') { const w = p.sessionId; sessions.push(w); heard.set(w, hear(w)); listen(w).catch(() => {}).finally(() => send('Runtime.runIfWaitingForDebugger', {}, w).catch(() => {})) }
    }
    heard.set(s, hear(s))
    await listen(s)
    await send('Page.enable', {}, s)
    await send('Target.setAutoAttach', {autoAttach: true, waitForDebuggerOnStart: true, flatten: true}, s)
    await send('Network.setCacheDisabled', {cacheDisabled: true}, s)
    await send('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor: dpr, mobile}, s)
    if (mobile) await send('Emulation.setTouchEmulationEnabled', {enabled: true, maxTouchPoints: 5}, s)
    await send('Emulation.setEmulatedMedia', {features: [{name: 'prefers-reduced-motion', value: reduced ? 'reduce' : 'no-preference'}, ...mobile ? [{name: 'hover', value: 'none'}] : []]}, s)
    await send('Emulation.setHardwareConcurrencyOverride', {hardwareConcurrency: cores}, s)
    const url = /^file:/.test(file) ? file + hash : `http://127.0.0.1:${site.address().port}/${key}/${file}${hash}`, t0 = performance.now(), nav = await send('Page.navigate', {url}, s)
    if (nav.errorText) throw new Error(`${file}: ${nav.errorText}`)
    const js = async (f, ...a) => {
      const r = await send('Runtime.evaluate', {expression: typeof f === 'string' ? f : `(${f})(...${JSON.stringify(a)})`, awaitPromise: true, returnByValue: true, userGesture: true}, s)
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text)
      return r.result.value
    }
    // Only yes or no comes back: a whole object such as window.lab cannot always be copied out of the page, and then the answer was "not yet" for ever.
    const until = async (f, ms = 30000, what = String(f)) => { const t = performance.now(), ask = `Promise.resolve(${typeof f === 'string' ? f : `(${f})()`}).then(Boolean)`; for (;;) { if (await js(ask).catch(() => false)) return Math.round(performance.now() - t0); if (performance.now() - t > ms) throw new Error(`waited ${ms} ms for ${what}. Errors: ${errors.join(' | ') || 'none'}`); await sleep(50) } }
    const mouse = (type, x, y) => send('Input.dispatchMouseEvent', {type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1}, s)
    const click = async sel => { const [x, y] = await js(q => { const e = document.querySelector(q); e.scrollIntoView({block: 'center'}); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] }, sel); await mouse('mousePressed', x, y); await mouse('mouseReleased', x, y) }
    const type = async (sel, text, enter = true) => {      // like a person: click into the field, replace what is there, Enter
      await click(sel); await js(q => document.querySelector(q).select?.(), sel)
      for (const c of text || ' ') await send('Input.dispatchKeyEvent', {type: 'char', text: c}, s)
      if (enter) for (const t of ['rawKeyDown', 'keyUp']) await send('Input.dispatchKeyEvent', {type: t, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, ...t === 'rawKeyDown' && {text: '\r'}}, s)
    }
    const shot = async (file, clip) => { const r = await send('Page.captureScreenshot', {format: 'png', ...clip && {clip: {scale: 1, ...clip}}}, s); fs.writeFileSync(file, Buffer.from(r.data, 'base64')) }
    const close = async () => { for (const x of sessions) heard.delete(x); await send('Target.closeTarget', {targetId}).catch(() => {}); await send('Target.disposeBrowserContext', {browserContextId}).catch(() => {}) }
    return {js, until, errors, asked: all, click, type, shot, close, url, t0, send: (m, p) => send(m, p, s)}
  }
  return {open, stop}
}
