/* Eight seconds to keep: the drawing, how it gets up, how it falls over while it learns, and how it walks. The page
   films its own
   canvas, at a size of its own, upright or wide; nothing is uploaded.  (MIT) */
import {createRise} from './rise.js'
import {clamp, ease, lerp, place, wrap} from './math.js'
import {WORLD} from './rig.js'

export const LONG = 8
// the crowd, before and after: seconds of their time, and how fast these pass
const CROWD = [[3.2, 2.3], [4.7, 3.7]]
export const SIZES = {tall: [720, 1280], wide: [1280, 720]}
export const KINDS = ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1.4d0028', 'video/mp4;codecs=avc1.42E01F',
  'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']
const $ = id => document.getElementById(id)
const ADDRESS = 'abdumutalipabay0.github.io/itwalks/draw'
/** The first kind that this browser can write. */
export const kind = () => typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream
  ? null
  : KINDS.find(k => MediaRecorder.isTypeSupported(k)) || null

/** tools: what the page lends: {T, clay, stage, board, set, hero, load, beside, crowdAim, flag, draw, mould, done,
    tenths}. */
export function createFilm(tools) {
  const {T, clay, stage, board, set, hero, load, beside, crowdAim, flag, draw, mould, done, tenths, say} = tools
  const me = {state: 'idle', shape: 'wide', t: 0, file: null}
  const reel = $('reel')
  const clip = $('clip')
  const g = reel.getContext('2d', {alpha: false})
  const type = kind()
  const touch = matchMedia('(hover: none)').matches
  const yaw = hero.faces < 0 ? Math.PI : 0
  let rise = null
  let actor = null
  let crowd = null
  let recorder = null
  let parts = []
  let url = null
  let run = 0
  let follow = null
  let W = 1280
  let H = 720
  // 'rise', 'learn', 'walk', and when that began
  let part = 'rise'
  let since = 0
  /** The picture is as large as the room between the sentence above and the buttons below. */
  const frame = () => {
    const f = reel.parentElement
    const rows = [...document.querySelectorAll('#film .row')].map(r => r.getBoundingClientRect().top)
    const top = $('say').getBoundingClientRect().bottom + 20
    const low = Math.min(...rows) - 26
    const k = Math.min((innerWidth - 56) / W, (low - top) / H)
    f.style.width = `${Math.round(W * k)}px`
    f.style.height = `${Math.round(H * k)}px`
    f.style.top = `${Math.round((top + low) / 2)}px`
  }
  const tidy = () => {
    run++
    if (recorder && recorder.state !== 'inactive') {
      recorder.onstop = null
      recorder.stop()
    }
    recorder = null
    parts = []
    if (url) URL.revokeObjectURL(url)
    url = null
    clip.pause()
    clip.removeAttribute('src')
    clip.hidden = true
    $('save').hidden = $('share').hidden = true
    actor?.delete()
    crowd?.delete()
    actor = crowd = null
  }
  me.again = async shape => {
    tidy()
    const mine = run
    me.shape = shape
    me.file = null
    me.state = 'set'
    for (const k of ['tall', 'wide']) $(k).setAttribute('aria-pressed', k === shape)
    if (!type) {
      say(T.nofilm)
      return
    }
    ;
    ;;
    [W, H] = SIZES[shape]
    reel.width = W
    reel.height = H
    const fine = touch ? 1 : 1.5
    set.width = W * fine
    set.height = H * fine      // drawn larger and made smaller: smoother edges
    reel.hidden = false
    frame()
    say(T.filming)
    $('bar').style.width = 0
    const L = await load()
    const live = hero.live || await L.engine.live(hero.robot, hero.gait)
    if (mine !== run) return
    g.imageSmoothingQuality = 'high'
    stage.dpr = 1
    stage.size(W, H)
    const all = board.strokes.flatMap(s => s.pts)
    const b = [Math.min(...all.map(p => p[0])), Math.min(...all.map(p => p[1])), Math.max(...all.map(p => p[0])),
      Math.max(...all.map(p => p[1]))]
    const w = b[2] - b[0]
    const h = b[3] - b[1]
    const mid = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]
    const above = stage.fit({
      t: [...mid, 0], w: w + .06, h: h + .06, az: -Math.PI / 2, el: Math.PI / 2,
      rect: shape === 'tall' ? [.1, .25, .9, .78] : [.2, .26, .8, .88]
    })
    above.d = Math.max(above.d, 1.9)
    board.size([mid[0] - w, mid[1] - h, 2 * w, 2 * h].map((v, i) => i < 2 ? v - .3 : v + .6))
    board.away()
    board.pen.shown = 0
    stage.set(() => above)
    stage.up = 0
    stage.gone = 0
    stage.label = [0, 1, 0, 0]
    actor = L.createActor(L.engine, live, hero.puppet)
    actor.stand(0, 0, yaw)
    follow = {x: 0, y: 0, yaw}
    part = 'rise'
    since = 0
    hero.puppet.hidden = false
    const {first, last} = hero.lessons || {}
    if (first && last && last !== first) {
      crowd = L.createShow({engine: L.engine, live, rig: hero.rig, count: 9, dir: hero.faces, times: CROWD})
      crowd.onTry(first)
    }
    const side = beside(hero, () => [0, 0, yaw], {side: 74, asp: W / H, rect: rect(shape)})
    rise = createRise({
      stage, board, made: hero, puppet: hero.puppet, frame: hero.frame, beside: () => side, wait: .22, seconds: .92,
      late: .7
    })
    me.t = 0
    me.led = false
    parts = []
    me.step(0)
    recorder = new MediaRecorder(reel.captureStream(60), {mimeType: type, videoBitsPerSecond: 6.5e6})
    recorder.ondataavailable = e => { if (e.data.size) parts.push(e.data) }
    recorder.onstop = () => { if (mine === run) ready() }
    recorder.start(500)
    me.state = 'film'
  }
  const rect = s => s === 'tall' ? [0, .2, .96, .78] : [.24, .24, .84, .82]
  function ready() {
    const name = `${hero.name.replace(/[^\p{L}\p{N} -]/gu, '').replace(/\s+/g, ' ').trim() || 'creature'}.${type.startsWith('video/mp4') ? 'mp4' : 'webm'}`
    me.file = new File(parts, name, {type: type.split(';')[0]})
    url = URL.createObjectURL(me.file)
    me.state = 'ready'
    clip.src = url
    clip.hidden = false
    reel.hidden = true
    clip.play().catch(() => {})
    say(T.done)
    $('bar').style.width = 0
    const s = $('save')
    s.href = url
    s.download = name
    s.hidden = false
    const can = touch && navigator.canShare?.({files: [me.file]})
    $('share').hidden = !can
    if (can) s.hidden = true
    mould(can ? $('share') : s)
    frame()
  }
  $('share').onclick = () => navigator.share({files: [me.file], title: hero.name}).catch(() => {})
  /** why: a sentence for the page, if it did not end as it should. */
  me.close = why => {
    removeEventListener('visibilitychange', hidden)
    tidy()
    me.state = 'idle'
    reel.hidden = false
    hero.puppet.hidden = false
    done(why)
  }
  const hidden = () => { if (document.hidden && /film|set/.test(me.state)) me.close(T.hidden) }
  addEventListener('visibilitychange', hidden)
  /** One or two large lines in the upper corner, as on the page. */
  function large(lines, shown) {
    const tall = me.shape === 'tall'
    const pad = tall ? 44 : 48
    const font = px => `880 ${px}px Onest`
    let px = tall ? 84 : 76
    g.font = font(px)
    px *= Math.min(1, (W - 2 * pad) / Math.max(...lines.map(l => g.measureText(l).width * .96)))
    g.font = font(px)
    g.letterSpacing = `${-.045 * px}px`
    g.globalAlpha = shown
    lines.forEach((l, i) => g.fillText(l, pad - 3, (tall ? 128 : 96) + i * px + (1 - shown) * 12))
    g.globalAlpha = 1
  }
  function write() {
    const tall = me.shape === 'tall'
    const pad = tall ? 44 : 48
    const low = H - (tall ? 58 : 36)
    const s = tall ? 27 : 24
    g.fillStyle = '#2b1d24'
    g.textBaseline = 'alphabetic'
    g.textAlign = 'left'
    const shown = ease(clamp((me.t - since - .1) / .3))
    if (part === 'learn') large([T.try(Math.max(1, crowd.tries)), T.best(tenths(crowd.best))], shown)
    if (part === 'walk') large([hero.name], shown)
    g.letterSpacing = '-0.5px'
    g.font = `880 ${s * 1.12}px Onest`
    const k = g.measureText('itwalks').width
    g.fillText('itwalks', pad, low)
    g.globalAlpha = .78
    g.font = `600 ${s * .86}px Onest`
    g.fillText(ADDRESS, pad + k + 14, low)
    g.globalAlpha = 1
    g.letterSpacing = '0px'
  }
  const next = name => {
    part = name
    since = me.t
  }
  /** Beside it, and along with it. */
  const along = (dt = 0) => {
    const k = 1 - Math.exp(-dt * 7)
    follow.x = lerp(follow.x, (actor.x + actor.vx / 7) * WORLD, k)
    follow.y = lerp(follow.y, (actor.y + actor.vy / 7) * WORLD, k)
    follow.yaw += wrap(actor.yaw - follow.yaw) * (1 - Math.exp(-dt * 1.15))
    return beside(hero, () => [follow.x, follow.y, follow.yaw], {asp: W / H, rect: rect(me.shape)})
  }
  me.step = dt => {
    if (me.state !== 'film' && me.state !== 'set' || !rise || me.state === 'set' && dt) return
    me.t += dt
    stage.step(dt)
    board.step(dt)
    const out = []
    const r = hero.rig.size
    const big = Math.max(1.05, 1.25 * Math.max(r.front - r.back, r.high - r.low))
    if (part === 'rise') {
      rise.step(dt)
      if (rise.landed && !since) since = me.t
      out.push(...board.things({eyes: me.t < .77}))
      if (rise.landed && me.t > since + .25) {
        next(crowd ? 'learn' : 'walk')
        if (crowd) stage.go(crowdAim(hero, crowd), .6)
      }
    }
    if (part === 'learn') {
      // the first tries, and then the last ones
      if (crowd.shown === 1) crowd.onTry({...hero.lessons.last, tries: Math.max(300, hero.lessons.last.tries)})
      crowd.step(dt)
      hero.puppet.hidden = crowd.shown > 0
      out.push(...draw(crowd.actors.map(a => a.puppet)))
      const dir = hero.faces
      flag(out, dir * crowd.flag * WORLD, -.3, crowd.flagLift, crowd.flagSize)
      stage.ruler = [0, dir * WORLD, -.62, 3.4]
      stage.label = [-1.06, .37, 12, Math.min(1, stage.label[3] + dt * 4)]
      if (crowd.shown > 1 && me.t - since > 2.8) next('walk')
    }
    if (part === 'walk') {
      if (!me.led) {
        me.led = true
        hero.puppet.hidden = false
        actor.stand(0, 0, yaw)
        hero.puppet.out = place([0, 0, 0])
        stage.go(along, crowd ? .8 : 1.2)
      }
      const drift = hero.gait.drive ? clamp(-1.4 * wrap(actor.yaw - yaw), -1, 1) : 0
      actor.step(dt, [1, 0, drift, 1])
      if (actor.fallen > 1) actor.getUp(.55)
      actor.pose(dt, {calm: me.t - since < 2 ? 'glad' : 'calm'})
      stage.label = [-1.06, .37, 12, Math.max(0, stage.label[3] - dt * 3)]
      stage.up = 1
    }
    out.push(...draw([hero.puppet]))
    const c = stage.cam.t
    const m = part === 'walk'
      ? [follow.x, follow.y, big * 1.15, .5]
      : part === 'learn' ? [c[0], c[1] + .35, 2.1, .6] : [0, 0, big * 1.15, .5]
    stage.picture({
      things: out, near: stage.up < .5 ? [0, 0, Math.max(stage.wide, stage.high, 2) * .56, .2] : m, ink: stage.up < .9,
      time: me.t
    })
    g.drawImage(set, 0, 0, W, H)
    write()
    $('bar').style.width = `${clamp(me.t / LONG) * 100}%`
    if (me.t >= LONG && me.state === 'film') {
      me.state = 'cut'
      recorder.stop()
    }
  }
  me.frame = frame
  return me
}
