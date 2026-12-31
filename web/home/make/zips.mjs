/* node web/home/make/zips.mjs DOG : the downloads, from the finished dog in DOG (the folder with dog.py). Each becomes web/dog/NAME.zip with one folder in it:
     Start here.html   the shopping list, what to print, the program, the guide with its pictures: one file that anybody can open (sheets.mjs)
     Start here for DS3225.html   the same for the other servo that takes these parts: another shopping list, another power board. From DOG/ds3225
     print/, program/  the parts for the printer, the sketches for the board
     for changes/      a project of its own for that servo, with everything that dog.py needs
   The same dog gives the same bytes. The checksums go into skills/itwalks/references/dog-downloads.json: the skill takes no other ZIP. On the site each ZIP lies twice, as NAME.zip and as NAME-(first 12 of its checksum).zip, and the second kind stays there for good.
   And web/dog/NAME.html, and DS3225.html, the same pages for the site, with its pictures in web/dog/pictures/.
   It refuses what a buyer would miss: no print files, no program, no guide, no list, a gap in a text, a picture that is not there.  (MIT) */
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {DOGS} from './dog.mjs'
import {calm, loud, page} from './sheets.mjs'
const web = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'), out = path.join(web, 'dog'), from = path.resolve(process.argv[2] || '.'), mark = path.join(out, 'STAND-IN.txt'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zips-')), faults = []
const DAY = new Date('2026-01-01T00:00:00Z'), sums = {}
const CHANGES = 'for changes', NEEDS = {'the page to start with': /^Start here\.html$/, 'parts for the printer': /^print\/.*\.stl$/, 'the program': /^program\/.*\.ino$/, 'the guide': /^for changes\/build\.md$/, 'the shopping list': /^for changes\/parts\.md$/, 'the drawing': /^for changes\/dog\.py$/, 'what makes all new after a change': /^for changes\/change\.py$/, 'what an agent reads': /^for changes\/AGENTS\.md$/, 'the file for flash.html': /^for changes\/robot-dog-\w+\.json$/, 'the model': /^for changes\/robot\.xml$/, 'the walk': /^for changes\/walk\/gait\.json$/}
const logo = fs.readFileSync(path.join(web, 'index.html'), 'utf8').match(/<!--logo-->([\s\S]*?)<!--\/logo-->/)[1], inside = f => `data:${{'.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2'}[path.extname(f)]};base64,${fs.readFileSync(f).toString('base64')}`
const FONT = {700: 'home/font/instrument-sans-bold.woff2', 500: 'home/font/instrument-sans-medium.woff2'}, shown = path.join(out, 'pictures')
const PAPERS = {DS3235: {DS3235: '', DS3225: 'ds3225'}, MG996R: {MG996R: ''}}, face = (servo, name) => `Start here${servo === name ? '' : ' for ' + servo}.html`      // the servos that take the parts of a dog, and where in DOG the papers for them lie
fs.rmSync(shown, {recursive: true, force: true}); fs.mkdirSync(shown, {recursive: true})
for (const name of Object.keys(DOGS)) {
  const whole = path.join(tmp, `robot-dog-${name}`), to = path.join(whole, CHANGES), zip = path.join(out, name + '.zip')
  // the same folder that `itwalks.py dog --servo` makes in a clone
  execFileSync(process.env.PYTHON || 'python3', [path.join(web, '../dog/project.py'), name, to, from], {stdio: 'inherit'})
  const beds = path.join(web, `home/model/beds-${name}.webp`), drawn = fs.existsSync(beds); if (drawn) fs.copyFileSync(beds, path.join(to, 'pictures/beds.webp')); else faults.push(`${name}: no picture of the print beds. node web/home/make/stills.mjs DOG beds`)
  // for everybody: on top lie only the page to start with, the parts and the program
  const read = f => fs.existsSync(path.join(to, f)) ? fs.readFileSync(path.join(to, f), 'utf8') : ''
  for (const [a, b] of [['print', 'print'], ['arduino', 'program']]) if (fs.existsSync(path.join(to, a))) fs.renameSync(path.join(to, a), path.join(whole, b))
  if (read('parts.md') && read('build.md')) for (const [servo, own] of Object.entries(PAPERS[name])) {
    const beside = Object.keys(PAPERS[name]).find(s => s !== servo), there = f => { const p = [path.join(from, own, 'pictures', f), path.join(to, 'pictures', f)].slice(own ? 0 : 1).find(p => fs.existsSync(p)); if (!p) { faults.push(`${servo}: the guide shows ${f}, which is not there`); return null } return p }
    // other: the page for the other servo. Paths as in the folder above, and the links as project.py writes them
    const text = (f, other) => (own ? fs.readFileSync(path.join(from, own, f), 'utf8') : read(f)).replace(/\]\(\S*DS3225\.html#/g, `](${other}#`).replace('](../parts.md)', `](${other}#list)`).replace('](../build.md)', `](${other}#guide)`).replace('](../mg996r/)', '](https://abdumutalipabay0.github.io/itwalks/dog/MG996R.zip)').replace(/(`|\]\()\.\.\/(print|arduino)\//g, '$1$2/')
    const o = other => ({name: servo, dog: name, logo, beds: drawn, parts: text('parts.md', other), guide: text('build.md', other)})
    fs.writeFileSync(path.join(whole, face(servo, name)), page({...o(beside && encodeURI(face(beside, name))), icon: inside(path.join(web, 'icon.svg')), font: w => inside(path.join(web, FONT[w])), picture: f => there(f) ? inside(there(f)) : f}))
    fs.writeFileSync(path.join(out, servo + '.html'), page({...o(beside + '.html'), icon: '../icon.svg', font: w => '../' + FONT[w], picture: f => { if (!there(f)) return f; const same = p => !fs.existsSync(p) || fs.readFileSync(p).equals(fs.readFileSync(there(f))), as = same(path.join(shown, f)) ? f : `${servo}-${f}`; fs.copyFileSync(there(f), path.join(shown, as)); return 'pictures/' + as }}).replace(/href="print\//g, `href="https://github.com/abdumutalipabay0/itwalks/blob/main/dog/${name === 'MG996R' ? 'mg996r/' : ''}print/`))      // the site has no print files beside its pages
  }
  for (const f of fs.readdirSync(to).filter(f => f.endsWith('.md'))) fs.writeFileSync(path.join(to, f), calm(read(f)).replace(/(`|\]\()print\//g, '$1../print/').replace(/(`|\]\()arduino\//g, '$1../program/'))
  for (const f of fs.readdirSync(to).filter(f => f.endsWith('.py'))) if (loud.test(read(f))) fs.writeFileSync(path.join(to, f), calm(read(f)))      // guide.py writes these papers again
  if (read('README.md')) fs.writeFileSync(path.join(to, 'README.md'), read('README.md').replace(/^(# .+)\n/, '$1\n\nThis folder is for changes. What `dog.py` writes, new parts too, lies in here afterwards.\n'))
  const files = fs.readdirSync(whole, {recursive: true}).map(String), text = f => fs.readFileSync(path.join(whole, f), 'utf8')
  for (const [what, r] of Object.entries(NEEDS)) if (!files.some(f => r.test(f))) faults.push(`${name}: ${what} is missing`)
  for (const f of files.filter(f => /\.(md|html|py|ino|h)$/.test(f) && !/itwalks_core/.test(f))) if (loud.test(text(f))) faults.push(`${name}: ${f} says it in the loud way: ${text(f).match(loud)[0]}`)
  for (const f of files.filter(f => /^for changes\/[^/]+\.md$/.test(f))) {
    for (const m of text(f).matchAll(/\{[A-Z]{3,}\}/g)) faults.push(`${name}: a gap in ${f}: ${m[0]}`)
    for (const [, a] of text(f).matchAll(/\]\((?!https?:|#|mailto:)([^)#\s]+)/g)) if (!fs.existsSync(path.join(to, decodeURI(a)))) faults.push(`${name}: ${f} points to ${a}, which is not there`)
  }
  const list = read('parts.md'); if (!list.includes(`${name} servo`)) faults.push(`${name}: parts.md does not name the servo`)
  if (name === 'MG996R' && /coreless|blue case/.test(list)) faults.push(`${name}: parts.md describes and prices the DS3235 instead`)
  const packed = fs.readdirSync(whole, {recursive: true}).map(f => path.join(path.basename(whole), String(f))).filter(f => fs.statSync(path.join(tmp, f)).isFile()).sort(); for (const f of packed) fs.utimesSync(path.join(tmp, f), DAY, DAY)
  fs.rmSync(zip, {force: true}); execFileSync('zip', ['-q', '-X', '-9', '-@', zip], {cwd: tmp, input: packed.join('\n') + '\n', env: {...process.env, TZ: 'UTC'}}); sums[name] = createHash('sha256').update(fs.readFileSync(zip)).digest('hex'); console.log(path.basename(zip), files.length, 'files', fs.statSync(zip).size, 'bytes')
}
if (faults.length) { fs.writeFileSync(mark, `Do not publish the front page yet. The downloads here are not whole:\n${faults.join('\n')}\nAfter that is mended: node web/home/make/zips.mjs DOG\n`); console.log(faults.join('\n')) } else fs.rmSync(mark, {force: true})
fs.writeFileSync(path.join(web, '../skills/itwalks/references/dog-downloads.json'), JSON.stringify(sums, null, 1) + '\n')
fs.rmSync(tmp, {recursive: true, force: true})
