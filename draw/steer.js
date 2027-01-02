/* Arrow keys, WASD, the buttons with arrows and the pad for a thumb -> which way to walk.  (MIT)

   const s = createSteering({pad, active, steered}); s.stick() -> [1, 0, turn, go] for Walker: turn from -1 (right) to 1
   (left), go 0 or 1 */
const KEYS = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down',
  KeyS: 'down'
}

export function createSteering({pad, active, steered}) {
  const me = {left: false, right: false, go: true, thumb: null}
  const press = (way, on) => {
    document.querySelector(`.key[data-way=${way}]`)?.classList.toggle('held', on)
    if (way === 'left' || way === 'right') me[way] = on
    if (!on) return
    me.go = way !== 'down'
    steered()
  }
  me.reset = () => Object.assign(me, {left: false, right: false, go: true, thumb: null})
  me.stick = () => {
    if (!me.thumb) return [1, 0, (me.left ? 1 : 0) - (me.right ? 1 : 0), me.go ? 1 : 0]
    const [x, y] = me.thumb
    const back = y < -.62 && Math.abs(x) < .6
    return [1, 0, Math.abs(x) < .15 ? 0 : -x, back ? 0 : 1]
  }

  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || !active() || !KEYS[e.code]) return
    press(KEYS[e.code], true)
    e.preventDefault()
  })
  addEventListener('keyup', e => { if (KEYS[e.code]) press(KEYS[e.code], false) })
  addEventListener('blur', () => { for (const w of ['left', 'right']) press(w, false) })
  for (const b of document.querySelectorAll('.key')) {
    const {way} = b.dataset
    const enter = e => e.key === 'Enter' || e.key === ' '
    b.addEventListener('pointerdown', e => {
      b.setPointerCapture?.(e.pointerId)
      press(way, true)
    })
    for (const t of ['pointerup', 'pointercancel']) b.addEventListener(t, () => press(way, false))
    b.addEventListener('keydown', e => {
      if (!enter(e)) return
      press(way, true)
      e.preventDefault()
    })
    b.addEventListener('keyup', e => { if (enter(e)) press(way, false) })
  }

  const knob = pad.querySelector('.knob')
  let finger = null
  const move = e => {
    const r = pad.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width * 2 - 1
    const y = (e.clientY - r.top) / r.height * 2 - 1
    const l = Math.max(1, Math.hypot(x, y))
    me.thumb = [x / l, -y / l]
    knob.style.transform = `translate(${x / l * 30}px,${y / l * 30}px)`
    steered()
  }
  pad.addEventListener('pointerdown', e => {
    finger = e.pointerId
    pad.setPointerCapture?.(finger)
    knob.style.transition = ''
    move(e)
  })
  pad.addEventListener('pointermove', e => { if (e.pointerId === finger) move(e) })
  for (const t of ['pointerup', 'pointercancel']) {
    pad.addEventListener(t, e => {
      if (e.pointerId !== finger) return
      finger = me.thumb = null
      knob.style.transition = 'transform .25s cubic-bezier(.3,1.7,.5,1)'
      knob.style.transform = ''
    })
  }
  return me
}
