/* From the strokes on the sheet to a creature with a body: asks the sculptor (sculptor.js), who works on a processor
   core of his
   own, and brings what he made to the renderer.  (MIT) */
import {even} from './link.js'
import {createPuppet, faces} from './puppet.js'

export function createWorkshop({clay, touch}) {
  const me = {}
  const waits = new Map()
  const FINE = touch ? .0068 : .0056
  const CROWD = touch ? .0115 : .0092
  let worker = null
  let asked = 0
  let ahead = null
  const begin = () => {
    worker = new Worker(new URL('./sculptor.js', import.meta.url), {type: 'module'})
    worker.onmessage = ({data}) => {
      waits.get(data.id)?.(data)
      waits.delete(data.id)
    }
    // what goes wrong with a drawing is an answer of the sculptor. This here means that he did not even come
    worker.onerror = e => {
      for (const tell of waits.values()) tell({ok: false, why: 'load', error: e.message})
      waits.clear()
      worker.terminate()
      worker = ahead = null
    }
  }
  /** strokes: on the grid of a link. -> what make() of sculptor.js gives; fine, crowd: the sizes of the cells, 0 =
      without. */
  me.knead = (strokes, {fine = FINE, crowd = CROWD} = {}) => new Promise(ok => {
    if (!worker) begin()
    waits.set(++asked, ok)
    worker.postMessage({id: asked, strokes, fine, crowd})
  })
  /** The strokes of the sheet on the grid of a link, and where that grid lies on the sheet. */
  me.grid = list => {
    const all = list.flatMap(s => s.pts)
    const xs = all.map(p => p[0])
    const ys = all.map(p => p[1])
    const x0 = Math.min(...xs)
    const y0 = Math.max(...ys)
    const D = Math.max(Math.max(...xs) - x0, y0 - Math.min(...ys)) || 1
    return {
      strokes: even(list.map(s => ({points: s.pts.map(([x, y]) => [x, -y]), color: s.color}))), frame: {x0, y0, D}
    }
  }
  /** What lies on the sheet, as a creature. Already made while somebody still thinks about what to draw next. */
  me.prepare = list => {
    const g = me.grid(list)
    const key = JSON.stringify(g.strokes)
    if (ahead?.key !== key) ahead = {key, made: me.knead(g.strokes).then(m => ({...m, ...g}))}
    return ahead.made
  }
  /** Its skin under this name, and a puppet that wears it. */
  me.dressUp = (made, name) => {
    clay.mesh(name, made.fine)
    clay.paint(name, faces(made.rig.paint))
    return createPuppet(made.rig, {mesh: name, paint: name, seed: .7})
  }
  return me
}
