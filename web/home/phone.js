/* What the phone shows: the pages that the robot opens on a phone (firmware/pages/), with their words, sizes and places, painted for the glass of the phone in the picture. The robot in it is drawn by draw.js, between the ground and this.  (MIT) */
export const PAGE = [390, 845], GLASS = [69.8, 151.24, 4.16]      // the page in its own pixels; the glass in mm: width, height, how far in front of the middle
export const SAYS = {what: ['What moved?', 'It swings again and again. Tap the leg.', 'Nothing', 'Two at once', 'Undo', 'Stop'], drive: ['Lie down', 'Stop', 'Servos off'], front: 'front'}
/** The stick: its middle, how far the knob goes. */
export const STICK = {x: 195, y: 641.8, r: 109.2, way: 67.7}
const INK = '#15171a', HOT = '#ff762a', TWO = 2 * Math.PI
/** A place on the page, in mm on the phone. */
export const onGlass = ([x, y], z = 0) => [(x / PAGE[0] - .5) * GLASS[0], (.5 - y / PAGE[1]) * GLASS[1], GLASS[2] + z]

/** root: where the logo stands as an <svg>. */
export function createPhone(root) {
  const logo = [...root.querySelectorAll('path')].filter(e => !e.closest('mask')).map(e => [e.getAttribute('d'), +/translate\((\d+)/.exec((e.getAttribute('transform') || e.parentNode.getAttribute('transform')))[1]])
  const c = document.createElement('canvas'), g = c.getContext('2d'); let told = ''
  const path = (d, fill, line, w) => { const p = typeof d === 'string' ? new Path2D(d) : d; if (fill) { g.fillStyle = fill; g.fill(p) } if (line) { g.strokeStyle = line; g.lineWidth = w; g.lineCap = g.lineJoin = 'round'; g.stroke(p) } }
  const pill = (x, y, w, h, r, fill) => { g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill() }, ring = (x, y, r, fill, line, w) => { g.beginPath(); g.arc(x, y, r, 0, TWO); if (fill) { g.fillStyle = fill; g.fill() } if (line) { g.strokeStyle = line; g.lineWidth = w; g.stroke() } }
  const say = (t, x, y, px, bold, color = INK, at = 'left', space = 0) => { g.font = `${bold ? 700 : 500} ${px}px "Instrument Sans",system-ui,sans-serif`; g.letterSpacing = space * px + 'px'; g.textAlign = at; g.fillStyle = color; g.fillText(t, x, y) }
  /** Paints a page, if it is another one than before. k: pixels for one of the page. -> the canvas, or null: nothing new */
  return {paint(s, k) {
    const w = Math.round(PAGE[0] * k), h = Math.round(PAGE[1] * k), key = JSON.stringify([s, w], (_, v) => typeof v === 'number' ? Math.round(v * 200) / 200 : v); if (key === told) return null
    told = key; if (c.width !== w || c.height !== h) { c.width = w; c.height = h }
    g.setTransform(w / PAGE[0], 0, 0, h / PAGE[1], 0, 0); g.clearRect(0, 0, ...PAGE)
    // the head, and the camera of the phone
    pill(147, 11, 96, 28, 14, '#030304')
    g.save(); g.translate(20, 26.5); g.scale(19 / 752, 19 / 752); g.translate(-55, 740); g.fillStyle = INK; for (const [d, x] of logo) { g.save(); g.translate(x, 0); g.fill(new Path2D(d)); if (x === 2398) { g.globalCompositeOperation = 'destination-out'; ring(452, -425, 38, '#000') } g.restore() } g.restore()
    g.beginPath(); g.roundRect(301, 29.5, 23, 13, 3.5); g.strokeStyle = INK; g.lineWidth = 2; g.stroke(); g.fillStyle = INK; g.fillRect(304, 32.5, 11, 7); g.fillRect(326, 33.5, 2, 5); for (const x of [351, 358, 365]) ring(x, 36, 2.2, INK)
    if (s.page === 'what') {
      for (let i = 0; i < 12; i++) pill(20 + i * 29.5, 80, 25.5, 5, 2.5, i < s.done ? HOT : i === s.done ? INK : '#15171a1f')
      const [title, text, ...row] = SAYS.what; say(title, 19, 125.5, 41.34, true, INK, 'left', -.024); say(text, 20, 158, 18)
      if (s.front) { path(s.front.shape, HOT); say(SAYS.front, s.front.x, s.front.y, 17, true, INK, 'center') }
      for (const {x, y, full, press = 0, rings = 0, big = 1} of s.dots) {
        if (rings > 0 && rings < 1) ring(x, y, 28 + 46 * rings, null, `rgba(255,118,42,${(.8 * (1 - rings)).toFixed(3)})`, 6)
        if (full > .5) ring(x, y, 11, '#ffffff80', '#15171a55', 4); else ring(x, y, 28 * big * (1 + .18 * press), press > 0 ? `rgba(255,${Math.round(255 - 60 * press)},${Math.round(255 - 110 * press)},.62)` : '#ffffff80', HOT, 6)
      }
      row.forEach((t, i) => { const x = [24.5, 122, 251, 326][i], w = [67, 100, 45, 40][i]; say(t, x, 815, 18); g.fillStyle = '#0003'; g.fillRect(x, 820, w, 2) })
    } else {
      const [lie, stop, off] = SAYS.drive, {x, y, r, way} = STICK; pill(263.2, 62, 106.8, 48, 14, '#fff'); say(lie, 316.6, 92, 18, true, INK, 'center', -.012)
      ring(x, y, r, '#ffffffb0', '#15171a12', 2); g.save(); g.translate(x - r, y - r); g.scale(r / 12, r / 12); path('M9.5 3.6L12 1.8l2.5 1.8M9.5 20.4l2.5 1.8 2.5-1.8M3.6 9.5L1.8 12l1.8 2.5M20.4 9.5l1.8 2.5-1.8 2.5', null, '#15171a59', .7); g.restore()
      for (const [q, d] of [[52.9, 'M20 12H5M11 5.5L4.5 12l6.5 6.5'], [337.1, 'M4 12h15M13 5.5l6.5 6.5-6.5 6.5']]) { ring(q, y, 30, '#fff'); g.save(); g.translate(q - 12, y - 12); path(d, null, INK, 2.6); g.restore() }
      const kx = x + s.stick[0] * way, ky = y - s.stick[1] * way; g.save(); g.shadowColor = '#15171a40'; g.shadowBlur = 18 * k; g.shadowOffsetY = 6 * k; ring(kx, ky, 41.5, HOT); g.restore()
      pill(20, 767, 214.7, 62, 14, INK); say(stop, 127.3, 805.5, 22, true, '#fff', 'center', -.012); pill(244.7, 767, 125.3, 62, 14, '#fff'); say(off, 307.3, 804, 18, true, INK, 'center', -.012)
    }
    // a touch, as a film of a screen shows it: a round shade that shrinks when it presses
    if (s.touch?.show > .01) { const {x, y, r, show, press} = s.touch; ring(x, y, r * (1.25 - .25 * show) * (1 - .24 * press), `rgba(21,23,26,${((.26 + .14 * press) * show).toFixed(3)})`, `rgba(255,255,255,${(.7 * show).toFixed(3)})`, 2.5) }
    return c
  }}
}
