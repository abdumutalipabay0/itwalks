/* Driving a robot live: the gait in the physics engine it was found in, under your hands. The control law, the rubber band, the balls and the
   sliders are those of skills/itwalks/scripts/viewer.html; keep them alike.  (MIT)

   createDrive(mj, scene, live, look, ui): live = engine.live(robot, gait); look = {parts, nb, size, feet: [{b, at, name}]}
   ui: {say(text, ms), meters({speed, way, amps, peak, load, servo}), pad(state), hint()} */
import {TR, mul, sub, dot, cross, at, plus, clip, wrap, rotT, pose, poses, shape, flatShape} from './scene.js'

export const TICK = .02
const HEAVIER = 1.25, MOST = 3
const G9 = 9.81, WAVES = ['off', 'sin', 'cos', 'sin2', 'cos2'], ORANGE = [1, .463, .165]

export function createDrive(mj, scene, L, look, ui, {cruise = true} = {}) {
  const m = mj.MjModel.from_xml_string(L.xml), d = new mj.MjData(m), spare = new mj.MjData(m)
  const nu = L.lo.length, nq = L.qpos.length, nb = look.nb + L.balls.length, nsub = Math.max(1, Math.round(TICK / m.opt.timestep)), home = L.qadr.map(a => L.qpos[a]), root = L.root
  const balls = L.balls.map(b => { const j = m.body_jntadr[b]; return {b, q: m.jnt_qposadr[j], v: m.jnt_dofadr[j], end: 0, k: 1, kg: 0, hit: false} }), isBall = new Set(L.balls), feet = look.feet.map(f => f.b)
  let g, D, fb, can
  const setGait = x => { g = x; D = g.drive && g.drive.waves; fb = g.fb.some(r => r.some(v => v)) ? g.fb : null; can = {f: true, b: !!D && g.drive.back > 0, l: !!D && g.drive.turn > 0, sl: !!D && g.drive.side > 0}; can.r = can.l; can.sr = can.sl }
  setGait(L.gait)
  // the model as it came, for the sliders
  const was = {mass: m.body_mass[root], inertia: [...m.body_inertia.slice(3 * root, 3 * root + 3)], gain: [...m.actuator_gainprm], bias: [...m.actuator_biasprm], force: [...m.actuator_forcerange]}, ng = m.actuator_gainprm.length / nu, bodyOf = [...m.geom_bodyid]
  // views into wasm memory: they go empty when it grows
  let q, v, c, f, xp, xq, xi, xm, xf
  const views = () => { q = d.qpos; v = d.qvel; c = d.ctrl; f = d.actuator_force; xp = d.xpos; xq = d.xquat; xi = d.xipos; xm = d.xmat; xf = d.xfrc_applied }, sure = () => { if (!q.length) views() }
  views()
  let P = [null, null], now = null, acc = 0, k = 0, all = 0, stick = [1, 0, 0, 1], ref = 0, yaw = 0, face = 0, bad = 0, down = 0, walked = 0, mark = null, trail = [], faces = [], ampSum = 0, ampN = 0, peak = 0, extra = 0, slab = null, pull = null, hover = null, calm = 0, thrown = 0, air = 0, hits = 0, by = null, won = 0, top = 0, light = 0, load = 0
  const full = L.full || L.stall              // heat and current are counted against this
  const heat = new Float64Array(nu), held = new Map(), on = feet.map(() => new Uint8Array(80)), mBall = scene.vao(shape(2, [L.ball]), `ball ${L.ball}`), mBox = scene.vao(shape(6, [1, 1, 1]), 'block')
  const print = scene.vao(flatShape(Array.from({length: 20}, (_, i) => [[0, 0], ...[i, i + 1].map(k => [Math.cos(k * Math.PI / 10), Math.sin(k * Math.PI / 10)])]).flat()), 'print'), prints = []      // footprints: they show that it gets on, where the floor has no lines
  const read = () => poses(xp, xq, nb)
  const posture = () => {                     // roll, pitch, heading and their rates, on the axes of travel
    const h = -L.yaw0 / 2, z0 = Math.sin(h), w0 = Math.cos(h), a = L.fq + 3, [w_, x_, y_, z_] = [q[a], q[a + 1], q[a + 2], q[a + 3]], w = w_ * w0 - z_ * z0, x = x_ * w0 + y_ * z0, y = y_ * w0 - x_ * z0, z = w_ * z0 + z_ * w0
    const C = Math.cos(L.yaw0), S = Math.sin(L.yaw0), r = L.fv + 3, X = v[r], Y = v[r + 1]
    return [Math.atan2(2 * (w * x + y * z), 1 - 2 * (x * x + y * y)), Math.asin(clip(2 * (w * y - z * x), -1, 1)), Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z)), C * X - S * Y, S * X + C * Y, v[r + 2]]
  }
  let soles = null
  /** A foot came down: its print stays for some seconds. */
  const step_ = h => { const M = pose(P[1], nb)[feet[h]], q = soles[h]; prints.push({t: all, x: M[0] * q[0] + M[4] * q[1] + M[8] * q[2] + M[12], y: M[1] * q[0] + M[5] * q[1] + M[9] * q[2] + M[13]}); if (prints.length > 60) prints.shift() }
  function stand(at_, turn = 0) {             // on its feet, at a place, facing a way
    mj.mj_resetData(m, d); views()
    for (let i = 0; i < nq; i++) q[i] = L.qpos[i]
    if (at_) { const a = L.fq, s = Math.sin(turn / 2), C = Math.cos(turn / 2), [w, x, y, z] = L.qpos.slice(a + 3, a + 7); q[a] = at_[0]; q[a + 1] = at_[1]; q[a + 3] = C * w - s * z; q[a + 4] = C * x - s * y; q[a + 5] = C * y + s * x; q[a + 6] = C * z + s * w }
    mj.mj_forward(m, d); P = [read(), read()]
    if (!soles) { const M = pose(P[1], nb); soles = look.feet.map(f => rotT(M[f.b], sub(f.at, at(M[f.b])))) }      // where the feet are, seen from their own link: this is the pose as drawn
    k = bad = down = walked = peak = ampSum = ampN = 0; heat.fill(0); trail = []; faces = []; pull = null; ref = yaw = face = turn
    for (const b of balls) b.end = 0
    thrown = hits = won = 0; by = null
    stick = cruise || held.size ? [1, 0, 0, 1] : [0, 0, 0, 0]; mark = [q[L.fq], q[L.fq + 1]]
  }
  function want() {
    if (down) return [0, 0, 0, 0]
    if (cruise) return [1, 0, 0, 1]
    const h = new Set(held.values()), go = (h.has('f') ? 1 : 0) - (h.has('b') ? g.drive.back : 0), side = (h.has('sl') ? 1 : 0) - (h.has('sr') ? 1 : 0), turn = (h.has('l') ? 1 : 0) - (h.has('r') ? 1 : 0)
    return go || side || turn ? [go, go || turn ? 0 : side, turn, 1] : [0, 0, 0, 0]       // sideways only by itself: it never practised to mix it with walking
  }
  function tug() {                            // a rubber band from the pointer to the body: as strong as the robot is heavy, and no stronger than 1.6 times that
    const o = pull.b * 3, M = xm, b = pull.b * 9, l = pull.l, p = [0, 1, 2].map(i => xp[o + i] + M[b + 3 * i] * l[0] + M[b + 3 * i + 1] * l[1] + M[b + 3 * i + 2] * l[2])
    pull.p = p
    if (!pull.to) return
    const kg = L.mass + extra, K = kg * G9 / (.6 * look.size), s = sub(pull.to, p), n = Math.hypot(...s) || 1, F = Math.min(K * n, 1.6 * kg * G9), damp = 1.5 * Math.sqrt(K * kg)
    const X = [0, 1, 2].map(i => F * s[i] / n - damp * clip(v[L.fv + i], -3, 3)), T = cross(sub(p, [xi[o], xi[o + 1], xi[o + 2]]), X)
    pull.F = F; pull.max = 1.6 * kg * G9
    for (let i = 0; i < 3; i++) { xf[pull.b * 6 + i] = X[i]; xf[pull.b * 6 + 3 + i] = T[i] }
  }
  // the game: within one try every ball weighs a quarter more than the last, until one knocks the robot over, or until the ball weighs three times the robot: a flat one only slides. by: the last ball that hit it, and when
  const grams = kg => kg < .0995 ? Math.round(kg * 1000) + ' g' : kg < .995 ? Math.round(kg * 100) * 10 + ' g' : kg.toFixed(1) + ' kg'
  function touch(y, z) {
    const b = balls.find(b => b.b === y || b.b === z)
    if (!b || b.hit || !y || !z || isBall.has(y + z - b.b)) return
    b.hit = true; hits++; by = {kg: b.kg, at: all}
    if (b.kg > MOST * L.mass && !won) { won = all + 100; top = b.kg }
  }
  const stood = n => `It stood ${n} ball${n > 1 ? 's' : ''}.`
  const fell = t => by && all - by.at < 150 ? (hits < 2 ? `The first ball that hit it weighed ${grams(by.kg)} and knocked it over.` : `${stood(hits - 1)} The next one weighed ${grams(by.kg)} and knocked it over.`) : `Fell after ${(t - .3).toFixed(1)} s and ${walked.toFixed(2)} m.`
  function tick() {
    sure()
    const t = k * TICK, w = want()
    for (let i = 0; i < 4; i++) stick[i] += clip(w[i] - stick[i], -TICK / .4, TICK / .4)
    const s = posture(), e = [stick[0] - 1, stick[1], stick[2] * (1 - .6 * Math.abs(stick[0]))], a = 2 * Math.PI * g.freq * t, ramp = Math.min(1, t / .4) * stick[3], wave = [1, Math.sin(a), Math.cos(a), Math.sin(2 * a), Math.cos(2 * a)]
    if (Math.abs(e[2]) > .02) ref = s[2]
    s[2] = wrap(s[2] - ref); for (let i = 3; i < 6; i++) s[i] /= 10
    for (let j = 0; j < nu; j++) {
      let u = 0
      for (let h = 0; h < 5; h++) { let W = g[WAVES[h]][j]; if (D) W += e[0] * D[0][h][j] + e[1] * D[1][h][j] + e[2] * D[2][h][j]; u += W * wave[h] }
      u = home[j] + ramp * u
      if (fb) for (let i = 0; i < 6; i++) u += fb[j][i] * clip(s[i], -1, 1)
      c[j] = clip(u, L.lo[j], L.hi[j])
    }
    let A = 0
    const tq = new Float64Array(nu), t0 = d.time
    for (let n = 0; n < nsub; n++) {
      if (pull) tug()
      mj.mj_step(m, d); sure()
      for (let j = 0; j < nu; j++) { const T = clip(f[j] - L.stall[j] / L.speed[j] * v[L.dadr[j]], -L.stall[j], L.stall[j]); tq[j] += T * T / nsub; if (L.amps) A += L.amps[j] * (L.idle + (1 - L.idle) * Math.abs(T) / full[j]) / nsub }
    }
    k++; all++; P = [P[1], read()]
    let sane = d.time > t0
    for (let i = 0; i < nq; i++) sane = sane && Number.isFinite(q[i])
    if (!sane) { stand(mark, face); return }  // the engine gave up: start again rather than show nonsense
    ampSum += A; ampN++; peak = Math.max(peak, A); for (let j = 0; j < nu; j++) heat[j] += (tq[j] - heat[j]) * TICK / 2
    // feet: who touches the world
    const i = all % 80
    for (const o of on) o[i] = 0
    if (feet.length) {
      const C = d.contact, n = C.size()
      for (let j = 0; j < n; j++) { const x = C.get(j), y = bodyOf[x.geom1], z = bodyOf[x.geom2]; x.delete(); touch(y, z); if (y && z) continue; feet.forEach((b, h) => { if (b === y + z) on[h][i] = 1 }) }
      C.delete()                              // a copy each time: without delete it leaks
      on.forEach((o, h) => { if (o[i] && !o[(i + 79) % 80] && !o[(i + 78) % 80]) step_(h) })
    }
    sure()
    for (const b of balls) if (b.end && all > b.end) { b.end = 0; q.set([-50, 3 * b.b, L.ball], b.q); v.fill(0, b.v, b.v + 6) }
    // where it is, how fast, still on its feet?
    const x = q[L.fq], y = q[L.fq + 1], S = posture()
    yaw = S[2]; trail.push([x, y]); if (trail.length > 51) trail.shift()
    if (k % 25 === 0) { walked += Math.hypot(x - mark[0], y - mark[1]); mark = [x, y] }
    const up = Math.cos(S[0]) * Math.cos(S[1]), z = q[L.fq + 2], ok = up > .5 && z > .45 * L.height && (z < 2.2 * L.height + .05 || all < calm)
    if (pull) { calm = all + 50; by = null }
    if (up > .9 && !down) { faces.push(yaw); if (faces.length > 30) faces.shift(); face = faces[0] }
    if (won && all >= won && !bad && !down) { ui.say(`${stood(hits)} The last one weighed ${grams(top)}, more than ${MOST} times the robot. The robot wins.`, 7000); thrown = hits = won = 0; by = null }
    if (ok || pull) bad = 0
    else if (!down && ++bad > 15) { down = all + 100; ui.say(fell(t) + ' Putting it back on its feet.', by ? 6000 : 3000) }
    if (down && all >= down) stand([x, y], face)
    if (all % 10 === 0) paint()
  }
  function paint() {
    const n = trail.length - 1, a = trail[0], b = trail[n]
    if (n < 1) return
    const share = 1 - Math.exp(-k * TICK / 2), amps = ampN ? ampSum / ampN : 0
    let hot = 0
    load = 0; ampSum = ampN = 0
    for (let j = 0; j < nu; j++) { const x = Math.sqrt(heat[j] / share) / full[j]; if (x > load) { load = x; hot = j } }
    ui.meters({speed: Math.hypot(b[0] - a[0], b[1] - a[1]) / n / TICK, way: walked, amps: L.amps ? amps : null, peak, load, servo: L.names[hot]})
  }
  const face_ = () => { const h = new Set(held.values()); ui.pad({can, on: cruise ? new Set(['f']) : h, going: cruise || h.size > 0}) }
  const WHAT = {b: 'walk back', l: 'turn', r: 'turn', sl: 'step sideways', sr: 'step sideways'}

  stand(); now = pose(P[1], nb)
  // the wider it stands for its height, the heavier the first ball: a push it feels, not one that knocks it over
  {
    const X = look.feet.map(h => h.at[0]), Y = look.feet.map(h => h.at[1]), w = X.length ? Math.min(Math.max(...X) - Math.min(...X), Math.max(...Y) - Math.min(...Y)) / 2 / L.height : 0, k_ = clip(8 * w - 2, 1, 6)
    light = m.body_mass[L.balls[0]] * k_
  }
  // a plate for the extra weight: where the back is highest, as wide as fits
  {
    const T = now[root], under = (x, y) => { const h = scene.cast(look.parts, now, [T[12] + x, T[13] + y, 9], [0, 0, -1], root); return h ? h.p[2] : null }
    let r = .17 * look.size, top = under(0, 0)
    for (let i = 0; i < 9 && top !== null; i++) {
      const cs = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => under(a * r, b * r * .7))
      if (cs.every(z => z !== null && Math.abs(z - top) < .12 * look.size)) { top = Math.max(top, ...cs); break }
      r *= .8
    }
    if (top !== null) {
      const I = TR([0, 0, 0], [1, 0, 0, 0]), inv = new Float32Array(16), o = rotT(T, [0, 0, top - T[14]])
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) inv[j * 4 + i] = T[i * 4 + j]
      inv[12] = o[0]; inv[13] = o[1]; inv[14] = o[2]; inv[15] = 1
      slab = kg => { const h = kg / 4000 / (4 * r * r * .7) / 2 + .0015; I[0] = r; I[5] = r * .7; I[10] = h; I[14] = h; return mul(inv, I) }
    }
  }
  face_()

  const S = {
    get can() { return can }, get cruise() { return cruise }, get height() { return L.height },
    press(id, to) {                           // id: the key or finger, to: f b l r sl sr, or null when it is let go
      if (to && !can[to]) { ui.say(ui.learning?.() ? `It is still learning to ${WHAT[to]}.` : `This robot has not learned to ${WHAT[to]}.`, 2200); return }
      if (to) { if (held.get(id) === to) return; held.set(id, to); cruise = false } else if (!held.delete(id)) return
      face_()
    },
    release() { held.clear(); face_() }, go() { cruise = !(cruise || held.size); held.clear(); face_() },
    /** The same walk with steering added: it takes effect without a stumble. */
    learned(gait) { setGait({...gait}); face_() },
    advance(gap) { acc += Math.min(gap, .1); while (acc >= TICK) { acc -= TICK; tick() } },       // after a stall it does not race to catch up
    run(sec) { for (let i = 0; i < Math.round(sec / TICK); i++) tick() },
    state: () => (sure(), {t: k * TICK, x: q[L.fq], y: q[L.fq + 1], z: q[L.fq + 2], yaw, stick: [...stick], down: !!down, walked, peak, load, pull: pull && pull.F, bytes: q.buffer.byteLength}),
    /** What to draw now. */
    frame() {
      now = pose(P[0], nb, P[1], clip(acc / TICK, 0, 1))
      if (scene.view && pull) { const e = scene.view.eye, r = scene.ray(pull.x, pull.y), p = pull.p, n = scene.view.z, to = plus(e, r, dot(sub(p, e), n) / dot(r, n)); to[2] = Math.max(to[2], .01); pull.to = to }
      const M = now[root], things = prints.filter(p => all - p.t < 420).map(p => { const k = .03 * look.size * Math.min(1, 3 * (1 - (all - p.t) / 420)); return {flat: true, mesh: print, c: [.66, .66, .65], M: new Float32Array([k, 0, 0, 0, 0, k, 0, 0, 0, 0, 1, 0, p.x, p.y, .0006, 1])} })
      for (const b of balls) if (b.end) things.push({M: mul(now[b.b], new Float32Array([b.k, 0, 0, 0, 0, b.k, 0, 0, 0, 0, b.k, 0, 0, 0, 0, 1])), mesh: mBall, c: ORANGE})
      if (slab && extra) things.push({M: mul(M, slab(extra)), mesh: mBox, c: [.33, .37, .43]})
      return {actors: [{parts: look.parts, M: now}], things, aim: [M[12], M[13], clip(M[14], .5 * L.height, 1.6 * L.height) * .75], follow: pull ? 1.2 : 6}
    },
    /** The rubber band on the screen: {from, to, newton, share} or null. */
    band() { if (!pull || !scene.view) return null; const [x, y] = scene.onto(pull.p); return {from: [x, y], to: [pull.x, pull.y], newton: pull.F || 0, share: (pull.F || 0) / (pull.max || 1)} },
    foot: (h, i) => on[h][(all + 1 + i) % 80],
    pick(x, y) { return now && scene.view && scene.cast(look.parts, now, scene.view.eye, scene.ray(x, y)) },
    grab(x, y, e) {
      if (pull || !now || e.button) return false
      const R = e.pointerType === 'touch' ? 16 : 5
      let h = null
      for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) if ((h ||= S.pick(x + a * R, y + b * R))) break
      if (!h) return false
      pull = {id: e.pointerId, b: h.b, l: rotT(now[h.b], sub(h.p, at(now[h.b]))), p: h.p, x, y, to: null, F: 0, max: 1}
      return true
    },
    move(x, y, e, busy) { if (pull && pull.id === e.pointerId) { pull.x = x; pull.y = y; return true } if (!busy && e.pointerType !== 'touch') hover = [x, y]; return false },
    drop(e) { if (!pull || pull.id !== e.pointerId) return false; sure(); xf.fill(0); pull = null; return true },
    get holding() { return !!pull },
    hovering() { if (!hover) return null; const h = !!S.pick(...hover); hover = null; return h },
    throwBall(from) {                         // at the trunk, about as fast as a child would for its size. The sides, too, are the same for everybody
      sure()
      if (down || won || all < air) return
      const n = thrown++, b = balls[n % balls.length], i = b.b, kg = light * HEAVIER ** n, r = Math.cbrt(kg / 5030), g = m.body_geomadr[i]
      if (from == null) from = yaw + .9 + 2.4 * n
      // solid rubber, 1.2 g in a cubic centimetre: one sees what it weighs
      m.body_mass[i] = kg; m.body_inertia.fill(.4 * kg * r * r, 3 * i, 3 * i + 3); m.geom_size[3 * g] = m.geom_rbound[g] = r; m.geom_aabb.fill(r, 6 * g + 3, 6 * g + 6); m.bvh_aabb.fill(r, 6 * m.body_bvhadr[i] + 3, 6 * m.body_bvhadr[i] + 6)
      mj.mj_setConst(m, spare); views()
      Object.assign(b, {kg, k: r / L.ball, hit: false, end: all + 300})
      const V = 2.6 * Math.sqrt(G9 * L.height), far = 2.2 * look.size + 3 * r, T = far / V, X = q[L.fq], Y = q[L.fq + 1], Z = q[L.fq + 2], x = X + far * Math.cos(from), y = Y + far * Math.sin(from), z = Math.max(Z + .25 * look.size, 2 * r)
      air = all + T / TICK                    // one in the air at a time: who holds Enter throws thirty in a second, and the three balls would be taken away before they arrive, a heavier one each time
      q.set([x, y, z, 1, 0, 0, 0], b.q); v.set([(X - x) / T + v[L.fv], (Y - y) / T + v[L.fv + 1], (Z - z) / T + G9 * T / 2, 0, 0, 0], b.v)
      for (const A of P) A.set([x, y, z, 1, 0, 0, 0], i * 7)
      ui.say(`Ball ${n + 1}, ${grams(kg)}`, 1200)
    },
    /** weight: 0..100 % of its own on its back; grip: friction; motor: % of full strength. Returns the words for the label. */
    tune(name, x) {
      if (name === 'weight') {
        extra = x / 100 * L.mass
        const s = (was.mass + extra) / was.mass
        m.body_mass[root] = was.mass + extra; for (let i = 0; i < 3; i++) m.body_inertia[3 * root + i] = was.inertia[i] * s
        mj.mj_setConst(m, spare); views()
        return !x ? 'none' : extra < 1 ? '+' + Math.round(extra * 1000) + ' g' : '+' + extra.toFixed(2) + ' kg'
      }
      if (name === 'grip') { const F = m.geom_friction; bodyOf.forEach((b, i) => { if (!isBall.has(b)) F[3 * i] = x }); return (x < .45 ? 'ice, ' : x > 1 ? 'rubber, ' : '') + (+x).toFixed(2) }
      const s = x / 100, A = m.actuator_gainprm, B = m.actuator_biasprm, C = m.actuator_forcerange
      for (let j = 0; j < nu; j++) { A[j * ng] = was.gain[j * ng] * s; B[j * ng + 1] = was.bias[j * ng + 1] * s; C[2 * j] = was.force[2 * j] * s; C[2 * j + 1] = was.force[2 * j + 1] * s }
      return x + '%'
    },
    end() { for (const o of [spare, d, m]) o.delete() },
  }
  return S
}
