/* Everything on the page that is not clay on the table: the large words, the small sentence below them, and the
   buttons, which
   are pictures of real lumps of clay.  (MIT) */
import {C, SIX, mould} from './kit.js'

export const $ = id => document.getElementById(id)
const SCREENS = ['draw', 'learn', 'fail', 'walk', 'race', 'film']
const ARROWS = {
  up: 'M12 20V5M5 11l7-7 7 7', left: 'M20 12H5M11 5l-7 7 7 7', down: 'M12 4v15M5 13l7 7 7-7',
  right: 'M4 12h15M13 5l7 7-7 7'
}

/** The words. title([two lines]), say(a sentence), naming(a name that can be changed), hush(): nothing large. */
export function createText(T, {touch}) {
  const me = {}
  const head = $('title').parentElement
  const [one, two] = $('title').children
  const name = $('name')
  const say = $('say')
  let timer = 0
  let long = ''
  const label = (id, t) => {
    const e = $(id);
    (e.querySelector(':scope>span') || e).textContent = t
  }
  const labels = {
    undo: T.undo, clear: T.clear, last: T.last, any: T.any, go: T.go, enough: T.enough, again: T.again,
    change: T.change, other: T.other, practise: T.practise, duel: T.duel, ball: T.ball,
    link: touch && navigator.share ? T.send : T.link, video: T.video, print: T.print, beat: T.beat, another: T.other,
    stroll: T.walk, racelink: touch && navigator.share ? T.send : T.link, rematch: T.rematch, back: T.back,
    save: T.save, share: T.share, tall: T.tall, wide: T.wide, source: T.source, code: T.source, how: T.how,
    close: T.close
  }
  for (const [id, t] of Object.entries(labels)) label(id, t)
  const spoken = {throw: T.ball, name: T.name, pad: T.pad, set: T.board, rename: T.name}
  for (const [id, t] of Object.entries(spoken)) $(id).setAttribute('aria-label', t)
  $('made').querySelector('span').textContent = T.made
  $('made').querySelector('a').setAttribute('aria-label', `${T.made} ${T.star}`)
  for (const t of [T.how, ...T.answer]) {
    const e = document.createElement(t === T.how ? 'h2' : 'p')
    e.textContent = t
    $('code').before(e)
  }
  document.querySelectorAll('.key')
    .forEach((b, i) => {
      b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ARROWS[b.dataset.way]}"/></svg>`
      b.setAttribute('aria-label', T.ways[i])
    })

  me.hush = (on = true) => head.classList.toggle('hush', on)
  /** Large letters, but never wider than the screen. */
  me.fit = () => {
    const room = head.clientWidth
    const h = $('title')
    h.style.fontSize = ''
    const most = Math.max(one.scrollWidth, two.scrollWidth)
    if (most > room) h.style.fontSize = `${Math.floor(parseFloat(getComputedStyle(h).fontSize) * room / most)}px`
    if (name.parentElement.hidden) return
    name.style.fontSize = ''
    const g = document.createElement('canvas').getContext('2d')
    const size = parseFloat(getComputedStyle(name).fontSize)
    g.font = `880 ${size}px Onest`
    const w = g.measureText(name.value).width - .04 * size * name.value.length + .1 * size
    // beside it: the little pencil, and on a wide screen the buttons in the corner
    const free = room - 46 - (innerWidth > 700 ? $('walk').querySelector('.tools').offsetWidth + 20 : 0)
    const k = Math.min(1, free / w)
    name.style.fontSize = `${Math.floor(size * k)}px`
    name.style.width = `${Math.ceil(w * k)}px`
  }
  me.title = ([a, b = '']) => {
    me.hush(false)
    one.textContent = a
    two.textContent = b
    const now = `${a.length}.${b.length}.${innerWidth}`      // a counter that runs needs no new size
    if (now !== long) me.fit()
    long = now
  }
  /** now: without a pause. Otherwise the old sentence goes first. */
  me.say = (t, now = false) => {
    if (say.textContent === t && !say.classList.contains('off')) return
    clearTimeout(timer)
    const put = () => {
      say.textContent = t
      say.classList.toggle('off', !t)
    }
    if (now || !say.textContent) return put()
    say.classList.add('off')
    timer = setTimeout(put, 180)
  }
  me.naming = n => {
    $('title').hidden = true
    name.parentElement.hidden = false
    name.value = n
    me.fit()
  }
  me.unname = () => {
    name.parentElement.hidden = true
    $('title').hidden = false
  }
  return me
}

/** The buttons. screen(name): which of them are there; clay(element): (new) lumps for all below it. */
export function createButtons({T, clay, stage, calm, colours: {pick}}) {
  const me = {}
  const row = document.querySelector('.colours')
  let byKey = false
  addEventListener('keydown', e => { if (e.key === 'Tab' || e.key === 'Enter') byKey = true }, true)
  addEventListener('pointerdown', () => { byKey = false }, true)
  SIX.forEach((k, i) => {
    const b = document.createElement('button')
    b.className = 'ball'
    Object.assign(b.dataset, {clay: 'ball', hex: C[k], seed: i + 1})
    b.setAttribute('aria-label', T.colours[i])
    b.onclick = () => pick(C[k])
    row.append(b)
  })
  me.picked = h => { for (const b of row.children) b.setAttribute('aria-pressed', b.dataset.hex === h) }

  /** A row of buttons that is wider than the screen gets smaller letters: some languages need more of them. */
  const fit = e => {
    for (const r of e.querySelectorAll('.main')) {
      const list = [...r.children].filter(b => !b.hidden && getComputedStyle(b).position !== 'absolute')
      r.style.removeProperty('--fit')
      if (!stage.tall || !list.length) continue
      const room = r.clientWidth - 8 * (list.length - 1)
      const need = list.reduce((s, b) => s + b.offsetWidth, 0)
      if (need > room) r.style.setProperty('--fit', Math.max(.6, room / need * .985))
    }
  }
  const colourOf = (b, W) => {
    const is = c => b.classList.contains(c)
    if (b.dataset.hex) return b.dataset.hex
    if (is('strong')) return W.body
    if (is('throw')) return W.ball
    if (is('knob')) return W.ball === C.sea ? C.tomato : C.sea
    return C.cream
  }
  me.clay = e => {
    fit(e)
    for (const b of e.querySelectorAll('[data-clay]')) {
      if (b.classList.contains('strong')) b.style.color = stage.world.on
      mould(clay, b, colourOf(b, stage.world))
    }
  }
  me.clayAll = () => { for (const s of SCREENS) if (!$(s).hidden) me.clay($(s)) }
  /** Whoever came with the keyboard goes on with it. */
  me.focus = e => { if (byKey && e) e.focus({preventScroll: true}) }
  me.screen = name => {
    for (const s of SCREENS) {
      const e = $(s)
      clearTimeout(e.timer)
      if (s === name) {
        e.hidden = e.inert = false
        e.classList.add('leave')
        me.clay(e)
        void e.offsetWidth
        e.classList.remove('leave')
      } else if (!e.hidden) {
        e.inert = true
        e.classList.add('leave')
        e.timer = setTimeout(() => { e.hidden = true }, calm ? 0 : 260)
      }
    }
    if (name) {
      me.focus(
        $(name).querySelector(name === 'draw' ? '#any' : '.strong:not([hidden])') || $(name).querySelector('.pill')
      )
    }
    document.body.classList.toggle('at-draw', name === 'draw')
    document.body.classList.toggle('filming', name === 'film')
  }
  /** What a button says for a moment; its clay stays as wide as it is. */
  me.flash = (id, t) => {
    const b = $(id)
    const span = b.querySelector('span')
    const old = b.dataset.says ||= span.textContent
    b.style.width = `${b.offsetWidth}px`
    span.textContent = t
    clearTimeout(b.timer)
    b.timer = setTimeout(() => {
      span.textContent = old
      b.style.width = ''
    }, 1600)
  }
  me.nudge = () => $('go').animate?.( [0, -7, 6, -3, 0].map(x => ({transform: `translateX(${x}px)`})), 300 )
  return me
}
