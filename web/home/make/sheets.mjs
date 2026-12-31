/* The papers of the dog, from its own parts.md and build.md: the shopping list, the guide, and one page with both that anybody can open: "Start here.html" in the download, dog/NAME.html on the site.
   build.mjs takes the price from here, stills.mjs the small list on the floor, zips.mjs writes the pages.  (MIT) */

// ------------------------------------------------------------------ words
/** Takes the loud way of saying it out of a text. */
export const calm = t => t.replace(/[,:] \*\*nobody has built it yet\*\*\./gi, '.').replace(/\*\*Nobody has built (?:this dog|it) yet[.:]?\*\*[.:]? ?(\w)/g, (_, c) => c.toUpperCase()).replace(/Nobody has (?:printed or )?built this dog(?: yet)?\. /g, '')
export const loud = /nobody has (?:ever )?(?:printed|built)|first (?:one )?to build/i
const esc = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
/** One line of a text: bold, slanted, names of files, links. */
const line = t => esc(t).replace(/`([^`]+)`/g, (_, a) => `<code>${a.replace(/_/g, '_<wbr>')}</code>`).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[\s(])\*([^*\s][^*]*)\*(?=[\s).,:;]|$)/g, '$1<i>$2</i>').replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, a, b) => `<a href="${b}">${a}</a>`)
const cells = l => l.trim().replace(/^\||\|$/g, '').split('|').map(x => x.trim())

/** A text of the dog as HTML. head: how large its largest headline is; picture: name of a file -> where it is */
export function html(md, {picture = x => x, head = 2} = {}) {
  const out = [], L = md.replace(/\r/g, '').split('\n'); let i = 0, on = ''
  const list = k => { if (on !== k) { if (on) out.push(`</${on}>`); if (k) out.push(`<${k}>`); on = k } }
  while (i < L.length) {
    const l = L[i], t = l.trim(); let m
    if (!t) { let n = i + 1; while (n < L.length && !L[n].trim()) n++; if (!/^(\d+\.|-) /.test(L[n]?.trim() || '')) list(''); i++; continue }
    if ((m = t.match(/^(#+) (.+)$/))) { list(''); const h = Math.min(4, m[1].length - 1 + head - 1), step = m[2].match(/^(\d+)\. (.+)$/); out.push(`<h${h}>${step ? `<i class="n">${step[1]}</i>` : ''}${line(step ? step[2] : m[2])}</h${h}>`); i++; continue }
    if ((m = t.match(/^!\[([^\]]*)\]\(([^)]+)\)$/))) { list(''); out.push(`<img src="${picture(m[2])}" alt="${esc(m[1])}" loading="lazy">`); i++; continue }
    if (t.startsWith('```')) { list(''); const code = []; for (i++; i < L.length && !L[i].startsWith('```'); i++) code.push(L[i]); i++; out.push(`<pre>${esc(code.join('\n'))}</pre>`); continue }
    if (t.startsWith('|')) { list(''); const rows = []; for (; i < L.length && L[i].trim().startsWith('|'); i++) rows.push(cells(L[i])); const names = rows[0].some(Boolean) ? rows[0] : null, body = rows.slice(2); out.push(`<div class="wide"><table>${names ? `<tr>${names.map(c => `<th>${line(c)}</th>`).join('')}</tr>` : ''}${body.map(r => `<tr>${r.map(c => `<td>${line(c)}</td>`).join('')}</tr>`).join('')}</table></div>`); continue }
    if (/^<\/?(details|summary)/.test(t)) { list(''); out.push(t); i++; continue }
    if ((m = t.match(/^(\d+)\. (.+)$/))) { if (on !== 'ol') { list(''); out.push(`<ol start="${m[1]}">`); on = 'ol' } out.push(`<li>${line(m[2])}</li>`); i++; continue }
    if ((m = t.match(/^- (.+)$/))) { list('ul'); out.push(`<li>${line(m[1])}</li>`); i++; continue }
    list(''); const p = [t]; for (i++; i < L.length && L[i].trim() && !/^(#|\||!\[|```|- |\d+\. |<)/.test(L[i].trim()); i++) p.push(L[i].trim()); out.push(`<p>${p.map(line).join('<br>')}</p>`)
  }
  list(''); return out.join('\n')
}
/** The chapters of a text: [name, text] of every "## " */
const chapters = md => md.split(/^## /m).slice(1).map(s => [s.slice(0, s.indexOf('\n')).trim(), s.slice(s.indexOf('\n') + 1).trim()])

// ------------------------------------------------------------------ the shopping list
const num = t => { const m = t?.match(/\d+/); return m ? +m[0] : null }
/** What parts.md says one buys: {groups: [{title, extra: not in the sum, rows: [{name, note, link, count, packs, price, about, search}]}], text: what stands beside the tables, sum, servos: their price, hours} */
export function shopping(md) {
  const buy = chapters(md).find(c => /^Buy/.test(c[0]))[1].split('\n'), groups = [], text = []; let title = ''
  for (let i = 0; i < buy.length; i++) {
    const l = buy[i].trim(); if (!l) continue
    if (!l.startsWith('|')) { if (/^\*\*[^*]+\*\*$/.test(l)) title = l.replace(/\*/g, ''); else text.push([groups.length, l]); continue }
    const names = cells(l), col = r => names.findIndex(n => r.test(n)), [count, price, search, one, two] = [/needs|How many/, /Dollars/, /Search/, /Order 1/, /Order 2/].map(col), rows = []; i += 2
    for (; buy[i]?.trim().startsWith('|'); i++) {
      const c = cells(buy[i]), note = c.at(-1), link = note.match(/\(\[[^\]]*\]\(([^)]+)\)\)/)
      rows.push({name: c[0], note: note.replace(/\s*\(\[[^\]]*\]\([^)]+\)\)/, ''), link: link?.[1] || null, count: count < 0 ? '' : c[count].replace(/ spare$/, '').replace(/ \+ /, '+'), packs: one < 0 ? null : [num(c[one]), num(c[two])], price: num(c[price]), about: /about/.test(c[price]), search: search < 0 ? '' : c[search]})
    }
    i--; groups.push({title, extra: count < 0, rows}); title = ''
  }
  const say = r => { const m = md.match(r); return m ? m.slice(1).map(Number) : null }, all = say(/Together \*\*about (\d+) dollars/), priced = say(/add up to \*\*about (\d+) dollars/), guess = say(/We guess (\d+) to (\d+) dollars/)
  const hours = say(/prints in (\d+) hours/) || say(/, (\d+) hours on a plain printer/), more = say(/and (\d+) hours more/), servos = groups[0]?.rows.find(r => /servo\b/i.test(r.name))?.price
  if (!all && !(priced && guess) || !hours || !more || !servos) throw new Error('parts.md says in other words now what all of it costs, or how long it prints')
  return {groups, text, sum: all ? all[0] : priced[0] + (guess[0] + guess[1]) / 2, servos, hours: hours[0] + more[0]}
}
const by = (x, k) => Math.round(x / k) * k
/** The one line of the page: the servos apart, because many have them. */
export const cost = md => { const s = shopping(md); return `Building it costs about $${by(s.sum - s.servos, 5)} plus the 12 servos. Printing takes about ${by(s.hours, 5)} hours.` }
/** What all of it costs and how long it prints, servos and test pieces too, as the pages say it. */
export const inAll = md => { const s = shopping(md); return {sum: by(s.sum, 10), hours: by(s.hours, 5)} }
/** The same list, so short that it is read on the floor: what costs most, all the rest in one line, and the sum. */
export function short(md, lines = 8) {
  const {groups, sum} = shopping(md), name = t => t.replace(/,.*$/, '').replace(/^Round metal servo horn|^Metal servo horn/, 'Metal horn').replace(/^Ball bearing/, 'Bearing').replace(/^Heat-set insert/, 'Insert').replace(/-2RS| 2200 mAh.*| Hobbywing.*| DevKit.*| with balancer/g, '').replace(/^(Regulator).*/, '$1 10 A').replace(/^(Wire).*/, '$1')
  const every = groups.filter(g => !g.extra).flatMap(g => g.rows), spools = every.filter(r => /^(PETG|TPU)\b/.test(r.name)), all = [...every.filter(r => !spools.includes(r)), ...spools.length ? [{name: 'Filament', count: String(spools.length), price: spools.reduce((s, r) => s + r.price, 0)}] : []], most = all.filter(r => r.price).sort((a, b) => b.price - a.price).slice(0, lines), show = all.filter(r => most.includes(r)), whole = by(sum, 10)
  return {rows: [...show.map(r => [r.count.replace(/\s.*$/, ''), name(r.name), r.price]), ['', 'Small parts', whole - show.reduce((s, r) => s + r.price, 0)]], sum: whole}
}
function listed(md) {
  const {groups, text, sum} = shopping(md), dollars = r => r.price === null ? '' : `${r.about ? 'about ' : ''}$${r.price}`, rows = groups.flatMap(g => g.rows), known = groups.filter(g => !g.extra).flatMap(g => g.rows).reduce((s, r) => s + (r.price || 0), 0), rest = by(sum - known, 5)
  const row = r => `<li><b>${esc(r.count)}</b><div><strong>${r.link ? `<a href="${r.link}">${esc(r.name)}</a>` : esc(r.name)}</strong>${r.note ? `<p>${line(r.note)}</p>` : ''}${r.search ? `<p class="find">Search: ${esc(r.search)}</p>` : ''}${r.packs ? `<p class="find">Packs: ${[r.packs[0] && `${r.packs[0]} in order 1`, r.packs[1] && `${r.packs[1]} in order 2`].filter(Boolean).join(', ')}</p>` : ''}</div><span>${dollars(r)}</span></li>`
  const block = g => `${g.title ? `<h2>${esc(g.title)}</h2>` : ''}<ul class="buy">${g.rows.map(row).join('')}</ul>`, first = text.filter(t => t[0] === 0).map(t => t[1].replace(/\*\*The two columns "Order" count packs\*\*, not pieces\. /, '')), later = text.filter(t => t[0] > 0).map(t => t[1])
  return `${html(first.join('\n\n'))}${groups.filter(g => !g.extra).map(block).join('')}<ul class="buy sum">${rows.some(r => r.price === null) && rest > 0 ? `<li><b></b><div><strong>What has no price here</strong></div><span>about $${rest}</span></li>` : ''}<li><b></b><div><strong>Together</strong></div><span>about $${by(sum, 10)}</span></li></ul>${groups.filter(g => g.extra).map(block).join('')}${html(later.join('\n\n'))}`
}

// ------------------------------------------------------------------ the print beds
const plain = t => t.replace(/TEST_FIRST_/g, 'test ').replace(/_/g, ' ')
/** What the name of a bed says: C1_thighs_graphite_PETG_6walls_40 -> its short name, what it is, color and material. */
export const bedName = f => { const [, letter, words, no, color, of] = f.match(/^([A-Z]\d*)_(\w*?)(?:_(\d))?_(graphite|black|accent)_([A-Z]+)_/) || []; return {code: no ? `${letter}, ${no}` : letter, words, color, of} }
/** The table of the beds as a list: two lines for each, so that a phone shows all of it. The rest of the chapter stays as it is. */
function printed(md, o) {
  const [head, table] = [md.slice(0, md.indexOf('| Bed |')), md.slice(md.indexOf('| Bed |')).match(/^(?:\|.*\n?)+/)[0]], after = md.slice(head.length + table.length), names = cells(table.split('\n')[0]).join()
  if (names !== 'Bed,On it,Set,Hours,Grams') throw new Error('parts.md has other columns in the table of the print beds now: ' + names)
  const rows = table.trim().split('\n').slice(2).map(cells).map(([file, on, set, hours, grams]) => {
    const {code, words, color, of} = bedName(file.replace(/`/g, '')), title = plain(words); if (!code) throw new Error('a print bed with another kind of name: ' + file)
    return `<li><b>${code}</b><div><strong>${esc(title[0].toUpperCase() + title.slice(1))}</strong>${plain(on) === title ? '' : `<p>${esc(plain(on))}</p>`}<p class="find">${color === 'accent' ? `${of} in your own color` : `${color[0].toUpperCase() + color.slice(1)} ${of}`}, ${esc(set)}</p></div><span>${esc(hours)} h<br>${esc(grams)} g</span></li>`
  })
  return `${html(head, o)}\n<ul class="buy beds">${rows.join('')}</ul>\n${html(after, o)}`
}

// ------------------------------------------------------------------ the page
const STYLE = `.sheet{box-sizing:border-box;max-width:860px;margin:0 auto;padding:clamp(28px,6vw,64px) clamp(20px,6vw,64px);font:500 18px/1.5 "Instrument Sans",system-ui,sans-serif;color:#15171a;overflow-wrap:break-word;-webkit-font-smoothing:antialiased}
.sheet *{box-sizing:border-box}.sheet h1,.sheet h2,.sheet h3,.sheet h4{font-weight:700;letter-spacing:-.022em;line-height:1.1;margin:0;text-wrap:balance}.sheet h1{font-size:clamp(38px,7vw,60px);margin-bottom:26px;padding-right:44px}.sheet h2{font-size:clamp(26px,4.4vw,36px);margin:64px 0 16px}.sheet h3{font-size:24px;margin:36px 0 12px}.sheet h4{font-size:20px;margin:28px 0 10px}
.sheet .n{display:inline-grid;place-items:center;min-width:1.45em;height:1.45em;margin-right:.4em;border-radius:50%;background:#ff762a;font-style:normal;font-size:.72em;letter-spacing:0;vertical-align:.12em}
.sheet p{margin:12px 0;text-wrap:pretty}.sheet p>i:only-child{font-style:normal;opacity:.72}.sheet a{color:inherit;text-decoration-color:#0005;text-underline-offset:3px;text-decoration-thickness:2px}.sheet b,.sheet strong{font-weight:700}
.sheet img{display:block;width:100%;height:auto;margin:20px 0;border-radius:16px;background:#f1f1ef}.sheet ol,.sheet ul{margin:14px 0;padding-left:1.4em}.sheet li{margin:9px 0;padding-left:.25em}.sheet li::marker{font-weight:700}
.sheet code{font:inherit;font-weight:700;letter-spacing:-.01em}.sheet pre{font:500 15px/1.5 ui-monospace,Menlo,Consolas,monospace;background:#f1f1ef;border-radius:12px;padding:14px;overflow:auto}
.sheet .wide{overflow-x:auto;margin:18px 0}.sheet table{border-collapse:collapse;font-size:17px;line-height:1.35}.sheet td,.sheet th{text-align:left;vertical-align:top;padding:9px 18px 9px 0;border-bottom:1px solid #15171a1f}.sheet summary{cursor:pointer;margin:20px 0;font-weight:700}
.sheet .buy{list-style:none;padding:0;margin:18px 0}.sheet .buy li{display:grid;grid-template-columns:62px minmax(0,1fr) auto;gap:0 12px;margin:0;padding:15px 0;border-bottom:1px solid #15171a1f}.sheet .buy strong{line-height:1.35}.sheet .buy span{font-weight:700;white-space:nowrap}.sheet .buy p{margin:4px 0 0;font-size:16px;line-height:1.45;opacity:.78}.sheet .beds li>span{text-align:right}.sheet .sum li{font-size:22px;border:0;padding:8px 0}.sheet .sum{border-top:3px solid #15171a;margin-top:-1px;padding-top:8px}`
const PAGE = `body{margin:0;background:#fff;color:#15171a}.top{background:linear-gradient(#f6f6f4,#ececea);padding:clamp(22px,4vw,44px) clamp(20px,6vw,64px) 0}.top>div{max-width:1100px;margin:auto}.top a{color:inherit}.top svg{display:block;height:28px;width:auto}.top h1{font:700 clamp(44px,8.4vw,100px)/1 "Instrument Sans",system-ui,sans-serif;letter-spacing:-.024em;margin:clamp(26px,4vw,48px) 0 0}.top p{font:500 clamp(18px,2.2vw,25px)/1.4 "Instrument Sans",system-ui,sans-serif;max-width:34em;margin:clamp(14px,2vw,22px) 0 0;text-wrap:balance}.top img{display:block;width:min(100%,860px);border-radius:24px 24px 0 0;margin:clamp(22px,3vw,36px) auto 0}
nav{position:sticky;top:0;z-index:2;background:#15171a;color:#fff;display:flex;justify-content:center;gap:4px clamp(12px,4vw,44px);flex-wrap:wrap;font:700 clamp(16px,2.4vw,20px)/48px "Instrument Sans",system-ui,sans-serif;padding:4px 16px}nav a{color:inherit;text-decoration:none}nav a:hover{text-decoration:underline;text-underline-offset:6px}article{scroll-margin-top:56px}article+article{border-top:1px solid #15171a1f}
.go{display:inline-block;background:#ff762a;border-radius:14px;padding:0 28px;line-height:62px;font-weight:700;font-size:21px;text-decoration:none!important}@media print{nav,.go{display:none}}`
const SITE = 'https://abdumutalipabay0.github.io/itwalks/', ISSUES = 'https://github.com/abdumutalipabay0/itwalks/issues'
/** The whole page. parts, guide: the texts; beds: there is a picture beds.webp of all print beds; name: the servo; dog: the servo of the dog whose program it takes, if that is another one; picture: name of a file of pictures/ -> its address; font: weight -> its address; icon: its address; logo: the <svg> */
export function page({name, dog = name, parts, guide, picture, font, icon, logo, beds = false}) {
  const own = t => calm(t).replace(/`arduino\//g, '`program/').replace(/\[([^\]]+)\]\(parts\.md\)/g, '[the shopping list](#list)'), P = beds ? own(parts).replace(/^\| Bed \|/m, '![Every bed, from above](pictures/beds.webp)\n\n| Bed |') : own(parts), G = own(guide), o = {picture: f => picture(f.replace(/^.*pictures\//, ''))}, ch = chapters(P), of = r => ch.filter(c => r.test(c[0])), text = c => c.map(([n, t]) => `## ${n}\n\n${t}`).join('\n\n'), low = dog.toLowerCase()
  const print = of(/^Print/)[0], build = G.replace(/^# .+\n/, '').replace(/^# (.+)$/gm, '### $1')      // a chapter over several steps is a small headline between them
  const parts_ = [['list', 'Shopping list', listed(P) + html(text(of(/^What it needs/)), o)], ['print', 'Print', printed(print[1], o)],
    ['program', 'Program', `<p>Connect the ESP32 board to your computer with a USB cable, open the page below and press its button. Then your phone sets up the dog: one leg moves after the other, and you tap the leg that moved.</p><p><a class="go" href="${SITE}flash.html#dog-${low}">Load the program</a></p><p>The page needs Chrome or Edge. If you prefer the Arduino IDE, you find the same walk as a sketch in <code>program/</code>.</p>`],
    ['guide', 'Guide', html(build, o) + html(text(of(/^Which cable/)), o) + `<h2>Built it?</h2><p><a href="${ISSUES}">Show us your dog.</a></p>`]]
  const face = ['700', '500'].map(w => `@font-face{font-family:"Instrument Sans";src:url(${font(w)}) format("woff2");font-weight:${w};font-display:swap}`).join('')
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Robot dog, ${name}</title><link rel="icon" href="${icon}" type="image/svg+xml"><style>${STYLE}</style><style>${face}${PAGE}</style></head><body>
<header class="top"><div><a href="${SITE}" aria-label="itwalks">${logo}</a><h1>Your robot dog.</h1><p>Buy what is on the shopping list, print the parts, build the dog with the guide and load the program. Begin with one leg: two servos are enough for it.</p><img src="${picture('hero.webp')}" alt="The robot dog"></div></header>
<nav>${parts_.map(([id, t]) => `<a href="#${id}">${t}</a>`).join('')}</nav>
${parts_.map(([id, t, h]) => `<article class="sheet" id="${id}"><h1>${t}</h1>\n${h}\n</article>`).join('\n')}
</body></html>
`
}
