/* MuJoCo, DeepMind's own browser build, from jsDelivr; both files are compared by SHA-256 before anything in them runs. Same version and sums as web/engine.js.  (MIT) */
const AT = 'https://cdn.jsdelivr.net/npm/@mujoco/mujoco@4.2.0/', SHA = {'mujoco.js': 'FWisJBLkEaBaD3adzO/X3q1L+vUDRr0E1lSWWp1NqhQ=', 'mujoco.wasm': 'Zpt5eNrLW5WOncrPX9S4mZNTgSIXneyBjb7or9Q29Eo='}
const get = async name => {
  const r = await fetch(AT + name, {integrity: 'sha256-' + SHA[name], credentials: 'omit', priority: 'low'})
  if (!r.ok) throw new Error('no MuJoCo: ' + r.status)
  return r.arrayBuffer()
}
export async function mujoco() {
  const [js, wasm] = await Promise.all([get('mujoco.js'), get('mujoco.wasm').then(b => WebAssembly.compile(b))])
  const url = URL.createObjectURL(new Blob([js], {type: 'text/javascript'})), load = (await import(url)).default
  URL.revokeObjectURL(url)
  return new Promise((ok, no) => load({print() {}, printErr() {}, instantiateWasm(imports, done) { WebAssembly.instantiate(wasm, imports).then(i => done(i, wasm), no); return {} }}).then(ok, no))
}
