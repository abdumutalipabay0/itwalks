/* The first robot of the front page, live: a robot to steer and to pull, and balls to throw at it.  (MIT)
   The page is whole without it. The still and the film are there first; the robot's own 3D page (#clean: no panels) is laid over them once its physics runs, so there is no second copy of the simulation.
   By itself it starts only on a computer with a mouse, a quick line and no wish for less data or less motion, and only after the page has loaded. Everybody else: with a click. */
(() => {
  const bar = document.querySelector('.drive')
  if (!bar) return
  const stage = bar.parentNode.querySelector('.stage'), go = bar.querySelector('.go'), note = bar.querySelector('p'), page = bar.dataset.robot, before = note.innerHTML
  const LIVE = `Drag the robot to pull it. Every ball is heavier than the last. <a href="${page}#live">More on its own page</a>.`
  let frame = null, ready = null, asked = false, near = true, parked = null, rest = before, quiet = 0, idle = 0, mine = false
  const sim = () => bar.classList.contains('live') ? frame.contentWindow.itwalks.sim : null
  const none = () => { bar.remove(); document.querySelector('#try')?.remove() }       // no 3D here: the film stays, nothing is promised
  const draws = () => { const g = document.createElement('canvas').getContext('webgl2'); g?.getExtension('WEBGL_lose_context')?.loseContext(); return !!g }
  if (typeof WebAssembly !== 'object' || typeof WebGL2RenderingContext === 'undefined') return none()

  /** A line for a while, then what stood there before. */
  function tell(text, ms) { clearTimeout(quiet); note.textContent = text; note.classList.add('says'); if (ms) quiet = setTimeout(settle, ms) }
  function settle() { clearTimeout(quiet); note.innerHTML = rest; note.classList.remove('says') }

  const start = () => ready ||= (async () => {
    frame = Object.assign(document.createElement('iframe'), {src: page + '#clean', title: 'The robot, live in the physics engine. Drag it to pull it; when it has the focus, the arrow keys steer.'})
    try {
      await new Promise((ok, no) => { frame.onload = ok; frame.onerror = no; stage.after(frame) })
      const w = frame.contentWindow, n = w.performance.getEntriesByType('navigation')[0]
      // that page was the test of the line: 1.6 MB more only if they come within some seconds. Kilobits in a millisecond are megabits in a second
      if (!asked && n?.transferSize > 2e4 && n.transferSize * 8 / (n.responseEnd - n.requestStart) < 2000) throw 'slow'
      const next = w.requestAnimationFrame.bind(w)
      w.requestAnimationFrame = f => { if (near) return next(f); parked = f; return 0 }      // out of sight it costs nothing: its loop waits
      w.itwalks.heard = (what, x, ms) => { if (sim()) { if (what === 'say') tell(x, ms) } else if (what === 'load' && asked) tell(`Loading the physics, ${x}%`) }
      if (!await w.itwalks.live(asked)) throw 'no engine'
      w.itwalks.near(.78)                    // as large as in the film
      const can = w.itwalks.sim.can
      for (const b of bar.querySelectorAll('[data-go]')) b.disabled = !can[b.dataset.go]
      frame.classList.add('on'); stage.classList.add('live'); stage.inert = true; stage.querySelector('video')?.pause()
      bar.classList.add('live'); if (mine && document.activeElement === document.body) bar.querySelector('[data-go=f]').focus({preventScroll: true})      // who came with the keyboard stays where the button was
      rest = LIVE; settle(); performance.mark('live')
    } catch (e) {
      frame.remove(); frame = ready = null; go.disabled = false
      if (asked && e !== 'slow') tell('The physics engine did not load. The film still shows how it walks.', 9000)
      asked = false
    }
  })()

  go.onclick = () => { if (sim()) return; if (!draws()) return none(); asked = true; mine = document.activeElement === go; go.disabled = true; tell('Loading the physics …'); start() }
  bar.querySelector('.ball').onclick = () => sim()?.throwBall()
  for (const b of bar.querySelectorAll('[data-go]')) {      // hold to steer: with a finger, the mouse, the space bar or Enter
    const on = e => { e.preventDefault(); b.classList.add('on'); clearTimeout(idle); sim()?.press(b.dataset.go, b.dataset.go) }
    const off = () => { if (!b.classList.contains('on')) return; b.classList.remove('on'); sim()?.press(b.dataset.go, null); clearTimeout(idle); idle = setTimeout(() => { const s = sim(); if (s && !s.cruise() && !bar.querySelector('.on')) s.go() }, 3000) }      // left alone it walks on
    b.onpointerdown = e => { b.setPointerCapture(e.pointerId); on(e) }; b.onpointerup = b.onpointercancel = b.onblur = off; b.oncontextmenu = e => e.preventDefault()
    b.onkeydown = e => { if (/^( |Enter)$/.test(e.key)) e.repeat ? e.preventDefault() : on(e) }; b.onkeyup = off
  }
  new IntersectionObserver(([e]) => { near = e.isIntersecting; if (near && parked) { const f = parked; parked = null; frame?.contentWindow.requestAnimationFrame(f) } }).observe(stage)
  const line = navigator.connection, alone = !line?.saveData && !/2g/.test(line?.effectiveType) && matchMedia('(hover:hover) and (pointer:fine)').matches && !matchMedia('(prefers-reduced-motion:reduce)').matches
  const loaded = () => { const quick = performance.now() < 2500; (window.requestIdleCallback || setTimeout)(() => { if (!draws()) none(); else if (alone && quick && near) start() }) }
  document.readyState === 'complete' ? loaded() : addEventListener('load', loaded)
})()
