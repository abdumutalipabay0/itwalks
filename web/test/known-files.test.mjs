/* MuJoCo comes from a CDN. The 3D page of a robot starts it only if both files have the SHA-256 that we know, and says so if not; the replay needs none of it.
   The calculator is in cold.test.mjs.  (MIT)

     ITWALKS_MUJOCO=path/to/package node --test web/test/known-files.test.mjs */
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {pathToFileURL} from 'node:url'
import {MUJOCO_JS, MUJOCO_SHA} from '../engine.js'
import {missing, MUJOCO, ROOT, start} from './chrome.mjs'
import {TEXT} from './tool.mjs'

const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8'), VIEWER = read('skills/itwalks/scripts/viewer.html')

test('the 3D page, the calculator and the tool mean the same two files', () => {
  assert.deepEqual({...VIEWER.match(/const SHA=\{js:'(?<js>[^']+)',wasm:'(?<wasm>[^']+)'\};/).groups}, MUJOCO_SHA)
  assert.ok(TEXT.includes(`MUJOCO_JS = "${MUJOCO_JS}"`))
})

test('they are those of the npm package', {skip: !MUJOCO && 'needs ITWALKS_MUJOCO'}, () => {
  const sha = f => createHash('sha256').update(fs.readFileSync(path.join(MUJOCO, f))).digest('base64')
  assert.deepEqual({js: sha('mujoco.js'), wasm: sha('mujoco.wasm')}, MUJOCO_SHA)
})

test('a page from the disk, and one that has no crypto.subtle', {skip: missing, timeout: 120000}, async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'itwalks-known-')), file = path.join(dir, 'robot.html'), chrome = await start()
  t.after(async () => { await chrome.stop(); fs.rmSync(dir, {recursive: true, force: true}) })
  const data = read('web/robots/dog/index.html').match(/^const DATA=(\{.*\});$/m)[1]                // a robot that can be driven, in the page as it is now
  fs.writeFileSync(file, VIEWER.replace('/*DATA*/null', () => data))
  const plain = "Object.defineProperty(crypto,'subtle',{value:undefined})"                          // as on a page from plain http
  const said = "document.querySelector('#say.on')?.textContent||''", CASES = [['as it is', []], ['as it is, plain http', [], plain], ...['mujoco.js', 'mujoco.wasm'].flatMap(f => [
    [`${f} is another one`, [{file: f, other: true}]], [`${f} is another one, plain http`, [{file: f, other: true}], plain], [`${f} is missing`, [{file: f, missing: true}]]])]
  for (const [what, rules, before] of CASES) await t.test(what, async () => {
    const p = await chrome.open(pathToFileURL(file).href, {rules, reduced: true})
    try {
      await p.until('window.itwalks&&document.readyState=="complete"')
      if (before) await p.js(before)
      const drives = await p.js('itwalks.live()')
      assert.equal(drives, !rules.length)
      if (!drives) {
        assert.match(await p.js(said), rules[0].other ? /^The physics engine that came is not the file we know, so it was not started\. The replay still works\.$/ : /^Could not load the physics engine/)
        await p.js('itwalks.seek(2)'); assert.equal(await p.js('itwalks.time'), 2, 'the replay')
        rules.length = 0; assert.equal(await p.js('itwalks.live()'), true, 'the next click asks again')
      }
      assert.deepEqual(p.errors.filter(e => !(before && /integrity/i.test(e))), [])      // there the browser itself says what it compared
    } finally { await p.close() }
  })
})
