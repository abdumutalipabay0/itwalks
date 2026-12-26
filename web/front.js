/* The front page: films start when they come into view, and the command goes to the clipboard.  (MIT) */
(() => {
  const dark = matchMedia('(prefers-color-scheme:dark)'), calm = matchMedia('(prefers-reduced-motion:reduce)'), stages = [...document.querySelectorAll('.stage[data-film]')]
  const film = s => `${s.dataset.film}${dark.matches ? '-dark' : ''}.mp4`
  const see = new IntersectionObserver(all => { for (const {target: s, isIntersecting: near} of all) near ? play(s) : s.querySelector('video')?.pause() }, {rootMargin: '80px'})

  function play(s) {
    if (s.classList.contains('live')) return
    let v = s.querySelector('video')
    if (!v) {
      v = Object.assign(document.createElement('video'), {muted: true, loop: true, playsInline: true, preload: 'auto', tabIndex: -1})
      v.setAttribute('aria-hidden', 'true')
      v.addEventListener('timeupdate', () => { if (v.currentTime > 0 && v.videoWidth) s.classList.add('on') })      // the still is its first picture: nobody sees the change
      v.addEventListener('error', () => s.classList.remove('on'))
      v.src = film(s)
      s.querySelector('picture').after(v)
    }
    v.play().catch(() => {})             // a phone that saves power says no: the still stays
  }
  function begin() {
    see.disconnect()
    for (const s of stages) { s.querySelector('video')?.remove(); s.classList.remove('on'); if (!calm.matches) see.observe(s) }
  }
  document.readyState === 'complete' ? begin() : addEventListener('load', begin)      // the words and stills come first
  for (const m of [dark, calm]) m.addEventListener('change', begin)

  for (const b of document.querySelectorAll('[data-copy]')) b.onclick = async () => {
    const text = document.querySelector(b.dataset.copy)
    try { await navigator.clipboard.writeText(text.textContent); b.textContent = 'Copied' } catch { getSelection().selectAllChildren(text); b.textContent = 'Selected' }
    setTimeout(() => { b.textContent = 'Copy' }, 1600)
  }
})()
