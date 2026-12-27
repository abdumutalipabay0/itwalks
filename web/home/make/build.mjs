/* node web/home/make/build.mjs DOG : model/ from the finished dog in DOG (the folder with dog.py, robot.xml, walk/ and mg996r/).
     model/dog.js       names, sizes and places of everything       model/things.bin.gz, model/<servo>.bin.gz   the meshes, packed: 16 bytes a corner: position 3 x int16, normal 3 x int8, material uint8, a place in the print 2 x uint16, 2 spare
     model/<servo>.json the physics: the robot.xml and the gait.json that lie in the download, without the pictures in them
   PYTHON: one that has numpy and manifold3d. ITWALKS_MUJOCO: the unpacked @mujoco/mujoco package, for the film of the steps.  (MIT) */
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath, pathToFileURL} from 'node:url'
import zlib from 'node:zlib'
import {DOGS, MAT, PRINT, servo, things} from './dog.mjs'
import {Part, move, turn} from './mesh.mjs'
import {cost} from './sheets.mjs'
const here = path.dirname(fileURLToPath(import.meta.url)), out = path.join(here, '../model'), from = path.resolve(process.argv[2] || '.'), python = process.env.PYTHON || 'python3', tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dog-'))

/** The same mesh in a better order: each triangle beside the one before, corners numbered as they come. So the numbers that follow each other are close, and pack small. */
function inOrder(m) {
  const T = m.t.length / 3, at = m.v.map(() => []), done = new Uint8Array(T), id = new Int32Array(m.v.length).fill(-1), v = [], t = [], near = new Map(), key = i => m.v[i].slice(0, 3).join(); m.t.forEach((i, k) => at[i].push(k / 3 | 0))
  m.v.forEach((_, i) => { const k = key(i); near.has(k) ? near.get(k).push(i) : near.set(k, [i]) })
  let from = 0, last = null; const free = L => L.find(f => !done[f])
  for (let n = 0; n < T; n++) {
    let f = last === null ? undefined : [2, 1, 0].reduce((g, k) => g ?? free(at[last[k]].filter(q => [0, 1, 2].filter(j => last.includes(m.t[3 * q + j])).length > 1)), undefined)
    f ??= last === null ? undefined : [2, 1, 0].reduce((g, k) => g ?? free(at[last[k]]), undefined); f ??= last === null ? undefined : [2, 1, 0].reduce((g, k) => g ?? near.get(key(last[k])).reduce((h, i) => h ?? free(at[i]), undefined), undefined)
    if (f === undefined) { while (done[from]) from++; f = from }
    done[f] = 1; last = [m.t[3 * f], m.t[3 * f + 1], m.t[3 * f + 2]]; const s = last.findIndex(i => id[i] < 0), turn = s < 0 ? 0 : [0, 1, 2].findIndex(r => id[last[r]] >= 0 && id[last[(r + 2) % 3]] < 0); if (turn > 0) last = [last[turn], last[(turn + 1) % 3], last[(turn + 2) % 3]]
    for (const i of last) { if (id[i] < 0) { id[i] = v.length; v.push(m.v[i]) } t.push(id[i]) }
  }
  return {v, t}
}
function pack(name, all) {
  const list = {}, V = [], T = []; let nv = 0, nt = 0
  for (const [n, whole] of Object.entries(all)) {
    const m = inOrder(whole), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const v of m.v) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], v[i]); hi[i] = Math.max(hi[i], v[i]) }
    const most = Math.max(...lo.map(Math.abs), ...hi.map(Math.abs)), k = most < 4 ? 32000 : Math.min(16, 32700 / most), b = Buffer.alloc(m.v.length * 16)
    m.v.forEach((v, i) => { const o = i * 16; for (let j = 0; j < 3; j++) b.writeInt16LE(Math.round(v[j] * k), o + 2 * j); for (let j = 0; j < 3; j++) b.writeInt8(Math.round(v[3 + j] * 127), o + 8 + j); b.writeUInt8(v[6], o + 11); for (let j = 0; j < 2; j++) b.writeUInt16LE(Math.round(Math.min(1, Math.max(0, v[7 + j])) * 65535), o + 12 + 2 * j) })
    if (m.v.length > 65535) throw new Error(n + ' is too big')
    const t = Buffer.from(new Uint16Array(m.t).buffer); list[n] = {v: [nv, m.v.length], t: [nt, m.t.length], k: +(1 / k).toPrecision(8), lo: lo.map(x => +x.toFixed(1)), hi: hi.map(x => +x.toFixed(1))}
    V.push(b); T.push(t); nv += m.v.length; nt += m.t.length
  }
  // sorted so that it packs well: every number as the difference to the one before, high and low bytes apart. unpack() in draw.js turns it back
  const bin = Buffer.concat([...V, ...T]), p = Buffer.alloc(bin.length); let w = 0
  const wide = (at, step, n) => { let last = 0; const lo = w, hi = w + n; for (let i = 0; i < n; i++) { const v = bin.readUInt16LE(at + i * step), d = v - last & 65535, z = (d << 1 ^ (d & 32768 ? 65535 : 0)) & 65535; last = v; p[lo + i] = z & 255; p[hi + i] = z >> 8 } w += 2 * n }
  for (const o of [0, 2, 4, 12, 14]) wide(o, 16, nv)
  for (const o of [8, 9, 10, 11]) { let last = 0; for (let i = 0; i < nv; i++) { const v = bin[o + 16 * i]; p[w++] = v - last & 255; last = v } }
  // a corner is told by how long ago it was new: 0 is the next new one
  { const lo = w, hi = w + nt; for (const {t: [a, n]} of Object.values(list)) for (let i = a, most = 0; i < a + n; i++) { const v = bin.readUInt16LE(nv * 16 + 2 * i), d = most - v; if (!d) most++; p[lo + i] = d & 255; p[hi + i] = d >> 8 } w += 2 * nt }
  const z = zlib.gzipSync(p.subarray(0, w), {level: 9}); fs.writeFileSync(path.join(out, name + '.bin.gz'), z); console.log(name, nv, 'corners', nt / 3, 'triangles', z.length, 'bytes packed')
  return {verts: nv, index: nt, meshes: list}
}
/** What the page plays: the very robot.xml and gait.json of the walk, minus what only a viewer needs. */
function physics(name, dir) {
  const x = fs.readFileSync(path.join(dir, 'walk/robot.xml'), 'utf8'), g = JSON.parse(fs.readFileSync(path.join(dir, 'walk/gait.json'), 'utf8')), r = a => typeof a === 'number' ? +a.toPrecision(5) : a.map(r)
  const xml = x.replace(/<!--[\s\S]*?-->/g, '').replace(/<(visual|asset|sensor|keyframe)>[\s\S]*?<\/\1>/g, '').replace(/<(size|light|site)\b[^>]*>/g, '').replace(/<geom[^>]*type="mesh"[^>]*>/g, '').replace(/<geom[^>]*contype="0" conaffinity="0"[^>]*>/g, '').replace(/ (material|rgba|group)="[^"]*"/g, '').replace(/\s*\n\s*/g, '\n').trim()
  if (/<mesh|mesh=/.test(xml) || !g.drive?.waves) throw new Error(name + ': another robot.xml or gait.json than this file knows')
  const load = fs.readFileSync(path.join(dir, 'robot.xml'), 'utf8').match(/, ([\d.]+) g payload on top/); if (!load) throw new Error(name + ': robot.xml does not say what it carries')
  const out_ = {xml, load: load[1] / 1000, home: x.match(/key name="home" qpos="([^"]+)"/)[1].split(' ').map(Number), joints: [...xml.matchAll(/<general name="(\w+)"/g)].map(m => m[1]), freq: r(g.freq), waves: ['off', 'sin', 'cos', 'sin2', 'cos2'].map(k => r(g[k])), steer: r(g.drive.waves), fb: g.fb.flat().some(Boolean) ? r(g.fb) : null, can: r([g.drive.back, g.drive.side, g.drive.turn]), speed: r([JSON.parse(fs.readFileSync(path.join(dir, 'walk/result.json'), 'utf8')).speed, g.drive.back_speed, g.drive.side_speed, g.drive.turn_rate])}
  fs.writeFileSync(path.join(out, name + '.json'), JSON.stringify(out_)); console.log(name, 'walks', out_.speed.join(' ')); return out_.home
}
const list = {}, shared = things(), dogs = {}
for (const [name, dir] of Object.entries(DOGS)) {
  const f = path.join(tmp, name + '.json'); console.log(execFileSync(python, ['-B', path.join(here, 'real.py'), from, f, name], {encoding: 'utf8'}).split('{')[0].trim())
  const r = JSON.parse(fs.readFileSync(f, 'utf8')), S = r.size, all = {}
  for (const [n, L] of Object.entries(r.meshes)) {
    const p = new Part(), straight = /^(thigh|bearings|cover|heel|strip)/.test(n) ? -S.lean : /^(shin|ringKnee|foot)/.test(n) ? -S.shank : 0      // a leg is packed hanging straight down, so that it can also lie straight
    for (const {mat, p: P, t} of L) p.add(straight ? turn({p: P, t}, 'y', straight) : {p: P, t}, MAT[mat]); all[n] = p
  }
  if (!shared.bearings) shared.bearings = r.meshes.bearing.concat(r.meshes.bearing2).reduce((p, {p: P, t}, i) => { for (let k = 0; k < (i ? 4 : 8); k++) p.add(move({p: P, t}, i ? k * 30 - 45 : k * 17.1 - 60, i ? 14 : -10), MAT.steel); return p }, new Part())
  for (const n of ['battery', 'bearing', 'bearing2']) delete all[n]; shared[name] = servo(name, S.case)
  const home = physics(name, path.join(from, dir)); Object.assign(S, {stand: +(home[2] * 1000).toFixed(2), home: home.slice(7)})      // how it stands before its first step
  dogs[name] = {cost: cost(fs.readFileSync(path.join(from, dir, 'parts.md'), 'utf8')), size: S, places: r.places, ...pack(name, all)}
}
Object.assign(list, pack('things', shared))
fs.writeFileSync(path.join(out, 'dog.js'), `// written by make/build.mjs\nexport const MODEL = ${JSON.stringify({mat: MAT, print: PRINT, things: list, dogs})}\n`)
// the page says the price in words before any script runs
const page = path.join(here, '../../index.html'); fs.writeFileSync(page, fs.readFileSync(page, 'utf8').replace(/(<p id="cost">)[^<]*/, `$1${dogs.DS3235.cost}`))
fs.rmSync(tmp, {recursive: true, force: true})

// one round of steps, walking, turning left and right, as the physics plays them: what the page shows until its own physics has come
const {Body} = await import('../walk.js'), mj = await (await import(pathToFileURL(process.env.ITWALKS_MUJOCO + '/mujoco.js').href)).default({print() {}, printErr() {}}), N = 32
for (const name of Object.keys(DOGS)) {
  const f = path.join(out, name + '.json'), data = JSON.parse(fs.readFileSync(f, 'utf8')); data.clips = {}
  for (const [k, w] of Object.entries({walk: [1, 0, 0, 1], left: [0, 0, 1, 1], right: [0, 0, -1, 1]})) {
    const b = new Body(mj, name, data), round = 1 / data.freq, sum = Array.from({length: N}, () => Array(18).fill(0)), n = Array(N).fill(0); b.run(.05, () => [0, 0, 0, 0]); for (let i = 0; i < 200; i++) b.run(.02, () => w)
    const rounds = 6, y0 = b.yaw; let turned = 0, last = y0
    for (let t = 0; t < rounds * round; t += .02) {
      b.run(.02, () => w); const q = b.pose.q, yaw = b.yaw, c = Math.cos(yaw), s = Math.sin(yaw), i = Math.floor((b.program.t * data.freq % 1) * N) % N, d = ((yaw - last + 9.42478) % 6.28319) - 3.14159; turned += d; last = yaw
      const row = [...b.joints, b.pose.p[2], Math.atan2(2 * (q[0] * q[1] + q[2] * q[3]), 1 - 2 * (q[1] ** 2 + q[2] ** 2)), Math.asin(2 * (q[0] * q[2] - q[3] * q[1])), c * b.v[0] + s * b.v[1], c * b.v[1] - s * b.v[0], 0]; row.forEach((x, j) => { sum[i][j] += x }); n[i]++
    }
    const full = sum.map((r, i) => n[i] ? r.map(x => x / n[i]) : null); for (let i = 0; i < N; i++) if (!full[i]) { let a = i, z = i; while (!full[(a + N) % N]) a--; while (!full[z % N]) z++; full[i] = full[(a + N) % N].map((x, j) => x + (full[z % N][j] - x) * (i - a) / (z - a)) }
    for (const r of full) r[17] = turned / (rounds * round); data.clips[k] = full.map(r => r.map(x => +x.toFixed(4))); b.free()
  }
  fs.writeFileSync(f, JSON.stringify(data)); console.log(name, fs.statSync(f).size, 'bytes with its film')
}
