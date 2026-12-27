/* Hands on a robot that walks: arrow keys and WASD, the pad of arrows, the ball, the rubber band. The calculator and the page of one robot share it; the elements have the same names in both.  (MIT) */
const KEYS = {ArrowUp: 'f', KeyW: 'f', ArrowDown: 'b', KeyS: 'b', ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', KeyQ: 'sl', KeyE: 'sr'}
/** drive(): the robot of drive.js on the stage, or null. -> {pad(state), band()} */
export function controls(drive) {
  const $ = id => document.getElementById(id), pad = $('pad'), own = e => drive() && !e.ctrlKey && !e.metaKey && !e.altKey && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)
  $('ball').onclick = () => drive()?.throwBall(); $('go').onclick = () => drive()?.go()
  $('drive').addEventListener('click', e => { if (e.detail) document.activeElement?.blur() })      // after a mouse click the space bar belongs to the robot again
  addEventListener('keydown', e => {
    if (!own(e)) return
    if (e.code === 'Space') { if (/^(BUTTON|A)$/.test(e.target.tagName)) return; e.preventDefault(); if (!e.repeat) drive().go() } else if (KEYS[e.code]) { e.preventDefault(); if (!e.repeat) drive().press(e.code, KEYS[e.code]) }
  })
  addEventListener('keyup', e => { if (KEYS[e.code]) drive()?.press(e.code, null) })
  addEventListener('blur', () => drive()?.release()); document.addEventListener('visibilitychange', () => { if (document.hidden) drive()?.release() })
  // the pad: hold, slide from arrow to arrow, use two thumbs
  const over = e => { const b = document.elementFromPoint(e.clientX, e.clientY)?.closest('#pad button'); drive()?.press('p' + e.pointerId, b && !b.disabled ? b.dataset.go : null) }
  pad.onpointerdown = e => { e.preventDefault(); pad.setPointerCapture(e.pointerId); const b = e.target.closest('button'); if (b?.disabled) drive()?.press('x', b.dataset.go); over(e) }
  pad.onpointermove = e => { if (pad.hasPointerCapture(e.pointerId)) over(e) }
  pad.onpointerup = pad.onpointercancel = pad.onlostpointercapture = e => drive()?.press('p' + e.pointerId, null)
  pad.oncontextmenu = e => e.preventDefault()
  for (const b of pad.children) {
    b.onkeydown = e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (!e.repeat) drive()?.press('b', b.dataset.go) } }
    b.onkeyup = e => { if (e.key === ' ' || e.key === 'Enter') drive()?.press('b', null) }
  }
  return {
    pad({can, on, going}) { for (const b of pad.children) { b.disabled = !can[b.dataset.go]; b.classList.toggle('on', on.has(b.dataset.go)) } $('go').textContent = going ? 'Stop' : 'Walk' },
    /** The rubber band from the pointer to the robot. */
    band() {
      const g = $('band').firstElementChild, b = drive().band()
      g.toggleAttribute('hidden', !b)
      if (!b) return
      const [l, a, c, s] = g.children, [x, y] = b.from, [X, Y] = b.to, set = (e, o) => { for (const i in o) e.setAttribute(i, o[i]) }
      set(l, {x1: x, y1: y, x2: X, y2: Y, 'stroke-width': 6 - 3.6 * b.share}); set(a, {cx: x, cy: y}); set(c, {cx: X, cy: Y}); set(s, {x: X + 17, y: Y - 12}); s.textContent = b.newton.toFixed(1) + ' N'
    },
  }
}
