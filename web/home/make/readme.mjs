/* node web/home/make/readme.mjs DOG : the numbers in the README of the project, and the row of small pictures in firmware/README.md, from the finished dog in DOG. all.mjs calls it.  (MIT) */
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {DOGS} from './dog.mjs'
import {inAll} from './sheets.mjs'
const top = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../..')

/** What the README says about the dog: the beginning of a line -> the line. */
export function lines(from) {
  const read = (dir, f) => fs.readFileSync(path.join(from, dir, f), 'utf8')
  const found = (what, m) => { if (!m) throw new Error(`the papers of the dog do not say ${what} any more`); return m[1] }
  const all = Object.values(DOGS).sort((a, b) => a.length - b.length).map(dir => ({
    ...inAll(read(dir, 'parts.md')), speed: Math.round(100 * JSON.parse(read(dir, 'walk/result.json')).speed), kg: found('how much it weighs', read(dir, 'README.md').match(/(\d\.\d) kg/))}))
  const row = (name, f) => [`| ${name} |`, `| ${name} | ${all.map(f).join(' | ')} |`]
  const bed = found('how large a print bed has to be', read('.', 'parts.md').match(/A bed of (\d+ x \d+) mm is enough/)), steps = read('.', 'build.md').match(/^## \d+\. /gm).length
  return Object.fromEntries([
    ['1. **Print', `1. **Print the parts.** The files are ready for a ${bed} mm printer and need no support. [Print files](dog/print)`],
    ['2. **Build', `2. **Build the dog.** The guide has ${steps} steps with pictures. [Guide](dog/build.md)`],
    row('Walks', d => `${d.speed} cm a second`), row('Weighs', d => `${d.kg} kg`), row('To buy', d => `about $${d.sum}, servos too`), row('Prints in', d => `${d.hours} hours`)])
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const from = path.resolve(process.argv[2] || 'dog'), f = path.join(top, 'README.md'), new_ = lines(from)
  let t = fs.readFileSync(f, 'utf8')
  for (const [start, line] of Object.entries(new_)) {
    const old = t.split('\n').find(l => l.startsWith(start)); if (!old) throw new Error('README.md has no line that begins with ' + start)
    t = t.replace(old, () => line)
  }
  fs.writeFileSync(f, t); fs.copyFileSync(path.join(from, 'pictures/way.webp'), path.join(top, 'assets/way.webp')); console.log('README.md', Object.values(new_).slice(2).join(' '))
}
