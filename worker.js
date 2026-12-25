// One helper of web/engine.js: loads MuJoCo once, then runs the walks it is sent and returns their numbers.
import {Runner, loadMujoco} from './engine.js'

let run, last                                 // `last`: everything is done in the order in which it came
const gone = new Set(), waiting = [], {port1, port2} = new MessageChannel()
port1.onmessage = () => waiting.shift()()
const breathe = () => new Promise(ok => { waiting.push(ok); port2.postMessage(0) })      // between two walks: maybe nobody wants the rest any more

const walks = async (m, send) => {
  try {
    const outs = []
    for (const w of m.walks) {
      if (outs.length) await breathe()
      if (gone.has(m.key)) break
      outs.push(run.walk(m.id, w))
    }
    send({type: 'done', key: m.key, outs}, outs.map(o => o.buffer))
  } catch (e) { send({type: 'failed', key: m.key, message: String(e?.message ?? e)}) }
  gone.delete(m.key)
}
const work = async (m, send) => {
  if (m.type === 'start') {
    last = loadMujoco(m.url, m.wasm).then(mj => { run = new Runner(mj) })
    try { await last; send({type: 'ready'}) } catch (e) { send({type: 'broken', message: String(e?.message ?? e)}) }
  } else if (m.type === 'drop') gone.add(m.key)
  else last = last.then(() => m.type === 'kit' ? run.add(m.id, m.kit) : walks(m, send))
}

// listen at once: what arrives before MuJoCo is there waits for it
if (typeof WorkerGlobalScope !== 'undefined') self.onmessage = e => work(e.data, (m, t) => self.postMessage(m, t || []))
else import('node:worker_threads').then(({parentPort: p}) => p.on('message', m => work(m, (x, t) => p.postMessage(x, t))))
