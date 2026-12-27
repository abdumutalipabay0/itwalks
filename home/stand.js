/* The dog of the front page on another page: the same shapes, colours and light, standing still. flash.html shows it, so that somebody who comes from the front page meets the same dog.  (MIT) */
import {CLAY, MODEL, PAINT, PALETTE, PARTS, SIZE, matrix, posed, tinted} from './dog.js'
import {createDraw, unpack} from './draw.js'
import {corners, meshOf, portrait, rest} from './stage.js'
import {clamp, look} from './math.js'

/** For a canvas that covers the page. -> {load(name), draw(name, room, warm), clear()}, or null: no 3D here. room: {x, y, w, h} in pixels of the page; warm: 0..1, how far its colours have risen from the feet */
export function createStand(canvas) {
  const draw = typeof DecompressionStream === 'undefined' ? null : createDraw(canvas); if (!draw) return null
  const coming = {}, dogs = {}
  const file = async f => { const r = await fetch(new URL(`model/${f}.bin.gz`, import.meta.url)); if (!r.ok) throw new Error('no ' + f); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() }
  const things = file('things').then(b => draw.load(MODEL.things, unpack(MODEL.things, b)))
  function load(name) {
    return coming[name] ||= Promise.all([things, file(name)]).then(([, b]) => {
      draw.load(MODEL.dogs[name], unpack(MODEL.dogs[name], b), name + '/')
      const S = SIZE[name], pose = rest(S), P = posed(pose.body, pose.joints, S, S, MODEL.dogs[name].places), high = PARTS.map(q => corners(P.get(q.id), meshOf(q, name)).reduce((s, c) => s + c[2] / 8, 0)), low = Math.min(...high), most = Math.max(...high)
      dogs[name] = PARTS.map((q, i) => ({mesh: q.servo ? name : q.mesh === 'battery' ? 'battery2' : name + '/' + q.mesh, m: matrix(P.get(q.id)), own: q.servo ? name : null, noShadow: !!q.way.inside, dim: q.way.dark ? .2 : 1, deep: q.way.deep, z: (high[i] - low) / (most - low)})).filter(q => !q.deep)
    })
  }
  function fit() { const d = draw.poor ? .6 : Math.min(Math.max(devicePixelRatio || 1, 1.5), 2), w = Math.round(canvas.clientWidth * d), h = Math.round(canvas.clientHeight * d); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h } return [canvas.clientWidth, canvas.clientHeight] }
  return {load,
    draw(name, room, warm = 1) {
      if (!dogs[name]) return false
      const [w, h] = fit(), c = portrait(room, name), near = Math.max(.08 * c.dist, c.dist - 3), far = Math.min(6 * c.dist, c.dist + 6)
      const items = dogs[name].map(q => { const k = clamp((warm * 1.25 - q.z) * 5); return {...q, pal: k < 1 ? tinted(CLAY, 1 - k, q.own) : q.own ? PAINT[q.own] : null} })
      draw.frame({view: look(c.eye, c.at), proj: new Float32Array([2 * c.S / w, 0, 0, 0, 0, 2 * c.S / h, 0, 0, 1 - 2 * c.cx / w, 2 * c.cy / h - 1, -(far + near) / (far - near), -1, 0, 0, -2 * far * near / (far - near), 0]), eye: c.eye, items, focus: [0, 0, .34], high: .22, light: c.light, az: c.az, palette: PALETTE, print: name}); return true
    },
    clear() { const {gl} = draw; gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT) }}
}
