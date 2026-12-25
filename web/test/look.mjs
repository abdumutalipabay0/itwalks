/* Opens finished pages from the disk, like somebody who double-clicks them: node look.mjs jobs.json -> JSON.  For tests/test_robot_page.py.  (MIT)
   jobs: [{file, width, height, mobile, dark, reduced, hash, shot, steps: [javascript, ...]}] -> [{errors, asked, answers: [what each step gave]}] */
import fs from 'node:fs'
import {pathToFileURL} from 'node:url'
import {sleep, start} from './chrome.mjs'

const jobs = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), chrome = await start(), out = []
try {
  for (const j of jobs) {
    const p = await chrome.open(pathToFileURL(j.file).href, {hash: j.hash || '', width: j.width || 1280, height: j.height || 800, mobile: !!j.mobile, reduced: !!j.reduced}), answers = []
    await p.send('Emulation.setEmulatedMedia', {features: [{name: 'prefers-color-scheme', value: j.dark ? 'dark' : 'light'}, {name: 'prefers-reduced-motion', value: j.reduced ? 'reduce' : 'no-preference'}]})
    await p.until('window.itwalks&&document.readyState=="complete"', 20000)
    await sleep(400)
    for (const s of j.steps || []) { answers.push(await p.js(s)); await sleep(120) }
    if (j.shot) await p.shot(j.shot)
    out.push({answers, asked: await p.js('performance.getEntriesByType("resource").map(e=>e.name).filter(n=>!n.startsWith("data:"))'), errors: [...p.errors]})
    await p.close()
  }
} finally { await chrome.stop() }
console.log(JSON.stringify(out))
