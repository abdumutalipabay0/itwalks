/* The sheet: what somebody draws, what the page understands of it, and the marker in between. After every stroke the
   body closes and is coloured in, a leg gets a round foot and, if nobody drew the one on the far side, a twin; what
   begins a little beside the body is joined to it, what does not belong to the creature gets pale, and eyes appear that
   follow the tip of the marker.  (MIT)

   board.strokes   [{pts: [[x, y], ...], color}], in the units of the table, y up
   board.read      what it is so far: sort() and glance() of read.js and shape.js. board.onRead is called after each
                   change
   board.full      no more strokes fit into a creature
   board.ownLegs() two legs for a body that has none, as strokes for the hand
   board.hand(strokes, {speed}) -> a promise: a hand draws these, stroke by stroke. board.still(): it stops at once */
import {MOST, sort} from './read.js'
import {glance} from './shape.js'
import {box, deep} from './flat.js'
import {C, ink, marker} from './kit.js'
import {color} from './clay.js'
import {clamp, ease, lerp, norm, place, qabout, qmul} from './math.js'
import {deeper} from './puppet.js'

const R = .0175      // half as wide as the marker
const TINY = .05      // a drawing that is smaller than this is a tap by accident
const REST = 1.4      // seconds after which the marker goes out of the way
const Z = [0, 0, 1]
const Y = [0, 1, 0]
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
const long = p => {
  let s = 0
  for (let i = 1; i < p.length; i++) s += far(p[i], p[i - 1])
  return s
}
const pop = t => t >= 1 ? 1 : t <= 0 ? 0 : 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2      // a little too large, then right
/** A line through three places, like a leg with a knee. */
const bend = ([a, b, c]) => Array.from({length: 25}, (_, i) => {
  const t = i / 24
  const u = (1 - t) * (1 - 2 * t)
  const v = 4 * t * (1 - t)
  const w = t * (2 * t - 1)
  return [0, 1].map(k => u * a[k] + v * b[k] + w * c[k])
})
/** The first part of a line. */
const part = (p, share) => {
  if (share >= 1) return p
  let s = long(p) * share
  const out = [p[0]]
  for (let i = 1; i < p.length; i++) {
    const l = far(p[i], p[i - 1])
    if (l >= s) {
      const t = s / (l || 1)
      out.push([lerp(p[i - 1][0], p[i][0], t), lerp(p[i - 1][1], p[i][1], t)])
      break
    }
    out.push(p[i])
    s -= l
  }
  return out
}

export function createBoard(clay, stage) {
  const me = {
    strokes: [], now: null, color: C.tomato, read: {ok: false, why: 'empty', kinds: []}, look: null, eyes: [],
    dirty: true, onRead() {}
  }
  let answers = []
  let masks = new Map()
  let clock = 0
  let still = 0      // for how long the hand has not moved
  const pen = me.pen = {
    at: [.5, -.2], to: [.5, -.2], z: .2, lift: .03, down: false, shown: 0, want: 0, tilt: 0, last: [.5, -.2],
    color: C.tomato
  }
  me.size = rect => {
    const w = stage.wide * 1.1
    const h = stage.high * 1.1
    clay.sheet(
      ...rect || [-w / 2, -h / 2, w, h], Math.round(clamp(stage.w * stage.dpr * 1.1, 1024, stage.tall ? 1536 : 3072))
    )
    for (const m of masks.values()) clay.free(m)
    masks.clear()
    redraw()
  }

  // ---- what it understands
  const flip = ([x, y]) => [x, -y]
  function read(quiet) {
    let s = sort(me.strokes.map(o => ({points: o.pts.map(flip), color: o.color})))
    const B = box(me.strokes.flatMap(o => o.pts))
    if (me.strokes.length && Math.max(B[2] - B[0], B[3] - B[1]) < TINY) {
      s = {ok: false, why: 'dot', kinds: me.strokes.map(() => 'dust'), legs: [], marks: []}
    }
    me.read = s
    const g = me.look = glance(s)
    const old = new Map(answers.map(a => [a.key, a]))
    const list = []
    const add = a => {
      const b = old.get(a.key)
      list.push({...a, born: b ? b.born : quiet ? -9 : clock + (a.late || 0)})
    }
    if (g) {
      const out = q => flip(g.out(q))
      const D = s.D
      const body = s.kinds.map((k, i) => k === 'body' ? i : -1).filter(i => i >= 0)
      const P = s.body.P
      const drawn = me.strokes[body[0]]
      const tone = h => ink(h).map(v => lerp(v, 1, .34))
      const id = body.map(i => i + '.' + me.strokes[i].pts.length).join()
      add({key: 'fill' + id + !!s.cut, kind: 'fill', pts: P.map(out), color: tone(s.body.color), wide: .034, dur: .5})
      if (drawn && !s.body.stick) {
        const a = me.strokes[body.at(-1)].pts.at(-1)
        const b = drawn.pts[0]
        const gap = far(a, b)
        if (gap > .012 && gap < .5 * D) {
          add({
            key: 'close' + id, kind: 'line',
            pts: [
              a, ...Array.from({length: 7}, (_, i) => [lerp(a[0], b[0], (i + 1) / 8), lerp(a[1], b[1], (i + 1) / 8)]),
              b
            ], r: R, color: ink(drawn.color), dur: .18
          })
        }
      }
      for (const b of s.blobs || []) {
        add({key: 'blob' + b.i, kind: 'fill', pts: b.P.map(out), color: tone(b.color), wide: .03, dur: .3})
      }
      for (const j of s.joints || []) {
        add({
          key: `join${j.i}.${me.strokes[j.i].pts.length}`, kind: 'line', pts: [out(j.from), out(j.to)], r: R * .96,
          color: ink(j.color), dur: .2
        })
      }
      for (const m of s.marks) {
        if (m.round && m.enc > .0006 && m.turn < 1.5) {
          add({
            key: 'mark' + m.i, kind: 'fill', pts: m.p.map(out),
            color: m.color === s.body.color ? ink(deeper(m.color)) : ink(m.color), wide: .02, dur: .25
          })
        }
      }
      s.legs.flatMap(l => l.mate ? [l, l.mate] : [l])
        .forEach((l, k) => {
          if (l.line < 0) return
          const drawnBoth = s.legs.some(o => o.mate && (o === l || o.mate === l))
          const c = ink(l.color)
          const p = l.p.map(out)
          let a = 0
          l.p.forEach((q, i) => { if (deep(P, q) > 0) a = i })
          const q = p.slice(Math.min(a, p.length - 3))
          const side = g.faces
          const e = q.at(-1)
          const n = q.length - 1
          const twin = q.map(([x, y], i) => [x + side * (.03 + .03 * i / n), y + .014 + .012 * i / n])
          const f = twin.at(-1)
          const pale = c.map(v => lerp(v, 1, .5))
          if (!l.toe) {
            add({
              key: `foot${l.line}.${k}`, kind: 'line', pts: [[e[0] - side * .004, e[1]], [e[0] + side * .022, e[1]]],
              r: R * 1.42, color: c, dur: .16, grow: true
            })
          }
          if (drawnBoth) return
          add({key: `twin${l.line}.${k}`, kind: 'line', pts: twin, r: R * .96, color: pale, dur: .32, late: .1})
          add({
            key: `twinfoot${l.line}.${k}`, kind: 'line',
            pts: l.toe
              ? [f, [f[0] + side * .036, f[1] - .002]]
              : [[f[0] - side * .004, f[1]], [f[0] + side * .022, f[1]]], r: l.toe ? R * .96 : R * 1.36, color: pale,
            dur: .16, late: .4, grow: true
          })
        })
      const two = g.eyes.flatMap(e => e.also ? [e, {...e, at: e.also}] : [e])
      const eyes = two.map((e, i) => {
        const was = me.eyes[i]
        const at = flip(e.at)
        const r = clamp(e.drawn && e.r > 0 ? e.r * 1.12 : .046 * Math.min(1, D / .8), .026, .075)
        return was
          ? Object.assign(was, {to: at, r})
          : {at: [...at], to: at, r, born: clock + (quiet ? -9 : .3), v: [0, 0], look: [.5, 0, .8]}
      })
      me.eyes = eyes
    } else {
      me.eyes = []
    }
    answers = list
    redraw()
    me.onRead(s)
  }
  const maskOf = a => {
    if (!masks.has(a.key)) masks.set(a.key, clay.mask(a.pts))
    return masks.get(a.key)
  }
  /** All finished ink once more, from the first stroke. What is still growing lies in a layer of its own. */
  function redraw() {
    clay.wipe()
    for (const [k, m] of masks) {
      if (!answers.some(a => a.key === k)) {
        clay.free(m)
        masks.delete(k)
      }
    }
    for (const a of answers) {
      if (a.dry = clock - a.born >= a.dur) {
        a.kind === 'fill' ? clay.fill(maskOf(a), a.color, a.wide) : clay.line(a.pts, a.r, a.color, .3)
      }
    }
    me.strokes.forEach((s, i) => {
      const away = me.read.kinds[i] === 'dust'
      clay.stroke(dense(s), s.r || R, ink(s.color).map(v => away ? lerp(v, .97, .62) : v), .1 + i * .17 % 1)
      clay.keep()
    })
    clay.said([])
    clay.dry()
    me.dirty = true
    if (me.now) clay.stroke(dense(me.now), R, ink(me.now.color), .9)
  }
  const dense = s => s.pts.length > 1 ? s.pts : [s.pts[0], [s.pts[0][0] + .0015, s.pts[0][1] + .001]]
  function grow() {
    // the answers, a little further
    const list = answers.filter(a => !a.dry)
    if (!list.length) return
    if (list.every(a => clock - a.born >= a.dur)) {
      redraw()
      return
    }
    clay.said(list.map(a => {
      const t = clamp((clock - a.born) / a.dur)
      return a.kind === 'fill'
        ? {mask: maskOf(a), color: a.color, wide: a.wide, done: t}
        : t <= 0
        ? {pts: []}
        : a.grow
        ? {pts: a.pts, r: a.r * Math.max(.1, pop(t)), color: a.color, seed: .3}
        : {pts: part(a.pts, ease(t)), r: a.r, color: a.color, seed: .3}
    }))
    me.dirty = true
  }

  // ---- the pen in somebody's hand
  Object.defineProperty(me, 'full', {get: () => me.strokes.length >= MOST})
  me.begin = p => {
    me.now = {pts: [p], color: me.color}
    pen.down = true
    pen.to = p
    pen.at = [...p]
    clay.stroke(dense(me.now), R, ink(me.color), .9)
    me.dirty = true
  }
  me.draw = list => {
    if (!me.now) return
    const P = me.now.pts
    for (const p of list) if (far(P.at(-1), p) > .0035) P.push(p)
    pen.to = list.at(-1)
    pen.at = [...pen.to]
    clay.stroke(dense(me.now), R, ink(me.color), .9)
    me.dirty = true
  }
  me.end = () => {
    const s = me.now
    if (!s) return
    me.now = null
    pen.down = false
    clay.inks.nowOn = false
    if (!me.full) me.strokes.push(s)
    still = 0
    read()
  }
  me.undo = () => {
    me.still()
    me.strokes.pop()
    read()
  }
  me.clear = () => {
    me.still()
    me.strokes = []
    me.now = null
    me.eyes = []
    answers = []
    read(true)
  }
  me.load = list => {
    me.still()
    me.strokes = list.map(s => ({...s}))
    me.eyes = []
    answers = []
    read(true)
  }
  me.hover = p => {
    if (far(p, pen.to) > .002) still = 0
    pen.to = p
    pen.want = 1
    me.dirty = true
  }
  me.away = () => {
    pen.want = 0
    me.dirty = true
  }
  me.pick = h => {
    me.color = h
    if (!hand) pen.color = h
    me.dirty = true
  }

  /** lowest: where the sheet ends for the hand, above the buttons. If there is no room for legs, the drawing gets
      smaller. */
  me.ownLegs = lowest => {
    const P = me.read.body?.P
    const g = me.look
    if (!P) return []
    const [x0, z0, x1, z1] = box(P)
    const w = x1 - x0
    const low = z0 - clamp(.34 * Math.max(w, z1 - z0), .2, .4)
    const legs = [.76, .24].map(k => {
      const x = lerp(x0, x1, k)
      const z = Math.min(...P.filter(q => Math.abs(q[0] - x) < .04).map(q => q[1]), z1)
      const way = [[x, z + .035], [x + g.faces * .022, lerp(z, low, .5)], [x, low]]
      return {pts: bend(way.map(q => flip(g.out(q)))), color: me.read.body.color}
    })
    // no room below? Then everything gets a little smaller
    const all = [...me.strokes, ...legs].flatMap(s => s.pts)
    const [a, foot, b, top] = box(all)
    const k = (top - lowest) / (top - foot)
    if (k >= 1) return legs
    const smaller = s =>
      ({...s, pts: s.pts.map(([x, y]) => [(a + b) / 2 + (x - (a + b) / 2) * k, top + (y - top) * k])})
    me.strokes = me.strokes.map(smaller)
    for (const m of masks.values()) clay.free(m)      // the areas have moved, too
    masks.clear()
    answers = []
    read(true)
    return legs.map(smaller)
  }

  // ---- a hand that draws by itself
  let hand = null
  me.hand = (list, {speed = 1.7, pause = .16} = {}) => new Promise(ok => {
    me.still()
    hand = {list, i: 0, s: 0, t: 0, pause, speed, ok, phase: 'go', len: list.map(o => long(o.pts))}
    pen.want = 1
  })
  me.still = () => {
    if (!hand) return
    const h = hand
    hand = null
    me.now = null
    clay.inks.nowOn = false
    pen.down = false
    pen.color = me.color
    h.ok(false)
  }
  Object.defineProperty(me, 'busy', {get: () => !!hand})
  function write(dt) {
    const h = hand
    const s = h.list[h.i]
    me.dirty = true
    h.t += dt
    if (h.phase === 'go') {
      // to where the next stroke begins
      pen.color = s.color
      pen.to = s.pts[0]
      pen.down = false
      if (h.t > h.pause && far(pen.at, pen.to) < .012) {
        h.phase = 'draw'
        h.s = 0
        h.t = 0
        me.now = {pts: [s.pts[0]], color: s.color}
        pen.down = true
      }
      return
    }
    // slow where the line bends, quick where it is straight, slow at both ends: like a hand
    const P = s.pts
    const all = h.len[h.i]
    const n = clamp(h.s / (all || 1))
    const near = part(P, n)
    const a = near.at(-1)
    const b = part(P, Math.min(1, n + .05 / Math.max(.05, all))).at(-1)
    const c = part(P, Math.min(1, n + .1 / Math.max(.1, all))).at(-1)
    const u = [b[0] - a[0], b[1] - a[1]]
    const v = [c[0] - b[0], c[1] - b[1]]
    const bend = Math.abs(u[0] * v[1] - u[1] * v[0]) / (Math.hypot(...u) * Math.hypot(...v) || 1)
    h.s += dt * h.speed * (1 - .55 * Math.min(1, bend * 1.3))
      * lerp(.45, 1, Math.min(1, Math.min(h.s, all - h.s) / .05 + .1))
    me.now.pts = part(P, Math.min(1, h.s / (all || 1)))
    pen.at = [...me.now.pts.at(-1)]
    pen.to = pen.at
    clay.stroke(dense(me.now), R, ink(s.color), .9)
    if (h.s >= all) {
      me.now = null
      pen.down = false
      clay.inks.nowOn = false
      me.strokes.push({pts: P, color: s.color})
      h.i++
      h.phase = 'go'
      h.t = 0
      const end = h.i >= h.list.length
      if (end) hand = null
      read()
      if (end) {
        pen.color = me.color
        h.ok(true)
      }
    }
  }

  /** Without a pen to follow they look around: a new place every two seconds, and in between the picture can rest. */
  const glance_ = k => norm([.5 * (me.look?.faces || 1) + .42 * Math.sin(k * 12.99), .3 * Math.sin(k * 78.2), .8])
  me.step = dt => {
    clock += dt
    if (hand) write(dt)
    grow()
    const k = 1 - Math.exp(-dt * (hand ? 15 : 40))
    const b = [...pen.at]
    if (!pen.down) pen.at = pen.at.map((v, i) => lerp(v, pen.to[i], k))
    const v = [(pen.at[0] - pen.last[0]) / Math.max(dt, .004), (pen.at[1] - pen.last[1]) / Math.max(dt, .004)]
    pen.last = [...pen.at]
    pen.tilt = lerp(pen.tilt, clamp(v[0] * .05, -.14, .14), 1 - Math.exp(-dt * 9))
    pen.lift = lerp(pen.lift, pen.down ? 0 : .035, 1 - Math.exp(-dt * 26))
    // it covers what was just drawn: a hand that rests takes it out of the way
    still = pen.down || hand ? 0 : still + dt
    const want = pen.want && !(still > REST && me.strokes.length) ? 1 : 0
    pen.shown = want > pen.shown ? Math.min(1, pen.shown + dt * 4) : Math.max(want, pen.shown - dt * 3.2)
    if (far(b, pen.at) > 1e-4 || Math.abs(pen.tilt) > .002 || pen.shown > 0 && pen.shown < 1
      || Math.abs(pen.lift - (pen.down ? 0 : .035)) > .001) me.dirty = true
    for (const e of me.eyes) {
      for (const i of [0, 1]) {
        e.v[i] += ((e.to[i] - e.at[i]) * 260 - e.v[i] * 21) * Math.min(dt, .03)
        e.at[i] += e.v[i] * Math.min(dt, .03)
      }
      const t = pen.shown > .3 ? norm([pen.at[0] - e.at[0], pen.at[1] - e.at[1], .3]) : glance_(Math.floor(clock / 1.8))
      e.look = norm(e.look.map((o, i) => lerp(o, t[i], 1 - Math.exp(-dt * 16))))
      if (Math.hypot(...e.v) > .002 || clock - e.born < .6 || e.look.some((o, i) => Math.abs(o - t[i]) > .004)) {
        me.dirty = true
      }
    }
  }
  me.things = ({eyes = true} = {}) => {
    const out = []
    if (pen.shown > 0) {
      const s = ease(pen.shown)
      const tall = stage.tall
      const lean = qmul(qabout(Z, (tall ? -.5 : -.62) + pen.tilt), qabout(Y, (tall ? .95 : .84) - pen.tilt * .6))
      out.push(
        ...marker(
          [pen.at[0] + (1 - s) * .55, pen.at[1] - (1 - s) * .5, .0005 + pen.lift + (1 - s) * .25], lean, pen.color
        )
      )
    }
    if (eyes && me.eyes.length) {
      out.push({
        mesh: 'ball',
        of: me.eyes.map(e => {
          const s = pop((clock - e.born) / .32)
          const d = e.look
          return {
            bones: [place(
                [e.at[0], e.at[1], .012],
                qmul(qabout(Z, Math.atan2(d[1], d[0])), qabout(Y, -Math.asin(clamp(d[2], -1, 1)))),
                Math.max(.0001, e.r * s)
              )], color: color(C.white), kind: 1, pupil: .62
          }
        })
      })
    }
    return out
  }
  return me
}
