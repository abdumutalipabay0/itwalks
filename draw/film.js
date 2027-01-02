/* Seven seconds to keep: the drawing, how it gets up, and how it walks. The page films its own canvas, at a size of its own, upright or wide; nothing is uploaded.  (MIT) */
import {createRise} from './rise.js'
import {clamp, ease, lerp, place, wrap} from './math.js'
import {WORLD} from './rig.js'

export const LONG = 7, SIZES = {tall: [720, 1280], wide: [1280, 720]}, KINDS = ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1.4d0028', 'video/mp4;codecs=avc1.42E01F', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']
const $ = id => document.getElementById(id), ADDRESS = 'abdumutalipabay0.github.io/itwalks/draw'
/** The first kind that this browser can write. */
export const kind = () => typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream ? null : KINDS.find(k => MediaRecorder.isTypeSupported(k)) || null

export function createFilm({T, clay, stage, board, set, hero, load, beside, draw, mould, done}) {
  const me = {state: 'idle', shape: 'wide', t: 0, file: null}, reel = $('reel'), clip = $('clip'), g = reel.getContext('2d', {alpha: false}), type = kind()
  let rise = null, actor = null, recorder = null, parts = [], url = null, run = 0, follow = null, W = 1280, H = 720, led = false
  const say = t => { const p = $('say'); p.textContent = t; p.classList.remove('off') }
  const frame = () => { const f = reel.parentElement, small = innerWidth < 701, room = [innerWidth - (small ? 64 : 420), innerHeight - (small ? 250 : 190)], k = Math.min(room[0] / W, room[1] / H); f.style.width = `${Math.round(W * k)}px`; f.style.height = `${Math.round(H * k)}px` }
  const tidy = () => { run++; if (recorder && recorder.state !== 'inactive') { recorder.onstop = null; recorder.stop() } recorder = null; parts = []; if (url) URL.revokeObjectURL(url); url = null; clip.pause(); clip.removeAttribute('src'); clip.hidden = true; $('save').hidden = $('share').hidden = true; actor?.delete(); actor = null }
  me.again = async shape => {
    tidy(); const mine = run; me.shape = shape; me.file = null; me.state = 'set'; for (const k of ['tall', 'wide']) $(k).setAttribute('aria-pressed', k === shape)
    if (!type) { say(T.nofilm); return }
    [W, H] = SIZES[shape]; reel.width = W; reel.height = H; const fine = matchMedia('(hover: none)').matches ? 1 : 1.5; set.width = W * fine; set.height = H * fine;      // drawn larger and made smaller: smoother edges
    reel.hidden = false; frame(); say(T.filming); $('bar').style.width = 0
    const L = await load(), live = hero.live || await L.engine.live(hero.robot, hero.gait); if (mine !== run) return
    g.imageSmoothingQuality = 'high'; stage.dpr = 1; stage.size(W, H); const all = board.strokes.flatMap(s => s.pts), b = [Math.min(...all.map(p => p[0])), Math.min(...all.map(p => p[1])), Math.max(...all.map(p => p[0])), Math.max(...all.map(p => p[1]))], w = b[2] - b[0], h = b[3] - b[1], mid = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]
    const above = stage.fit({t: [...mid, 0], w: w + .06, h: h + .06, az: -Math.PI / 2, el: Math.PI / 2, rect: shape === 'tall' ? [.1, .25, .9, .78] : [.2, .26, .8, .88]}); above.d = Math.max(above.d, 1.9)
    board.size([mid[0] - w, mid[1] - h, 2 * w, 2 * h].map((v, i) => i < 2 ? v - .3 : v + .6)); board.away(); board.pen.shown = 0; stage.set(() => above); stage.up = 0; stage.gone = 0; stage.label = [0, 1, 0, 0]
    actor = L.createActor(L.engine, live, hero.puppet); const yaw = hero.faces < 0 ? Math.PI : 0; actor.stand(0, 0, yaw); follow = {x: 0, y: 0, yaw}; led = false; const side = beside(hero, () => [0, 0, yaw], {side: 74, asp: W / H, rect: rect(shape)}); rise = createRise({stage, board, made: hero, puppet: hero.puppet, frame: hero.frame, beside: () => side, wait: .26, seconds: 1.05, late: .95})
    me.t = 0; parts = []; me.step(0); recorder = new MediaRecorder(reel.captureStream(60), {mimeType: type, videoBitsPerSecond: 6.5e6}); recorder.ondataavailable = e => { if (e.data.size) parts.push(e.data) }; recorder.onstop = () => { if (mine === run) ready() }; recorder.start(500); me.state = 'film'
  }
  const rect = s => s === 'tall' ? [0, .2, .96, .78] : [.24, .24, .84, .82]
  function ready() {
    const name = `${hero.name.replace(/[^\p{L}\p{N} -]/gu, '').trim() || 'creature'}.${type.startsWith('video/mp4') ? 'mp4' : 'webm'}`; me.file = new File(parts, name, {type: type.split(';')[0]}); url = URL.createObjectURL(me.file); me.state = 'ready'
    clip.src = url; clip.hidden = false; reel.hidden = true; clip.play().catch(() => {}); say(T.done); $('bar').style.width = 0
    const s = $('save'); s.href = url; s.download = name; s.hidden = false; const can = matchMedia('(hover: none)').matches && navigator.canShare?.({files: [me.file]}); $('share').hidden = !can; if (can) s.hidden = true; mould()
  }
  $('share').onclick = () => navigator.share({files: [me.file], title: hero.name}).catch(() => {})
  me.close = () => { tidy(); me.state = 'idle'; reel.hidden = false; done() }
  function write() {
    const tall = me.shape === 'tall', pad = tall ? 44 : 48, y = tall ? 128 : 96; g.fillStyle = '#2b1d24'; g.textBaseline = 'alphabetic'; g.textAlign = 'left'
    let px = tall ? 84 : 76; g.font = `880 ${px}px Onest`; const w = g.measureText(hero.name).width * .96, room = W - 2 * pad; if (w > room) px *= room / w; g.font = `880 ${px}px Onest`; g.letterSpacing = `${-.045 * px}px`; const a = ease(clamp((me.t - 2.5) / .35)); if (a > 0) { g.globalAlpha = a; g.fillText(hero.name, pad - 3, y + (1 - a) * 12); g.globalAlpha = 1 }
    const s = tall ? 27 : 24; g.letterSpacing = '-0.5px'; g.font = `880 ${s * 1.12}px Onest`; const k = g.measureText('itwalks').width; g.fillText('itwalks', pad, H - (tall ? 58 : 36)); g.globalAlpha = .78; g.font = `600 ${s * .86}px Onest`; g.fillText(ADDRESS, pad + k + 14, H - (tall ? 58 : 36)); g.globalAlpha = 1; g.letterSpacing = '0px'
  }
  me.step = dt => {
    if (me.state !== 'film' && me.state !== 'set' || !rise) return; if (me.state === 'set' && dt) return
    me.t += dt; stage.step(dt); board.step(dt); const out = [], yaw = hero.faces < 0 ? Math.PI : 0, r = hero.rig.size, big = Math.max(1.05, 1.25 * Math.max(r.front - r.back, r.high - r.low))
    if (!rise.landed || me.t < rise.landedAt + .22) { rise.step(dt); if (rise.landed && !rise.landedAt) rise.landedAt = me.t; out.push(...board.things({eyes: me.t < 1.02})) } else {
      if (!led) { led = true; actor.stand(0, 0, yaw); hero.puppet.out = place([0, 0, 0]); stage.go((d = 0) => { const k = 1 - Math.exp(-d * 7); follow.x = lerp(follow.x, (actor.x + actor.vx / 7) * WORLD, k); follow.y = lerp(follow.y, (actor.y + actor.vy / 7) * WORLD, k); follow.yaw += wrap(actor.yaw - follow.yaw) * (1 - Math.exp(-d * 1.15)); return beside(hero, () => [follow.x, follow.y, follow.yaw], {asp: W / H, rect: rect(me.shape)}) }, 1.2) }
      const drift = hero.gait.drive ? clamp(-1.4 * wrap(actor.yaw - yaw), -1, 1) : 0; actor.step(dt, [1, 0, drift, 1]); if (actor.fallen > 1) actor.getUp(.55); actor.pose(dt, {calm: me.t < 4.5 ? 'glad' : 'calm'}); stage.up = 1
    }
    out.push(...draw([hero.puppet])); const m = led ? [follow.x, follow.y] : [0, 0]; stage.picture({things: out, near: stage.up < .5 ? [0, 0, Math.max(stage.wide, stage.high, 2) * .56, .2] : [m[0], m[1], big * 1.15, .5], ink: stage.up < .9, time: me.t})
    g.drawImage(set, 0, 0, W, H); write(); $('bar').style.width = `${clamp(me.t / LONG) * 100}%`
    if (me.t >= LONG && me.state === 'film') { me.state = 'cut'; recorder.stop() }
  }
  me.frame = frame; addEventListener('visibilitychange', () => { if (document.hidden && me.state === 'film') me.close() })
  return me
}
