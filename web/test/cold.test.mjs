/* A cold start in a real browser: every page opens in headless Chrome with nothing cached, once as it is, then with each data file late and with each one missing. Somebody
   types into the fields while the file is still on its way. Every error in the console, of the page or of a worker, fails the test, and so does a page without an answer.  (MIT)

     ITWALKS_MUJOCO=path/to/package node --test web/test/cold.test.mjs        CHROME=path/to/chrome if it is somewhere else        about a minute

   After a merge the page once died on opening, because one row asked for battery data that had not arrived. No other test sees that. */
import assert from 'node:assert/strict'
import test from 'node:test'
import {missing, sleep, start} from './chrome.mjs'

const LATE = 1500, FILES = {'lab.html': ['presets.json', 'power.json', 'mujoco.js', 'mujoco.wasm', 'worker.js'], 'servos.html': ['servos.json'], 'known.html': ['presets.json'], 'test-your-servo.html': ['servos.json']}
/** Each file at another time, always the same for one file: the order in which they arrive must not matter. */
const SHUFFLED = [{file: p => /\.(js|json|wasm)$/.test(p), late: p => 80 + [...p.split('/').pop()].reduce((s, c) => (31 * s + c.charCodeAt(0)) % 997, 7)}]
const CASES = Object.entries(FILES).flatMap(([page, files]) => [[page, 'as it is', []], [page, 'every file at its own time', SHUFFLED],
  ...files.flatMap(f => [[page, `${f} late`, [{file: f, late: LATE}]], [page, `${f} missing`, [{file: f, missing: true}]]])])
// the calculator once more from a link: then the first question comes from the address, not from somebody who types
CASES.push(...['presets.json', 'power.json', 'mujoco.wasm'].map(f => ['lab.html', `${f} late, from a link`, [{file: f, late: LATE}], '#ask=spider12,SG90,350g,8.5cm+out,4+AA']))

let chrome
test.before(async () => { if (!missing) chrome = await start() })
test.after(() => chrome?.stop())

// a file of the physics that is not the one we know: it does not run, and the page says so
CASES.push(...['mujoco.js', 'mujoco.wasm'].map(f => ['lab.html', `${f} is another one`, [{file: f, other: true}]]))

/** What the page must show at the end, by page and by what was taken away. Texts, not states: that is what somebody reads. */
const CHECK = {
  async 'lab.html'(p, gone, link, other) {
    if (other) {
      await p.until(() => /not the file we know/.test(document.querySelector('#head').textContent), 20000, 'that this is not our file, where the answer would stand')
      return
    }
    if (gone === 'mujoco.js' || gone === 'mujoco.wasm') {
      await p.until(() => /did not load/.test(document.querySelector('#news').textContent + document.querySelector('#head').textContent), 20000, 'the message that the physics did not load')
      return
    }
    const settled = () => p.until(() => lab.A.res && lab.A.state && !document.querySelector('#answer').classList.contains('wait') && !document.querySelector('#answer').classList.contains('none'), 120000, 'an answer')      // without workers GitHub's computer needs 45 s, a Mac 4
    await settled(); await sleep(LATE); await settled(); await p.js(() => lab.A.done)      // what came late may have asked again
    const {head, supply, power} = await p.js(() => Object.fromEntries(['head', 'supplySays', 'power'].map(id => [id.replace('Says', ''), document.getElementById(id).textContent.replaceAll('\u00a0', ' ')])))
    if (link) { assert.match(head, /spider/); return }
    if (gone === 'power.json') assert.match(supply, /did not load/, 'a battery that was not checked is no all-clear: say why'); else assert.match(head, /^No\. On 4 AA this dog/, 'the battery counts')
    if (gone === 'power.json') assert.match(head, /^Yes\. To walk, it may weigh/, head)
    assert.match(power, /Walking/)
  },
  async 'servos.html'(p, gone) {
    if (gone) { await p.until(() => /did not load/.test(document.querySelector('#findSays').textContent), 10000, 'why there is no table'); return }
    await p.until(() => document.querySelector('tbody th')?.textContent.startsWith('MG996R'), 10000, 'the MG996R first: what somebody typed before the table came counts')
  },
  async 'known.html'(p, gone) {
    const want = [gone ? '/calculated/' : '/two servos each/']
    await p.until(new Function(`return ${want.map(w => `${w}.test(document.body.innerText)`).join(' && ')}${gone ? ' && /did not load/.test(document.body.innerText)' : ''}`), 10000, `${want.join(' and ')}${gone ? ' and why the rest is missing' : ''}`)
  },
  async 'test-your-servo.html'(p, gone) {
    await p.until(new Function(`return ${gone ? '/did not load/' : '/% of the 9\\.8 kg cm/'}.test(document.querySelector('#result').textContent)`), 10000, gone ? 'why there is nothing to compare' : 'the comparison with our number')
  },
}
/** Somebody types while the page is still loading. */
const VISITOR = {
  async 'lab.html'(p) { await p.until(() => document.querySelector('#supply') && window.lab, 20000, 'the fields'); await p.js(() => document.querySelector('#full').click()); await p.type('#supply', '4 AA'); await p.type('#total', '2') },
  async 'servos.html'(p) { await p.until(() => document.readyState !== 'loading', 5000); await p.type('#q', 'mg 996r') },
  async 'known.html'() {},
  async 'test-your-servo.html'(p) { await p.until(() => document.readyState !== 'loading', 5000); await p.type('#servo', 'MG996R', false); await p.type('#g1', '850', false); await p.type('#arm', '10', false) },
}

test('one screen, one number: what a robot that sinks measures while it sags is no share of its strength', {skip: missing, timeout: 60000}, async () => {
  const p = await chrome.open('web/lab.html', {hash: '#ask=spider12,SG90,350g,12.5cm+out', width: 1440, height: 900})
  try {
    await p.until(() => lab.A.res && !lab.A.first && lab.A.tips?.some(t => /instead: standing takes/.test(t.text)), 45000, 'the advice to take another servo')
    const [meter, tips] = await p.js(() => [document.querySelector('#gLoad').textContent, lab.A.tips.map(t => t.text).join(' ')])
    assert.match(meter, /over 100%/); assert.doesNotMatch(tips, /, not \d+%/); assert.deepEqual(p.errors, [])
  } finally { await p.close() }
})

test('cold start', {skip: missing, concurrency: 2, timeout: 600000}, async t => {
  await Promise.all(CASES.map(([page, what, rules, hash = '']) => t.test(`${page}: ${what}`, async t => {
    const p = await chrome.open('web/' + page, {hash, rules})
    try {
      if (!hash) await VISITOR[page](p)
      const gone = rules[0]?.missing && rules[0].file
      await CHECK[page](p, gone, hash, rules[0]?.other)
      await sleep(400)                        // what comes late may still fail
      assert.deepEqual(p.errors, [], 'errors in the console')
      if (rules[0]?.file && typeof rules[0].file === 'string') assert.ok(p.asked.includes(rules[0].file) || /^mujoco/.test(rules[0].file), `the page never asked for ${rules[0].file}: is this case still right?`)
      t.diagnostic(`${Math.round(performance.now() - p.t0)} ms`)
    } catch (e) { e.message += `\nconsole: ${p.errors.join('\n') || 'no errors'}`; throw e } finally { await p.close() }
  })))
})
