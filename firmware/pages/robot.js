/* The robot as its file describes it (`picture` in PROTOCOL.md), in 3D, without a library: Body knows where everything is, Stage draws it. Lengths in metres, angles in degrees.  (MIT)
   The light is that of the studio on the front page of the site: one big soft lamp above, one key light, a floor that only takes shadows. The picture is see-through where nothing stands. */
const {sin, cos, hypot, min, max, abs, PI} = Math, RAD = PI / 180, MM = .001
export const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[4 * c + r] = a[r] * b[4 * c] + a[4 + r] * b[4 * c + 1] + a[8 + r] * b[4 * c + 2] + a[12 + r] * b[4 * c + 3]; return o }
const place = (p = [0, 0, 0], [w, x, y, z] = [1, 0, 0, 0]) => new Float32Array([1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y), 0, 2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x), 0, 2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y), 0, p[0] * MM, p[1] * MM, p[2] * MM, 1])
const about = ([x, y, z], deg) => { const l = hypot(x, y, z) || 1, s = sin(deg * RAD / 2) / l; return [cos(deg * RAD / 2), x * s, y * s, z * s] }
export const put = (m, [x, y, z]) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]]
const aim = (m, [x, y, z]) => [m[0] * x + m[4] * y + m[8] * z, m[1] * x + m[5] * y + m[9] * z, m[2] * x + m[6] * y + m[10] * z]
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const unit = v => { const l = hypot(...v) || 1; return v.map(x => x / l) }
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0))
const color = c => { const n = parseInt(String(c).slice(1), 16) || 0x888888; return [n >> 16, n >> 8 & 255, n & 255] }

// ------------------------------------------------------------------ shapes -> triangles: [corners, normals], three numbers each
/** Smooth where two faces meet flatly, sharp at an edge. */
function shaded(P, F) {
  const same = new Map(), id = P.map(p => { const k = p.map(v => Math.round(v * 2e4)).join(); if (!same.has(k)) same.set(k, same.size); return same.get(k) }), around = [...same].map(() => []), pos = [], nor = []
  const N = F.map(f => { const n = cross(sub(P[f[1]], P[f[0]]), sub(P[f[2]], P[f[0]])), l = hypot(...n); return {n, u: l ? n.map(v => v / l) : null} })
  F.forEach((f, i) => { if (N[i].u) for (const v of f) around[id[v]].push(N[i]) })
  F.forEach((f, i) => { const {u} = N[i]; if (u) for (const v of f) { const s = [0, 0, 0]; for (const o of around[id[v]]) if (dot(o.u, u) > .76) for (let k = 0; k < 3; k++) s[k] += o.n[k]; pos.push(...P[v]); nor.push(...unit(s)) } })
  return [pos, nor]
}
/** A skin over rings of points: [radius, height] from below to above. */
function lathe(rings, n = 28) {
  const P = [], F = []
  for (const [r, z] of rings) for (let i = 0; i < n; i++) P.push([r * cos(2 * PI * i / n), r * sin(2 * PI * i / n), z])
  for (let k = 0; k + 1 < rings.length; k++) for (let i = 0; i < n; i++) { const a = k * n + i, b = k * n + (i + 1) % n; F.push([a, b, b + n], [a, b + n, a + n]) }
  return [P, F]
}
const half = (r, z, up) => Array.from({length: 8}, (_, i) => { const a = PI / 2 * i / 7; return up ? [r * cos(a), z + r * sin(a)] : [r * sin(a), z - r * cos(a)] })
function corners(s, meshes) {
  if (s.mesh !== undefined) return meshes[s.mesh]
  let P, F
  if (s.box) {
    const [x, y, z] = s.box; P = [0, 1, 2, 3, 4, 5, 6, 7].map(i => [i & 1 ? x : -x, i & 2 ? y : -y, i & 4 ? z : -z])
    F = [[0, 2, 3], [0, 3, 1], [4, 5, 7], [4, 7, 6], [0, 1, 5], [0, 5, 4], [2, 6, 7], [2, 7, 3], [0, 4, 6], [0, 6, 2], [1, 3, 7], [1, 7, 5]]
  } else if (s.cylinder) { const [r, h] = s.cylinder;[P, F] = lathe([[0, -h], [r, -h], [r, h], [0, h]]) }
  else if (s.capsule) { const [r, h] = s.capsule;[P, F] = lathe([...half(r, -h), ...half(r, h, true)]) }
  else { const e = s.ellipsoid || [s.ball, s.ball, s.ball];[P, F] = lathe([...half(1, 0), ...half(1, 0, true).slice(1)]); P = P.map(p => p.map((v, i) => v * e[i])) }
  return shaded(P, F)
}

// ------------------------------------------------------------------ where everything is
export class Body {
  constructor(file) {
    const pic = file.picture, meshes = (pic.meshes || []).map(m => { const v = new Int16Array(bytes(m.points).buffer), f = new Uint16Array(bytes(m.faces).buffer), P = [], F = []; for (let i = 0; i < v.length; i += 3) P.push([v[i] * m.unit, v[i + 1] * m.unit, v[i + 2] * m.unit]); for (let i = 0; i < f.length; i += 3) F.push([f[i], f[i + 1], f[i + 2]]); return shaded(P, F) })
    this.file = file; this.joints = file.joints; this.links = pic.links; this.pic = pic
    // all corners of a link in one row: place, normal, colour
    this.skins = pic.links.map(l => { const pos = [], nor = [], col = []; for (const s of l.shapes) { const m = place(s.at, s.turned), c = color(s.color), [p, n] = corners(s, meshes); for (let i = 0; i < p.length; i += 3) { pos.push(...put(m, [p[i] * MM, p[i + 1] * MM, p[i + 2] * MM])); nor.push(...aim(m, [n[i], n[i + 1], n[i + 2]])); col.push(...c) } } return {pos, nor, col} })
    const J = this.joints.length, under = (i, a) => { while (i >= 0) { if (i === a) return true; i = pic.links[i].on } return false }
    this.home = this.joints.map(j => j.zero)
    this.of = Array(J).fill(-1); pic.links.forEach((l, i) => l.turns.forEach(t => { if (t.joint !== undefined && t.share === undefined && this.of[t.joint] < 0) this.of[t.joint] = i }))
    this.moves = this.joints.map((_, j) => pic.links.map((_, i) => pic.links.some((l, a) => l.turns.some(t => t.joint === j) && under(i, a))))      // which links go along with a joint
    // what one taps: the legs, and every joint that belongs to none
    const loose = this.joints.map((_, j) => j).filter(j => !file.legs.some(l => l.joints.includes(j)))
    this.parts = [...file.legs.map(l => ({name: l.name + (/leg|arm/.test(l.name) ? '' : ' leg'), joints: l.joints})), ...loose.map(j => ({name: this.joints[j].says, joints: [j]}))]
    // the foot: what is farthest from the last joint
    const M = this.at(this.home)
    for (const p of this.parts) {
      const j = p.joints.at(-1), at = this.joint(j, M).at; let far = 0; p.tip = {link: max(0, this.of[j]), at: [0, 0, 0]}
      this.skins.forEach((s, i) => { if (this.moves[j][i]) for (let k = 0; k < s.pos.length; k += 9) { const v = [s.pos[k], s.pos[k + 1], s.pos[k + 2]], d = hypot(...sub(put(M[i], v), at)); if (d > far) { far = d; p.tip = {link: i, at: v} } } })
      // and its sole: the middle of what is lowest
      const low = []; this.skins.forEach((s, i) => { if (this.moves[j][i]) for (let k = 0; k < s.pos.length; k += 9) low.push([i, [s.pos[k], s.pos[k + 1], s.pos[k + 2]], put(M[i], [s.pos[k], s.pos[k + 1], s.pos[k + 2]])]) })
      const z = min(...low.map(x => x[2][2])), on = low.filter(x => x[2][2] < z + .12 * far), link = on[0]?.[0] ?? p.tip.link, own = on.filter(x => x[0] === link)
      p.sole = own.length ? {link, at: [0, 1, 2].map(k => (min(...own.map(x => x[1][k])) + max(...own.map(x => x[1][k]))) / 2)} : p.tip
      p.long = p.joints.slice(1).reduce((s, k, n) => s + hypot(...sub(this.joint(k, M).at, this.joint(p.joints[n], M).at)), far)
      p.links = pic.links.map((_, i) => this.moves[p.joints[0]][i])
    }
    this.seen = M.map((_, i) => this.points(M, M.map((_, k) => k === i)))
    this.lo = [9, 9, 9]; this.hi = [-9, -9, -9]
    for (const p of this.seen.flat()) for (let k = 0; k < 3; k++) { this.lo[k] = min(this.lo[k], p[k]); this.hi[k] = max(this.hi[k], p[k]) }
    this.size = hypot(...sub(this.hi, this.lo)); this.front = (pic.front || 0) * RAD
    // the side from which no foot hides another one
    let best = -1; const tips = this.parts.map(p => this.sole(p, M)); for (let a = 26; a < 72; a += 2) { const y = a * RAD + this.front, x = tips.map(t => cos(y) * t[1] - sin(y) * t[0]).sort((a, b) => a - b), gap = min(...x.slice(1).map((v, i) => v - x[i]), 9); if (gap > best * 1.03) { best = gap; this.yaw = a + this.front / RAD } }
    // what it stands on while its legs hang in the air: two crossed boards
    const belly = min(...(this.seen.find(p => p.length) || [[0, 0, 0]]).map(p => p[2])), c = [0, 1].map(k => (this.lo[k] + this.hi[k]) / 2), w = this.size * .1, pos = [], nor = [], col = []
    this.floor = this.lo[2] - this.size * .09; this.plate = this.links.length
    for (const turn of [34, -34]) { const m = place([c[0] / MM, c[1] / MM, (belly + this.floor) / 2 / MM], about([0, 0, 1], turn)), [p, n] = corners({box: [w, w * .035, max((belly - this.floor) / 2, .001)]}); for (let i = 0; i < p.length; i += 3) { pos.push(...put(m, [p[i], p[i + 1], p[i + 2]])); nor.push(...aim(m, [n[i], n[i + 1], n[i + 2]])); col.push(214, 214, 210) } }
    this.skins.push({pos, nor, col})
  }
  /** Matrices of all links for the angles q, degrees. */
  at(q) {
    const M = []
    this.links.forEach((l, i) => {
      let m = l.on < 0 ? place([0, 0, this.pic.high], this.pic.up) : mul(M[l.on], place(l.at, l.turned))
      for (const t of l.turns) { const a = (t.start || 0) + (t.share ?? 1) * (t.joint === undefined ? 0 : q[t.joint]) - (t.drawn || 0); if (a) m = mul(m, mul(place(t.at), mul(place([0, 0, 0], about(t.axis, a)), place(t.at.map(v => -v))))) }
      M[i] = m
    })
    return M
  }
  /** Where a joint is and the way of its axis. */
  joint(j, M) { const i = this.of[j], t = i < 0 ? null : this.links[i].turns.find(t => t.joint === j); return t ? {at: put(M[i], t.at.map(v => v * MM)), axis: unit(aim(M[i], t.axis))} : {at: [0, 0, 0], axis: [0, 1, 0]} }
  tip(p, M) { return put(M[p.tip.link], p.tip.at) }
  sole(p, M) { return put(M[p.sole.link], p.sole.at) }
  /** Some corners of the links, to fit a picture around them. */
  points(M, links) { const o = []; this.links.forEach((_, i) => { const s = this.skins[i]; if (links && !links[i]) return; const step = 9 * max(1, Math.floor(s.pos.length / 9 / 260)); for (let k = 0; k < s.pos.length; k += step) o.push(put(M[i], [s.pos[k], s.pos[k + 1], s.pos[k + 2]])) }); return o }
  bent(j, deg, q = this.home) { const o = q.slice(); o[j] = deg; return o }
}

// ------------------------------------------------------------------ the camera
/** Looks from yaw (degrees around, 0: from the front) and el (degrees up), and is moved and zoomed so that the points fill the rectangle {x, y, w, h}. -> to(point) -> [x, y] in the same pixels */
export function camera(points, {yaw, el}, room, fill = .92, far = 4.2) {
  const c = [0, 1, 2].map(k => { let a = 1e9, b = -1e9; for (const p of points) { a = min(a, p[k]); b = max(b, p[k]) } return (a + b) / 2 }), r = max(...points.map(p => hypot(...sub(p, c))), .01), D = far * r
  const back = [cos(el * RAD) * cos(yaw * RAD), cos(el * RAD) * sin(yaw * RAD), sin(el * RAD)], right = [-sin(yaw * RAD), cos(yaw * RAD), 0], up = cross(back, right), eye = c.map((v, k) => v + D * back[k])
  const see = p => { const d = sub(p, eye), z = -dot(d, back); return [dot(d, right) / z, dot(d, up) / z] }
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const p of points) { const [x, y] = see(p); x0 = min(x0, x); x1 = max(x1, x); y0 = min(y0, y); y1 = max(y1, y) }
  const S = fill * min(room.w / (x1 - x0), room.h / (y1 - y0)), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, n = D * .2, f = D * 6
  const view = new Float32Array([right[0], up[0], back[0], 0, right[1], up[1], back[1], 0, right[2], up[2], back[2], 0, -dot(right, eye), -dot(up, eye), -dot(back, eye), 1])
  const proj = new Float32Array([2 * S / room.w, 0, 0, 0, 0, 2 * S / room.h, 0, 0, 2 * S * cx / room.w, 2 * S * cy / room.h, -(f + n) / (f - n), -1, 0, 0, -2 * f * n / (f - n), 0])
  return {VP: mul(proj, view), eye, back, right, up, room, S, D, yaw, to: p => { const [x, y] = see(p); return [room.x + room.w / 2 + S * (x - cx), room.y + room.h / 2 - S * (y - cy)] }}
}

// ------------------------------------------------------------------ the light
const HEAD = '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2D;'
const VS = HEAD + `layout(location=0) in vec3 p;layout(location=1) in vec3 n;layout(location=2) in vec3 c;uniform mat4 VP,M,K,S;out vec3 w,nn,col;out vec4 ks,ss;void main(){vec4 q=M*vec4(p,1.);w=q.xyz;nn=mat3(M)*n;col=c;ks=K*q;ss=S*q;gl_Position=VP*q;}`
const FS = HEAD + `in vec3 w,nn,col;in vec4 ks,ss;out vec4 o;uniform vec4 tint;uniform vec3 eye,L;uniform float alpha,dark;uniform sampler2D keyMap,skyMap;
const vec2 D[8]=vec2[8](vec2(-.61,.62),vec2(.17,-.04),vec2(-.3,-.79),vec2(.76,.45),vec2(.68,-.61),vec2(-.93,-.2),vec2(.1,.93),vec2(-.46,.13));
float seen(sampler2D s,vec4 c,float r,float bias){vec3 q=c.xyz*.5+.5;float a=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))*6.28,t=0.;mat2 R=mat2(cos(a),sin(a),-sin(a),cos(a));for(int i=0;i<8;i++)t+=step(q.z-bias,texture(s,q.xy+R*D[i]*r).r);return t/8.;}
float sq(vec2 p,vec2 c,vec2 h,float s){vec2 d=abs(p-c)-h;return (1.-smoothstep(-s,s,d.x))*(1.-smoothstep(-s,s,d.y));}
vec3 room(vec3 d,float r){float s=.05+r*1.1;vec3 c=mix(vec3(.4),vec3(.3,.31,.335),smoothstep(-.25-r,.35+r,d.z));vec2 q=d.xy/max(d.z,.12),l=vec2(atan(d.y,d.x),d.z);
 c+=vec3(3.1)*smoothstep(0.,.25+r,d.z)*sq(q,vec2(.15,.1),vec2(1.05,.62),s*1.2)/(1.+r*1.4);c+=vec3(2.5)*sq(l,vec2(1.15,.34),vec2(.3,.42),s)/(1.+r*1.8);c+=vec3(1.8)*sq(l,vec2(-1.75,.42),vec2(.16,.5),s)/(1.+r*1.8);return c;}
void main(){vec3 lit3=mix(col,tint.rgb,tint.a),base=pow(lit3,vec3(2.2));float rough=.5;
 vec3 n=normalize(nn),v=normalize(eye-w);if(dot(n,v)<0.)n=normalize(n-1.02*dot(n,v)*v);
 float nv=max(dot(n,v),.02),nl=dot(n,L),key=1.,sky=1.;if(dark>0.){key=nl>0.?seen(keyMap,ks,.0022,.0014+.006*(1.-nl)):0.;sky=mix(.22,1.,seen(skyMap,ss,.013,.004+.012*(1.-max(n.z,0.))));}key*=smoothstep(0.,.12,nl);
 vec3 irr=mix(vec3(.46),vec3(1.03)*sky,smoothstep(-1.,1.,n.z))+vec3(.16)*max(0.,dot(n,normalize(vec3(.55,.75,.12))))*mix(.5,1.,sky);
 vec3 r=reflect(-v,n),F=vec3(.045)+.455*pow(1.-nv,5.);vec3 c=base*(irr*.62+vec3(1.55,1.5,1.42)*key*max(nl,0.));
 c+=room(r,rough)*F*mix(1.,sky,smoothstep(-.1,.6,r.z))*.72;c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);c=pow(clamp(c,0.,1.),vec3(1./2.2));
 float hi=max(lit3.r,max(lit3.g,lit3.b)),lo=min(lit3.r,min(lit3.g,lit3.b));      // a bright colour gets lighter or darker, never another one
 if(hi>.8&&hi-lo>.6){float lit=dot(irr,vec3(.2))+.75*key*max(nl,0.);c=lit3*mix(.74,1.03,smoothstep(.15,1.05,lit));}
 if(!gl_FrontFacing)c*=.2;      // through a slot into the inside: it is dark there
 o=vec4(c,1.)*alpha;}`
const FLAT = HEAD + 'layout(location=0) in vec3 p;uniform mat4 VP,M;out float z;void main(){vec4 q=M*vec4(p,1.);z=q.z;gl_Position=VP*q;}'
const NONE = HEAD + 'in float z;void main(){}'
const UNDER = HEAD + 'in float z;out vec4 o;uniform vec3 H;void main(){float h=z-H.z;o=vec4(pow(clamp(1.-h/H.x,0.,1.),1.6),pow(clamp(1.-h/H.y,0.,1.),1.5),1.,1.);}'
const QUAD = HEAD + 'out vec2 t;void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1);t=c;gl_Position=vec4(c*2.-1.,0.,1.);}'
const BLUR = HEAD + 'in vec2 t;out vec4 o;uniform sampler2D s;uniform vec2 d,e,f;void main(){vec3 c=vec3(0.);float W=0.;for(int i=-7;i<=7;i++){float g=exp(-float(i*i)/20.);c.r+=g*texture(s,t+d*float(i)).r;c.g+=g*texture(s,t+e*float(i)).g;c.b+=g*texture(s,t+f*float(i)).b;W+=g;}o=vec4(c/W,1.);}'
const GROUND = HEAD + 'uniform mat4 VP;uniform vec4 at;out vec2 q,g;void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;q=c;g=at.xy+c*at.z;gl_Position=VP*vec4(g,at.w,1.);}'
const FLOOR = HEAD + `in vec2 q,g;out vec4 o;uniform sampler2D under;uniform vec4 go;uniform vec3 k;void main(){vec4 u=texture(under,vec2(q.x,-q.y)*.5+.5);float e=1.-smoothstep(.55,1.,length(q)),a=(1.-(1.-min(u.r*1.05,.86))*(1.-u.g*.46)*(1.-u.b*.2))*e;
 if(k.z>0.){vec2 h=mat2(cos(go.z),sin(go.z),-sin(go.z),cos(go.z))*g+go.xy,m=abs(fract(h/k.z+.5)-.5)*k.z;float d=1.-smoothstep(k.x-k.y,k.x+k.y,length(m));a=max(a,d*.2*e);}o=vec4(vec3(.055,.06,.075)*a,a);}`

/** Everything on one canvas; each picture has a rectangle of it. draw(null) empties it. null if this browser has no WebGL2. */
export function createStage(canvas) {
  const gl = canvas.getContext('webgl2', {alpha: true, premultipliedAlpha: true, antialias: true})
  if (!gl) return null
  let P, keyT, skyT, keyF, skyF, uT, uF, none, skins = null, body = null; const held = new Map()
  const NK = 1536, NU = 512
  function begin() {
    const make = (vs, fs) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); gl.attachShader(p, o) } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getAttachedShaders(p).map(s => gl.getShaderInfoLog(s)).join('') || 'shader'); const u = {}; return {p, u: k => k in u ? u[k] : u[k] = gl.getUniformLocation(p, k)} }
    P = {main: make(VS, FS), flat: make(FLAT, NONE), under: make(FLAT, UNDER), blur: make(QUAD, BLUR), floor: make(GROUND, FLOOR)}
    const tex = (n, inner, fmt, type, filter) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, inner, n, n, 0, fmt, type, null); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); return t }
    const target = (c, d) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); if (c) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, c, 0); if (d) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, d, 0); return f }
    const deep = () => tex(NK, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, gl.NEAREST)
    keyT = deep(); skyT = deep(); keyF = target(null, keyT); skyF = target(null, skyT); uT = [0, 1].map(() => tex(NU, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR)); uF = uT.map(t => target(t)); none = gl.createVertexArray(); gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    for (const b of held.keys()) held.set(b, upload(b))
  }
  /** keep: the bodies from before stay, for pictures that name theirs. */
  function load(b, keep) {
    if (!keep) for (const [k, all] of held) { for (const s of all) if (s) { gl.deleteVertexArray(s.a); gl.deleteBuffer(s.b) } held.delete(k) }
    held.set(b, upload(b)); body = b
  }
  function upload(b) {
    return b.skins.map(({pos, nor, col}) => {
      const n = pos.length / 3; if (!n) return null
      const buf = new ArrayBuffer(n * 20), f = new Float32Array(buf), i8 = new Int8Array(buf), u8 = new Uint8Array(buf)
      for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { f[5 * i + k] = pos[3 * i + k]; i8[20 * i + 12 + k] = Math.round(127 * nor[3 * i + k]); u8[20 * i + 16 + k] = col[3 * i + k] }
      const a = gl.createVertexArray(), v = gl.createBuffer(); gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, v); gl.bufferData(gl.ARRAY_BUFFER, buf, gl.STATIC_DRAW)
      for (const [k, t, o] of [[0, gl.FLOAT, 0], [1, gl.BYTE, 12], [2, gl.UNSIGNED_BYTE, 16]]) { gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, 3, t, k > 0, 20, o) }
      gl.bindVertexArray(null); return {a, b: v, n}
    })
  }
  const box = (r, near, far) => new Float32Array([1 / r, 0, 0, 0, 0, 1 / r, 0, 0, 0, 0, -2 / (far - near), 0, 0, 0, -(far + near) / (far - near), 1])
  const look = (eye, at, up) => { const f = unit(sub(at, eye)), s = unit(cross(f, up)), u = cross(s, f); return new Float32Array([s[0], u[0], -f[0], 0, s[1], u[1], -f[1], 0, s[2], u[2], -f[2], 0, -dot(s, eye), -dot(u, eye), dot(f, eye), 1]) }
  const each = (items, prog, visit) => { for (const it of items) { const s = skins[it.link]; if (!s || visit?.(it) === false) continue; gl.uniformMatrix4fv(prog.u('M'), false, it.m); gl.bindVertexArray(s.a); gl.drawArrays(gl.TRIANGLES, 0, s.n) } }

  /** things: [{link, m, tint: [r, g, b, how much], alpha, still: true if it throws no shadow}], cam of camera(), floor: its height or null, go: [x, y, turn, distance of the dots on it]: where the robot is by now. */
  function picture({cam, body: whose, things, floor = null, go = [0, 0, 0, 0], shade = true}, H, dpr) {
    if (whose) body = whose; skins = held.get(body); if (!skins) return
    const solid = things.filter(t => (t.alpha ?? 1) >= 1), glass = things.filter(t => (t.alpha ?? 1) < 1), throws = solid.filter(t => !t.still), {room} = cam, c = [(body.lo[0] + body.hi[0]) / 2, (body.lo[1] + body.hi[1]) / 2, (body.lo[2] + body.hi[2]) / 2], r = body.size * .62
    const a = cam.yaw * RAD, L = unit([cos(a) * .42 + sin(a) * .3, sin(a) * .42 - cos(a) * .3, .95]), ahead = [cos(a), sin(a), 0], far = 4 * r
    const K = mul(box(r * 1.12, .01, 2 * far), look(c.map((v, k) => v + L[k] * far), c, ahead)), S = mul(box(r * 1.12, .01, 2 * far), look([c[0], c[1], c[2] + far], c, [1, 0, 0]))
    const z = floor ?? 0, tall = body.hi[2] - z, R = r * 1.7
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(true); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.CULL_FACE)
    if (shade) {
      gl.useProgram(P.flat.p); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.6, 3); gl.viewport(0, 0, NK, NK)
      for (const [f, m] of [[keyF, K], [skyF, S]]) { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.clear(gl.DEPTH_BUFFER_BIT); gl.uniformMatrix4fv(P.flat.u('VP'), false, m); each(throws, P.flat) }
      gl.disable(gl.POLYGON_OFFSET_FILL)
    }
    if (floor !== null) {      // the soft dark under it: seen from below, how close to the floor everything is; and where the lamp throws it
      const U = mul(box(R, -.01, tall * 3), look([c[0], c[1], z], [c[0], c[1], z + 1], [0, 1, 0])), lean = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, -L[0] / L[2], -L[1] / L[2], 1, 0, z * L[0] / L[2], z * L[1] / L[2], 0, 1]), u = P.under, b = P.blur
      gl.bindFramebuffer(gl.FRAMEBUFFER, uF[0]); gl.viewport(0, 0, NU, NU); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE)
      gl.useProgram(u.p); gl.uniform3f(u.u('H'), .012 + tall * .07, tall * .8, z); gl.uniformMatrix4fv(u.u('VP'), false, U); gl.colorMask(true, true, false, false); each(throws, u); gl.uniformMatrix4fv(u.u('VP'), false, mul(U, lean)); gl.colorMask(false, false, true, false); each(throws, u); gl.colorMask(true, true, true, true); gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND)
      gl.useProgram(b.p); gl.bindVertexArray(none); gl.activeTexture(gl.TEXTURE0); gl.uniform1i(b.u('s'), 0)
      const x = .0065 * tall / R, y = .046 * tall / R, w = (.0012 + .016 * tall) / R * .35
      for (const [i, p, q] of [[1, 1, 0], [0, 0, 1], [1, .6, .6], [0, -.6, .6]]) { gl.bindFramebuffer(gl.FRAMEBUFFER, uF[i]); gl.bindTexture(gl.TEXTURE_2D, uT[1 - i]); gl.uniform2f(b.u('d'), x * p, x * q); gl.uniform2f(b.u('e'), y * p, y * q); gl.uniform2f(b.u('f'), w * p, w * q); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4) }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.enable(gl.SCISSOR_TEST); gl.enable(gl.DEPTH_TEST)
    const w0 = canvas.width / dpr, h0 = H / dpr, clip = cam.clip || {x: 0, y: 0, w: w0, h: h0}, VP = mul(new Float32Array([room.w / w0, 0, 0, 0, 0, room.h / h0, 0, 0, 0, 0, 1, 0, 2 * (room.x + room.w / 2) / w0 - 1, 1 - 2 * (room.y + room.h / 2) / h0, 0, 1]), cam.VP)      // it may go beyond its room, only not over other pictures
    gl.viewport(0, 0, canvas.width, H); gl.scissor(Math.round(clip.x * dpr), Math.round(H - (clip.y + clip.h) * dpr), Math.round(clip.w * dpr), Math.round(clip.h * dpr)); gl.clear(gl.DEPTH_BUFFER_BIT)
    const m = P.main; gl.useProgram(m.p); gl.uniformMatrix4fv(m.u('VP'), false, VP); gl.uniformMatrix4fv(m.u('K'), false, K); gl.uniformMatrix4fv(m.u('S'), false, S); gl.uniform3fv(m.u('eye'), cam.eye); gl.uniform3fv(m.u('L'), L); gl.uniform1f(m.u('dark'), shade ? 1 : 0); gl.uniform1i(m.u('keyMap'), 1); gl.uniform1i(m.u('skyMap'), 2)
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, keyT); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, skyT); gl.activeTexture(gl.TEXTURE0)
    const paint = it => { gl.uniform4fv(m.u('tint'), it.tint || [0, 0, 0, 0]); gl.uniform1f(m.u('alpha'), it.alpha ?? 1) }
    each(solid, m, paint)
    if (floor !== null) {
      const f = P.floor; gl.useProgram(f.p); gl.uniformMatrix4fv(f.u('VP'), false, VP); gl.uniform4f(f.u('at'), c[0], c[1], R, z); gl.uniform4f(f.u('go'), ...go); gl.uniform3f(f.u('k'), go[3] * .035, .8 * cam.D / cam.S / dpr, go[3]); gl.bindTexture(gl.TEXTURE_2D, uT[0]); gl.uniform1i(f.u('under'), 0)
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE_MINUS_DST_ALPHA, gl.ONE); gl.depthMask(false); gl.bindVertexArray(none); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.depthMask(true)
    }
    if (glass.length) {        // only the skin that is nearest shines through
      gl.useProgram(m.p); gl.colorMask(false, false, false, false); each(glass, m, paint); gl.colorMask(true, true, true, true); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthFunc(gl.LEQUAL); each(glass, m, paint); gl.depthFunc(gl.LESS)
    }
    gl.bindVertexArray(null)
  }
  function draw(pictures) {
    if (gl.isContextLost() || !P) return
    const dpr = min(globalThis.devicePixelRatio || 1, 2.5), W = Math.round(canvas.clientWidth * dpr), H = Math.round(canvas.clientHeight * dpr)
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    for (const p of pictures || []) if (p.cam.room.w > 4 && p.cam.room.h > 4) picture(p, H, dpr)
  }
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); P = null }); canvas.addEventListener('webglcontextrestored', begin)
  begin()
  return {load, draw}
}
