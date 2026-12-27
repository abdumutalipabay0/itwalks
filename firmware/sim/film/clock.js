/* For the film: time in this page goes on only when the film says so, 1/30 s for each picture. Timers, frames, and the moves of the style sheet. In front of every other script.  (MIT) */
{
  let now = 0, id = 0; const due = new Map(), frames = new Map(), real = {setTimeout: window.setTimeout.bind(window)}
  performance.now = () => now; const D = Date.now(); Date.now = () => D + now
  window.setTimeout = (f, ms = 0, ...a) => { due.set(++id, {at: now + Math.max(+ms || 0, 1), f, a}); return id }
  window.setInterval = (f, ms = 0, ...a) => { due.set(++id, {at: now + Math.max(+ms || 0, 4), f, a, every: Math.max(+ms || 0, 4)}); return id }
  window.clearTimeout = window.clearInterval = i => { due.delete(i) }
  window.requestAnimationFrame = f => { frames.set(++id, f); return id }; window.cancelAnimationFrame = i => { frames.delete(i) }
  window.real = real
  window.tick = ms => {
    const end = now + ms
    for (;;) { let k = null, x = null; for (const [i, d] of due) if (d.at <= end && (!x || d.at < x.at)) { k = i; x = d } if (!x) break; now = Math.max(now, x.at); if (x.every) x.at += x.every; else due.delete(k); x.f(...x.a) }
    now = end; const all = [...frames.values()]; frames.clear(); for (const f of all) f(now)
    for (const a of document.getAnimations()) { if (a.playState === 'running') a.pause(); a.t = (a.t ?? 0) + ms; const e = a.effect.getComputedTiming().endTime; if (a.t >= e) a.finish(); else a.currentTime = a.t }
  }
}
