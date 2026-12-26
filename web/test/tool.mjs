/* The Python tool as text, for the tests that compare the page with it: itwalks.py and all its parts. make_reference.py makes the same SHA-256 of them.  (MIT) */
import {createHash} from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

const SCRIPTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../skills/itwalks/scripts'), CORE = path.join(SCRIPTS, 'itwalks_core')
const files = [path.join(SCRIPTS, 'itwalks.py'), ...fs.readdirSync(CORE).filter(f => f.endsWith('.py')).sort().map(f => path.join(CORE, f))].map(f => fs.readFileSync(f))

export const TEXT = files.map(f => f.toString('utf8')).join('\n'), SHA = createHash('sha256').update(Buffer.concat(files)).digest('hex')
