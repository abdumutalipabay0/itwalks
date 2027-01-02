// The one who makes clay out of strokes, on a processor core of its own, so that the pen never has to wait.  (MIT)
import {shape} from './shape.js'
import {model} from './rig.js'
import {sculpt} from './sculpt.js'

/** strokes on the grid of a link -> everything the page needs to show that creature and to let it learn. */
export function make({strokes, fine = .0056, crowd = .0092}) {
  const c = shape(strokes)
  if (!c.ok) return {ok: false, why: c.why, kinds: c.kinds}
  const {parts, rig} = model(c.form)
  const a = c.paper.back([0, 0])
  const b = c.paper.back([c.form.scale, 0])
  return {
    ok: true, robot: c.robot, facts: c.facts, stand: {pos: c.stand.xpos, quat: c.stand.xquat}, color: c.form.color,
    faces: c.paper.faces, paper: {at: a, along: [b[0] - a[0], b[1] - a[1]]}, rig, fine: sculpt(parts, {h: fine}),
    crowd: crowd ? sculpt(parts, {h: crowd}) : null
  }
}
if (typeof WorkerGlobalScope !== 'undefined') {
  self.onmessage = ({data}) => {
    let o
    try { o = make(data) } catch (e) { o = {ok: false, why: 'muddle', error: String(e?.stack || e)} }
    self.postMessage(
      {id: data.id, ...o},
      o.ok ? [o.fine, o.crowd].filter(Boolean).flatMap(m => [m.verts.buffer, m.index.buffer]) : []
    )
  }
}
