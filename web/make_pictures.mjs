/* Pictures that the pages make of themselves: known/NAME.webp, each published robot of presets.json, for known.html; robots/NAME/light.webp, the robots of the gallery; lab-card.png, what a link to the calculator shows.  (MIT)
     ITWALKS_MUJOCO=path/to/package node web/make_pictures.mjs      after a change of the dog of the front page, of a robot in robots/, of presets.json or of scene.js; needs Chrome */
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {missing, start} from './test/chrome.mjs'

if (missing) { console.log(missing); process.exit(1) }
const here = path.dirname(fileURLToPath(import.meta.url)), {presets} = JSON.parse(fs.readFileSync(path.join(here, 'presets.json'), 'utf8')), chrome = await start({gpu: true})
fs.mkdirSync(path.join(here, 'known'), {recursive: true})
try {
  for (const {id} of presets) {
    const p = await chrome.open('web/lab.html', {hash: `#ask=${id}`, width: 1720, height: 1000, dpr: 2, cores: 6})
    await p.until(`window.lab&&lab.picture&&lab.picture('${id}',1100,800)`, 60000, 'the picture')
    const file = path.join(here, 'known', id + '.webp'); fs.writeFileSync(file, Buffer.from((await p.js(`lab.picture('${id}',1100,800).toDataURL('image/webp',.86)`)).split(',')[1], 'base64')); console.log(file, fs.statSync(file).size, 'bytes', p.errors.join(' ')); await p.close()
  }
  for (const name of fs.readdirSync(path.join(here, 'robots')).filter(n => fs.existsSync(path.join(here, 'robots', n, 'index.html')))) {
    const p = await chrome.open('web/robots/robot.html', {hash: '#' + name, width: 2400, height: 900, dpr: 2, cores: 6}); await p.until('window.robotPage?.ready', 60000, name); await new Promise(ok => setTimeout(ok, 400))
    const file = path.join(here, 'robots', name, 'light.webp'); fs.writeFileSync(file, Buffer.from((await p.js('robotPage.picture(960,720)')).split(',')[1], 'base64')); console.log(file, fs.statSync(file).size, 'bytes', p.errors.join(' ')); await p.close()
  }
  const p = await chrome.open('web/lab.html', {width: 1200, height: 630, cores: 6}); await p.until('window.lab&&lab.engine?.mj&&lab.A.state&&!lab.A.first&&!document.documentElement.classList.contains("still")', 60000, 'the answer')
  await p.js(() => { const c = document.createElement('style'); c.textContent = '#ways,footer{display:none!important}:root{--top:112px!important}#ask{min-height:0!important}#still{height:calc(100% - 130px)!important}'; document.head.append(c) }); await new Promise(ok => setTimeout(ok, 500)); await p.shot(path.join(here, 'lab-card.png')); await p.close()
} finally { await chrome.stop() }
