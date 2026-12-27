/* The board on a USB cable, through Web Serial: short JSON messages, one in each line (firmware/PROTOCOL.md); and esptool-js, which puts the program on it.  (MIT) */
const sleep = ms => new Promise(ok => setTimeout(ok, ms))
export class Trouble extends Error { constructor(code, more) { super(code); this.code = code; this.more = more } }

export class Cable {
  constructor(port) { this.port = port; this.waits = new Map(); this.n = 0; this.open_ = false; this.said = [] }
  async open() {
    try { await this.port.open({baudRate: 115200, bufferSize: 16384}) } catch (e) { throw new Trouble(e.name === 'InvalidStateError' || e.name === 'NetworkError' ? 'busy' : 'lost', e) }
    this.open_ = true
    await this.port.setSignals?.({dataTerminalReady: true, requestToSend: true}).catch(() => {})      // both together: neither EN nor BOOT is pulled, and a board with a USB of its own knows that somebody listens
    this.reading = this.read()
  }
  async read() {
    let rest = ''; const text = new TextDecoder()
    try {
      while (this.open_ && this.port.readable) {
        this.reader = this.port.readable.getReader()
        try { for (;;) { const {value, done} = await this.reader.read(); if (done) return; const lines = (rest + text.decode(value, {stream: true})).split('\n'); rest = lines.pop().slice(-6000); for (const l of lines) this.line(l.trim()) } } finally { this.reader.releaseLock() }
      }
    } catch (e) { if (this.open_ && !this.port.readable) this.gone = true }
  }
  line(l) {
    if (l[0] !== '{') { if (l) { this.said.push(l); this.said.splice(0, this.said.length - 40) } return }      // the chip talks to itself when it starts
    let m; try { m = JSON.parse(l) } catch { return }
    if (m.re !== undefined) { this.waits.get(m.re)?.(m); this.waits.delete(m.re) }
  }
  /** One message. -> the answer, or null if none came in time. */
  async ask(m, wait = 2000) {
    if (this.gone || !this.port.writable) throw new Trouble('lost')
    const id = ++this.n, answer = new Promise(ok => { this.waits.set(id, ok); setTimeout(() => { this.waits.delete(id); ok(null) }, wait) }), w = this.port.writable.getWriter()
    try { await w.write(new TextEncoder().encode(JSON.stringify({id, ...m}) + '\n')) } catch (e) { throw new Trouble('lost', e) } finally { w.releaseLock() }
    return answer
  }
  /** Asks until somebody answers. -> what it says about itself, or null. */
  async hello(ms) { for (const end = performance.now() + ms; performance.now() < end;) { const a = await this.ask({do: 'hello'}, 500); if (a?.ok) return a } return null }
  /** The robot goes over. step(0..1). A board that starts again meanwhile, on a weak cable, gets it once more. */
  async put(text, step) {
    const raw = new TextEncoder().encode(text), size = raw.length, crc = crc32(raw)
    for (let turn = 0; turn < 6; turn++) {
      if (turn && !await this.hello(9000)) break
      const a = await this.ask({do: 'put', size, crc}, 4000); if (!a) continue; if (!a.ok) throw new Trouble('refused', a.say)
      for (let at = 0, bad = 0; at < text.length && bad < 3;) {
        const r = await this.ask({do: 'part', at, text: text.slice(at, at + (a.part || 1024))}, at + (a.part || 1024) < text.length ? 3000 : 15000)      // after the last one it reads the whole file
       
        if (r?.ok) { at = r.got; bad = 0; step(at / text.length); if (r.robot !== undefined) return r.robot; continue }
        if (r?.code === 'no_put') break
        if (r && !['bad_part', 'bad_message'].includes(r.code)) throw new Trouble('refused', r.say)
        bad++; if (r?.at !== undefined) at = r.at                      // it says from where to go on
      }
    }
    throw new Trouble('silent')
  }
  async close() { if (!this.open_) return; this.open_ = false; try { await this.reader?.cancel() } catch {} await this.reading; try { await this.port.close() } catch {} }
}
export function crc32(b) { let c = -1; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c >>> 1 ^ (c & 1 ? 0xEDB88320 : 0) } return (~c >>> 0).toString(16).padStart(8, '0') }

/** What of the program belongs on this chip. */
export async function parts(manifest, base, chip) {
  const b = manifest.builds.find(b => b.chipFamily === chip); if (!b) throw new Trouble('chip', chip)
  return Promise.all(b.parts.map(async p => { const r = await fetch(new URL(p.path, base)); if (!r.ok) throw new Trouble('offline'); return {address: p.offset, data: new Uint8Array(await r.arrayBuffer())} }))
}
/** Writes the program. on: {boot(): it does not answer, somebody has to hold a button; found(chip); step(0..1)}. Wires and zero of a robot that is on it already stay. */
export async function flash(port, manifest, base, on) {
  const {ESPLoader, Transport} = await import('./esptool.js'), quiet = {clean() {}, write() {}, writeLine() {}}, gone = e => port.connected === false || /lost|disconnected/i.test(e.message)
  let care = 0                                          // 0: fast. 1: at the pace that every cable can. 2: without the little helper that makes it fast, only with the boot program that is in every chip
  for (let tries = 0, asked = 0; ;) {
    const transport = new Transport(port, false), loader = new ESPLoader({transport, baudrate: care ? 115200 : 460800, romBaudrate: 115200, terminal: quiet}); let chip = null
    if (care > 1) loader.runStub = async () => { loader.FLASH_WRITE_SIZE = 0x400; await loader.checkCommand('attach the flash', loader.ESP_SPI_ATTACH, new Uint8Array(8)) }
    try {
      await loader.main()
      chip = loader.chip.CHIP_NAME; on.found(chip)
      const files = await parts(manifest, base, chip), all = files.reduce((s, f) => s + f.data.length, 0), size = await loader.detectFlashSize().catch(() => '')
      if (/^(\d+KB|[12]MB)$/.test(size || '')) throw new Trouble('small', size)
      const before = files.map((_, i) => files.slice(0, i).reduce((s, f) => s + f.data.length, 0))
      await loader.writeFlash({fileArray: files, flashMode: 'keep', flashFreq: 'keep', flashSize: 'keep', eraseAll: false, compress: true, reportProgress: (i, done, of) => on.step((before[i] + files[i].data.length * (of ? done / of : 1)) / all)})
      return await loader.after('hard_reset')
    } catch (e) {
      if (e instanceof Trouble) throw e
      if (gone(e)) throw new Trouble('lost', e)
      if (/already open|Failed to open/i.test(e.message)) throw new Trouble('busy', e)
      if (/^Unexpected/.test(e.name)) throw new Trouble('chip', '')
      if (chip) { care = Math.min(2, care + 1); if (++tries > 3) throw new Trouble('write', e) }           // it wrote, and something came in wrong: once more, with more care
      else if (loader.chip && care < 2) care = 2                                                           // it answered, but the helper did not start
      else { if (++asked > 12) throw new Trouble('boot', e); on.boot() }
    } finally { await transport.disconnect().catch(() => {}) }
  }
}
/** After a restart. A board with a USB of its own goes away for a moment and comes back as another port. -> the open cable, or null: somebody has to choose it again. */
export async function again(port, ms = 14000) {
  const {usbVendorId: v} = port.getInfo?.() || {}
  for (const end = performance.now() + ms; performance.now() < end; await sleep(300)) {
    const known = navigator.serial ? await navigator.serial.getPorts() : [], all = [port, ...known.filter(p => p !== port && p.getInfo().usbVendorId === v)]
    for (const p of all) { const c = new Cable(p); try { await c.open() } catch { continue } if (await c.hello(3500).catch(() => null)) return c; await c.close() }
  }
  return null
}
/** The program as one file for address 0, for somebody who flashes by hand. */
export async function whole(manifest, base, chip) { const f = await parts(manifest, base, chip), end = Math.max(...f.map(p => p.address + p.data.length)), all = new Uint8Array(end).fill(255); for (const p of f) all.set(p.data, p.address); return all }
