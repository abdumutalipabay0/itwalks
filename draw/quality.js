/* How much work a picture may be: as sharp as the machine can do smoothly.  (MIT)

   const q = createQuality({clay, stage, canvas, touch}); q.watch(ms) after every picture; q.level: 0 is the best one;
   q.slow: even the
   last one is not smooth */
const LEVELS = [
  {dpr: 2, looks: 20, slices: 1024, samples: 4, lens: true},
  {dpr: 1.5, looks: 14, slices: 1024, samples: 4, lens: true},
  {dpr: 1.25, looks: 12, slices: 768, samples: 4, lens: true}, {dpr: 1, looks: 9, slices: 768, samples: 4, lens: true},
  {dpr: .8, looks: 7, slices: 512, samples: 2, lens: false},
  {dpr: .62, looks: 5, slices: 512, samples: 2, lens: false},
  {dpr: .42, looks: 3, slices: 256, samples: 0, lens: false}
]
const LAST = LEVELS.length - 1

export function createQuality({clay, stage, canvas, touch, changed}) {
  const best = touch ? 1 : 0
  const me = {level: best, slow: false, fps: 60}
  const times = []
  let sum = 0
  let well = 0
  let most = touch ? 27 : 21.5
  let tried = false
  let test = null
  const {gl} = clay
  /** Puts the level to work. filming: then the film decides how large the picture is. */
  me.apply = (filming = false) => {
    const l = LEVELS[me.level]
    Object.assign(clay.how, {
      looks: l.looks, slices: l.slices, samples: Math.min(l.samples, gl.getParameter(gl.MAX_SAMPLES)), lens: l.lens
    })
    if (filming) return
    stage.dpr = Math.min(l.dpr, devicePixelRatio || 1)
    canvas.width = Math.round(innerWidth * stage.dpr)
    canvas.height = Math.round(innerHeight * stage.dpr)
    changed()
  }
  me.forget = () => { times.length = sum = 0 }
  const to = level => {
    me.level = level
    me.apply()
  }
  /** One long picture says nothing, because every computer has other things to do as well: the middle one of many
      counts. And a phone that saves its battery shows 30 pictures a second however little there is to do. So if less
      work does not make it faster, the good picture comes back and that speed is accepted. */
  me.watch = ms => {
    if (ms <= 0) return
    times.push(ms)
    sum += ms
    if (times.length < 8 || times.length < 50 && sum < 2500) return
    const mid = times.sort((a, b) => a - b)[times.length >> 1]
    me.fps = 1000 / mid
    me.slow = me.level === LAST && mid > 80
    me.forget()
    if (test) {
      if (mid < .85 * test.mid) {
        test = null
      } else if (test.n < 2 && me.level < LAST) {
        test.n++
        to(me.level + 1)
        return
      } else {
        most = Math.max(most, 1.2 * test.mid)
        to(test.from)
        test = null
        return
      }
    }
    const low = mid > most
    well = low ? 0 : well + 1
    if (low && me.level < LAST) {
      test = {mid, from: me.level, n: 1}
      to(Math.min(LAST, me.level + (mid > 70 ? 2 : 1)))
    } else if (well > 11 && me.level > best && !tried) {
      tried = true
      well = 0
      to(me.level - 1)
    }
  }
  return me
}
