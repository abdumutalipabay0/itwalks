// One helper of web/engine.js: loads MuJoCo once, then runs the walks it is sent and returns their numbers.
import {Runner, loadMujoco} from './engine.js'

let ready
const work = async (m, send) => {
  if (m.type === 'start') {
    ready = loadMujoco(m.url, m.wasm).then(mj => new Runner(mj))
    try { await ready; send({type: 'ready'}) } catch (e) { send({type: 'broken', message: String(e?.message ?? e)}) }
    return
  }
  const run = await ready
  if (m.type === 'kit') return run.add(m.id, m.kit)
  try {
    const outs = m.walks.map(w => run.walk(m.id, w))
    send({type: 'done', key: m.key, outs}, outs.map(o => o.buffer))
  } catch (e) { send({type: 'failed', key: m.key, message: String(e?.message ?? e)}) }
}

// listen at once: what arrives before MuJoCo is there waits for `ready`
if (typeof WorkerGlobalScope !== 'undefined') self.onmessage = e => work(e.data, (m, t) => self.postMessage(m, t || []))
else import('node:worker_threads').then(({parentPort: p}) => p.on('message', m => work(m, (x, t) => p.postMessage(x, t))))
