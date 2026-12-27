/* node web/home/make/all.mjs DOG [papers] : everything on the site that comes from the finished dog in DOG (the folder with dog.py), in the right order; it stops at the first thing that is wrong.
     without a word more   the model, all pictures, the downloads, what the calculator knows about the dog, its pictures: about ten minutes
     papers                only parts.md, build.md, pictures/, print/ or arduino/ have changed: price, sheets, print beds, downloads, the numbers in the README: one minute
   Needs PYTHON with numpy and manifold3d, ITWALKS_MUJOCO, Chrome, cwebp. Afterwards the tests: node --test web/test/front.test.mjs web/test/calculator.test.mjs web/lab.test.mjs  (MIT) */
import {spawnSync} from 'node:child_process'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
const here = path.dirname(fileURLToPath(import.meta.url)), [from, how = 'all'] = process.argv.slice(2); if (!from || !['all', 'papers'].includes(how)) { console.log('node web/home/make/all.mjs DOG [papers]'); process.exit(1) }
const dog = path.resolve(from), run = (file, ...a) => { console.log('\n> ' + [file, ...a].join(' ')); const r = spawnSync(process.execPath, [path.join(here, file), ...a], {stdio: 'inherit'}); if (r.status) process.exit(r.status || 1) }
run('build.mjs', dog)
for (const what of how === 'papers' ? ['prints', 'beds', 'flat'] : ['servos', 'prints', 'beds', 'hero', 'flat', 'card']) run('stills.mjs', dog, what)
run('zips.mjs', dog)
run('readme.mjs', dog)
if (how === 'all') { run('../../make_answers.mjs'); run('../../make_pictures.mjs') }
