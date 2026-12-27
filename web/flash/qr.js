/* A QR code for a short text: up to 106 letters, versions 1 to 6, error correction M. qr(text) -> rows of true (dark) and false; qrPath -> the d of an SVG path, one unit a square.  (MIT) */
const DATA = [16, 28, 44, 64, 86, 108], EC = [10, 16, 26, 18, 24, 16], BLOCKS = [1, 1, 1, 2, 2, 4]
const EXP = [], LOG = []; for (let i = 0, x = 1; i < 255; i++) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d }
const mul = (a, b) => a && b ? EXP[LOG[a] + LOG[b]] : 0
/** What is left when the letters are divided by the generator: the correction. */
function rest(data, n) { let g = [1]; for (let i = 0; i < n; i++) { const o = [...g, 0]; g.forEach((v, k) => { o[k + 1] ^= mul(v, EXP[i]) }); g = o } const r = [...data, ...Array(n).fill(0)]; for (let i = 0; i < data.length; i++) { const f = r[i]; if (f) g.forEach((v, k) => { r[i + k] ^= mul(v, f) }) } return r.slice(data.length) }
const MASKS = [(r, c) => (r + c) % 2, r => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => (r >> 1) + Math.floor(c / 3) & 1, (r, c) => r * c % 2 + r * c % 3, (r, c) => (r * c % 2 + r * c % 3) % 2, (r, c) => ((r + c) % 2 + r * c % 3) % 2]
export function qr(text) {
  const raw = [...new TextEncoder().encode(text)], v = DATA.findIndex(n => raw.length + 2 <= n); if (v < 0) return null
  const bits = [], put = (x, n) => { for (let i = n - 1; i >= 0; i--) bits.push(x >> i & 1) }
  put(4, 4); put(raw.length, 8); raw.forEach(b => put(b, 8)); put(0, Math.min(4, DATA[v] * 8 - bits.length)); while (bits.length % 8) bits.push(0)
  const bytes = []; for (let i = 0; i < bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8).join(''), 2)); for (let k = 0; bytes.length < DATA[v]; k ^= 1) bytes.push(k ? 17 : 236)
  // long texts lie in several blocks, and their letters take turns
  const n = BLOCKS[v], size = DATA[v] / n, D = Array.from({length: n}, (_, i) => bytes.slice(i * size, i * size + size)), E = D.map(d => rest(d, EC[v])), out = []
  for (let i = 0; i < size; i++) for (const d of D) out.push(d[i]); for (let i = 0; i < EC[v]; i++) for (const e of E) out.push(e[i])
  const N = 21 + 4 * v, M = Array.from({length: N}, () => Array(N).fill(null)), set = (r, c, x) => { if (r >= 0 && c >= 0 && r < N && c < N) M[r][c] = !!x }
  for (const [r, c] of [[0, 0], [0, N - 7], [N - 7, 0]]) for (let i = -1; i < 8; i++) for (let k = -1; k < 8; k++) { const d = Math.max(Math.abs(i - 3), Math.abs(k - 3)); set(r + i, c + k, d !== 2 && d < 4) }
  for (let i = 8; i < N - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0) }
  if (v) for (let i = -2; i < 3; i++) for (let k = -2; k < 3; k++) set(N - 7 + i, N - 7 + k, Math.max(Math.abs(i), Math.abs(k)) !== 1)
  set(N - 8, 8, 1)
  const format = m => { let x = m << 10; for (let i = 14; i > 9; i--) if (x >> i & 1) x ^= 0x537 << i - 10; const f = (m << 10 | x) ^ 0x5412, bit = i => f >> i & 1; for (let i = 0; i < 6; i++) { set(i, 8, bit(i)); set(8, 5 - i, bit(9 + i)) } set(7, 8, bit(6)); set(8, 8, bit(7)); set(8, 7, bit(8)); for (let i = 0; i < 8; i++) set(8, N - 1 - i, bit(i)); for (let i = 8; i < 15; i++) set(N - 15 + i, 8, bit(i)) }      // level M is 00
  format(0)
  const free = []; let up = true
  for (let c = N - 1; c > 0; c -= 2, up = !up) { if (c === 6) c--; for (let k = 0; k < N; k++) for (const x of [c, c - 1]) { const r = up ? N - 1 - k : k; if (M[r][x] === null) free.push([r, x]) } }
  const code = out.flatMap(b => [7, 6, 5, 4, 3, 2, 1, 0].map(i => b >> i & 1)); let best = null
  for (let m = 0; m < 8; m++) {
    free.forEach(([r, c], i) => { M[r][c] = !!((code[i] || 0) ^ (MASKS[m](r, c) ? 0 : 1)) }); format(m)
    let bad = 0, dark = 0
    for (const get of [(r, c) => M[r][c], (r, c) => M[c][r]]) for (let r = 0; r < N; r++) { let run = 0, was = null, line = ''; for (let c = 0; c < N; c++) { const x = get(r, c); line += +x; if (x === was) { run++; bad += run === 5 ? 3 : run > 5 ? 1 : 0 } else { was = x; run = 1 } } for (let i = 0; i + 11 <= N; i++) if (/^(10111010000|00001011101)$/.test(line.slice(i, i + 11))) bad += 40 }
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) { dark += M[r][c]; if (r && c && M[r][c] === M[r - 1][c] && M[r][c] === M[r][c - 1] && M[r][c] === M[r - 1][c - 1]) bad += 3 }
    bad += 10 * Math.floor(Math.abs(dark * 20 / N / N - 10))
    if (!best || bad < best.bad) best = {bad, M: M.map(r => r.slice())}
  }
  return best.M
}
export const qrPath = M => M.map((r, y) => { let s = ''; for (let x = 0; x < r.length; x++) if (r[x]) { let w = 1; while (r[x + w]) w++; s += `M${x} ${y}h${w}v1h-${w}z`; x += w } return s }).join('')
/** What a phone reads to join a WiFi. */
export const wifi = (name, password) => { const q = s => s.replace(/([\\;,:"])/g, '\\$1'); return `WIFI:T:WPA;S:${q(name)};P:${q(password)};;` }
