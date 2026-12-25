/* The 3D picture: any number of robots on a floor, shadows, a camera, picking with the mouse. Plain WebGL 2, no library.  (MIT)
   Shapes, shaders and picking come from skills/itwalks/scripts/viewer.html, so a robot looks the same here and in the page `itwalks walk` makes. */

// ---- math (matrices are column-major, quaternions w x y z)
export const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o }
export const TR = (p, q) => {
  const [w, x, y, z] = q
  return new Float32Array([1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y), 0, 2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x), 0, 2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y), 0, p[0], p[1], p[2], 1])
}
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l) }
export const plus = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], clip = (v, a, b) => Math.min(b, Math.max(a, v)), wrap = a => a - 2 * Math.PI * Math.round(a / 2 / Math.PI)
export const rot = (M, v) => [M[0] * v[0] + M[4] * v[1] + M[8] * v[2], M[1] * v[0] + M[5] * v[1] + M[9] * v[2], M[2] * v[0] + M[6] * v[1] + M[10] * v[2]]
export const rotT = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[4] * v[0] + M[5] * v[1] + M[6] * v[2], M[8] * v[0] + M[9] * v[1] + M[10] * v[2]]
export const at = M => [M[12], M[13], M[14]]
const ONE = TR([0, 0, 0], [1, 0, 0, 0]), H = Math.PI / 2
const lookAt = (e, t, u) => { const z = norm(sub(e, t)), x = norm(cross(u, z)), y = cross(z, x); return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1]) }
const persp = (f, a, n, r) => { const t = 1 / Math.tan(f / 2); return new Float32Array([t / a, 0, 0, 0, 0, t, 0, 0, 0, 0, (r + n) / (n - r), -1, 0, 0, 2 * r * n / (n - r), 0]) }
const ortho = (s, n, f) => new Float32Array([1 / s, 0, 0, 0, 0, 1 / s, 0, 0, 0, 0, -2 / (f - n), 0, 0, 0, -(f + n) / (f - n), 1])

/** Matrices of every body from a run of x y z, w x y z numbers; between two of them if B is given. */
export const pose = (A, nb, B = A, u = 0) => Array.from({length: nb}, (_, b) => {
  const o = b * 7, p = [0, 1, 2].map(i => A[o + i] * (1 - u) + B[o + i] * u)
  let s = 0
  for (let i = 3; i < 7; i++) s += A[o + i] * B[o + i]
  s = s < 0 ? -1 : 1
  const r = [3, 4, 5, 6].map(i => A[o + i] * (1 - u) + s * B[o + i] * u), l = Math.hypot(...r) || 1
  return TR(p, r.map(x => x / l))
})
/** The same from MuJoCo's two lists. */
export const poses = (xpos, xquat, nb) => { const o = new Float64Array(nb * 7); for (let b = 0; b < nb; b++) { for (let i = 0; i < 3; i++) o[b * 7 + i] = xpos[b * 3 + i]; for (let i = 0; i < 4; i++) o[b * 7 + 3 + i] = xquat[b * 4 + i] } return o }

// ---- shapes: triangles as x y z, nx ny nz
function lathe(prof) {
  const v = [], N = 28, P = prof.length, o = []
  for (let i = 0; i < P; i++) for (let j = 0; j <= N; j++) { const a = j / N * 2 * Math.PI, [r, z, nr, nz] = prof[i]; v.push(r * Math.cos(a), r * Math.sin(a), z, nr * Math.cos(a), nr * Math.sin(a), nz) }
  for (let i = 0; i < P - 1; i++) for (let j = 0; j < N; j++) { const a = i * (N + 1) + j, b = a + N + 1; for (const k of [a, b, a + 1, a + 1, b, b + 1]) for (let c = 0; c < 6; c++) o.push(v[k * 6 + c]) }
  return o
}
const arc = (r, a0, a1, z0) => Array.from({length: 11}, (_, i) => { const a = a0 + (a1 - a0) * i / 10; return [r * Math.cos(a), z0 + r * Math.sin(a), Math.cos(a), Math.sin(a)] })
export function shape(t, s) {                 // t: MuJoCo's geom type
  if (t === 2) return lathe(arc(s[0], -H, H, 0))
  if (t === 3) return lathe([...arc(s[0], -H, 0, -s[1]), ...arc(s[0], 0, H, s[1])])
  if (t === 5) return lathe([[0, -s[1], 0, -1], [s[0], -s[1], 0, -1], [s[0], -s[1], 1, 0], [s[0], s[1], 1, 0], [s[0], s[1], 0, 1], [0, s[1], 0, 1]])
  if (t === 4) {
    const o = lathe(arc(1, -H, H, 0))
    for (let i = 0; i < o.length; i += 6) { for (let c = 0; c < 3; c++) { o[i + c] *= s[c]; o[i + 3 + c] /= s[c] } const n = norm([o[i + 3], o[i + 4], o[i + 5]]); o[i + 3] = n[0]; o[i + 4] = n[1]; o[i + 5] = n[2] }
    return o
  }
  const o = []
  for (const [a, b, c] of [[0, 1, 2], [1, 2, 0], [2, 0, 1]]) for (const g of [-1, 1]) {
    const q = (u, v) => { const p = [0, 0, 0], n = [0, 0, 0]; p[a] = u * s[a]; p[b] = v * s[b]; p[c] = g * s[c]; n[c] = g; return [...p, ...n] }
    const A = q(-1, -1), B = q(1, -1), C = q(1, 1), D = q(-1, 1)
    o.push(...A, ...B, ...C, ...A, ...C, ...D)
  }
  return o
}
/** A flat figure on the floor from x y pairs, three per triangle. */
export const flatShape = p => p.flatMap(([x, y]) => [x, y, 0, 0, 0, 1])
export const ring = (r0, r1, N = 48) => flatShape(Array.from({length: N}, (_, i) => { const p = (r, k) => [r * Math.cos(2 * Math.PI * k / N), r * Math.sin(2 * Math.PI * k / N)]; return [p(r0, i), p(r1, i), p(r1, i + 1), p(r0, i), p(r1, i + 1), p(r0, i + 1)] }).flat())

const DEPTH = 'layout(location=0)in vec3 p;uniform mat4 M,L;void main(){gl_Position=L*M*vec4(p,1);}'
const VERT = 'layout(location=0)in vec3 p;layout(location=1)in vec3 n;uniform mat4 M,V,L;out vec3 w,N;out vec4 s;void main(){vec4 q=M*vec4(p,1);w=q.xyz;N=mat3(M)*n;s=L*q;gl_Position=V*q;}'
// mode 0: a solid, 1: the floor, 2: a mark painted on the floor
const FRAG = `in vec3 w,N;in vec4 s;uniform vec3 color,eye,sun,aim;uniform float mode,pale;uniform highp sampler2DShadow sh;out vec4 o;
float line(float v,float k){float d=abs(fract(v*k-.5)-.5)/fwidth(v*k);return 1.-min(d/1.3,1.);}
void main(){vec3 n=normalize(N),l=normalize(sun),e=normalize(eye-w),bg=vec3(.914,.929,.945);vec3 q=s.xyz/s.w*.5+.5;float d=0.;
for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)d+=texture(sh,vec3(q.xy+vec2(i,j)*1.3/2048.,q.z-.0012));d/=9.;if(any(greaterThan(abs(q-.5),vec3(.5))))d=1.;
vec3 c=color;if(mode>.5&&mode<1.5){c=vec3(.93,.945,.955);c=mix(c,vec3(.80,.83,.86),line(w.x,10.)*.35+line(w.y,10.)*.35);c=mix(c,vec3(.62,.67,.73),max(line(w.x,1.),line(w.y,1.))*.8);}
if(mode<.5)c=mix(c,vec3(.74,.77,.81),pale);
float df=max(dot(n,l),0.)*d;vec3 h=normalize(l+e);float sp=pow(max(dot(n,h),0.),48.)*d*.24;float sky=.5+.5*n.z;
vec3 r=mode<.5?c*(vec3(.44,.47,.52)*sky+vec3(.22,.21,.20)+vec3(.66,.63,.58)*df)+sp:mode<1.5?c*(.40+.60*mix(.62,1.,d)):c*mix(.8,1.,d);
float f=smoothstep(2.5,9.,distance(w.xy,aim.xy)/max(1.,distance(eye,aim)));o=vec4(mix(r,bg,f),1);}`

/** hands: {grab(x, y, event), move(x, y, event), drop(event)}, each returns true if the pointer is busy with the robot and not with the camera. */
export function createScene(cv, hands = {}) {
  const gl = cv.getContext('webgl2', {antialias: true})
  if (!gl) return null
  const vao = a => {
    const v = gl.createVertexArray(), b = gl.createBuffer()
    gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(a), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12)
    return {v, b, n: a.length / 6}
  }
  const free = a => { gl.deleteVertexArray(a.v); gl.deleteBuffer(a.b) }
  const program = (v, f) => {
    const p = gl.createProgram(), u = {}
    for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, '#version 300 es\nprecision highp float;\n' + s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h) }
    gl.linkProgram(p)
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n) }
    return {p, u}
  }
  const depth = program(DEPTH, 'void main(){}'), main = program(VERT, FRAG), S = 2048, tex = gl.createTexture(), fb = gl.createFramebuffer()
  const F = 60, floor = vao([[-F, -F], [F, -F], [F, F], [-F, -F], [F, F], [-F, F]].flatMap(p => [...p, 0, 0, 0, 1]))
  gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, S, S)
  for (const [k, v] of [[gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v)
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0); gl.drawBuffers([gl.NONE])

  // the camera: drag, pinch, wheel. `zoom` counts in sizes of what is shown
  const cam = {az: -1.05, el: .28, zoom: 1, min: .3, max: 6, touched: false}, pts = new Map(), here = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] }
  let view = null
  const near = k => { cam.zoom = clip(cam.zoom * k, cam.min, cam.max) }
  cv.onpointerdown = e => {
    const p = here(e)
    if (view && hands.grab?.(...p, e)) { cv.setPointerCapture(e.pointerId); cv.style.cursor = 'grabbing'; return }
    pts.set(e.pointerId, p); cv.setPointerCapture(e.pointerId); cv.style.cursor = 'grabbing'; cam.touched = true
  }
  cv.onpointermove = e => {
    const q = here(e), p = pts.get(e.pointerId)
    if (view && hands.move?.(...q, e, pts.size)) return
    if (!p) return
    if (pts.size === 2) { const o = [...pts].find(([k]) => k !== e.pointerId)[1]; near(Math.hypot(p[0] - o[0], p[1] - o[1]) / Math.max(Math.hypot(q[0] - o[0], q[1] - o[1]), 1)) }
    else { cam.az -= (q[0] - p[0]) * .008; cam.el = clip(cam.el + (q[1] - p[1]) * .006, .03, 1.5) }
    p[0] = q[0]; p[1] = q[1]
  }
  cv.onpointerup = cv.onpointercancel = e => { if (hands.drop?.(e)) { cv.style.cursor = 'grab'; return } pts.delete(e.pointerId); cv.style.cursor = 'grab' }
  cv.addEventListener('wheel', e => { e.preventDefault(); near(Math.exp(e.deltaY * .001)) }, {passive: false})

  const X = () => { const x = norm(cross([0, 0, 1], view.z)); return [x, cross(view.z, x)] }
  const ray = (x, y) => { const {W, H, pr, z} = view, [a, b] = X(), u = (2 * x / W - 1 + pr[8]) / pr[0], v = (1 - 2 * y / H + pr[9]) / pr[5]; return norm([0, 1, 2].map(i => a[i] * u + b[i] * v - z[i])) }
  const onto = p => { const {eye, W, H, pr, z} = view, [a, b] = X(), e = sub(p, eye), d = -dot(e, z); return [(1 + pr[0] * dot(e, a) / d - pr[8]) * W / 2, (1 - pr[5] * dot(e, b) / d + pr[9]) * H / 2, d] }

  return {gl, cam, vao, free, shape, ray, onto, get view() { return view },
    /** Geoms of a robot (as engine.build gives them) -> parts to draw and to pick. */
    parts: geoms => geoms.map(g => { const a = new Float32Array(shape(g.t, g.s)); let r = 0; for (let i = 0; i < a.length; i += 6) r = Math.max(r, Math.hypot(a[i], a[i + 1], a[i + 2])); return {b: g.b, L: TR(g.p, g.q), c: g.c, m: vao(a), a, r} }),
    drop: parts => parts.forEach(p => free(p.m)),
    /** The nearest triangle of a robot along a ray. */
    cast(parts, M, o, d, only) {
      let best = null
      for (const a of parts) {
        if (only !== undefined && a.b !== only) continue
        const T = mul(M[a.b], a.L), p = rotT(T, sub(o, at(T))), q = rotT(T, d), k = -dot(p, q), c = plus(p, q, k), v = a.a
        if (dot(c, c) > a.r * a.r) continue
        for (let i = 0; i < v.length; i += 18) {
          const A = [v[i], v[i + 1], v[i + 2]], E = [v[i + 6] - A[0], v[i + 7] - A[1], v[i + 8] - A[2]], G = [v[i + 12] - A[0], v[i + 13] - A[1], v[i + 14] - A[2]], h = cross(q, G), det = dot(E, h)
          if (Math.abs(det) < 1e-14) continue
          const s = sub(p, A), u = dot(s, h) / det
          if (u < 0 || u > 1) continue
          const w = cross(s, E), t = dot(q, w) / det
          if (t < 0 || u + t > 1) continue
          const l = dot(G, w) / det
          if (l > 0 && (!best || l < best.l)) best = {l, b: a.b}
        }
      }
      return best && {b: best.b, p: plus(o, d, best.l)}
    },
    /** actors: [{parts, M, pale}], things: [{m, M, c, flat}], aim: what the camera looks at, far: its distance at zoom 1, span: how wide the shadows reach, bare: no floor and a transparent background,
        room: [top, bottom, left, right] in pixels, the part of the canvas that no panel covers; the last two can be missing. */
    draw({actors, things = [], aim, far, span, bare = false, room = null}) {
      const W = cv.clientWidth, Hh = cv.clientHeight, dpr = Math.min(2, devicePixelRatio || 1)
      if (!W || !Hh) return
      if (cv.width !== (W * dpr | 0) || cv.height !== (Hh * dpr | 0)) { cv.width = W * dpr | 0; cv.height = Hh * dpr | 0 }
      const [y0, y1, x0 = 0, x1 = W] = room || [0, Hh], z = far * cam.zoom * Math.max(1, Math.min(1.7, .86 * Hh / Math.max(80, y1 - y0)), 1.15 * Hh / Math.max(80, x1 - x0)), eye = [aim[0] + z * Math.cos(cam.el) * Math.cos(cam.az), aim[1] + z * Math.cos(cam.el) * Math.sin(cam.az), aim[2] + z * Math.sin(cam.el)]
      const pr = persp(.6, W / Hh, z * .02, z * 40 + 30), sun = [-.35, -.55, 1.05]; pr[9] = (y0 + y1) / Hh - 1; pr[8] = 1 - (x0 + x1) / W
      const V = mul(pr, lookAt(eye, aim, [0, 0, 1])), L = mul(ortho(span, .5, 20), lookAt(plus(aim, sun, 8), aim, [0, 0, 1]))
      view = {eye, W, H: Hh, pr, z: norm(sub(eye, aim))}
      const put = (p, m, M, c) => { gl.uniformMatrix4fv(p.u.M, false, M); if (c) gl.uniform3fv(p.u.color, c); gl.bindVertexArray(m.v); gl.drawArrays(gl.TRIANGLES, 0, m.n) }
      const solid = (p, full) => {
        for (const r of actors) { if (full) gl.uniform1f(p.u.pale, r.pale || 0); for (const a of r.parts) put(p, a.m, mul(r.M[a.b], a.L), full && a.c) }
        if (full) gl.uniform1f(p.u.pale, 0)
        for (const a of things) if (!a.flat) put(p, a.m, a.M, full && a.c)
      }
      gl.enable(gl.DEPTH_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, S, S); gl.clear(gl.DEPTH_BUFFER_BIT)
      gl.useProgram(depth.p); gl.uniformMatrix4fv(depth.u.L, false, L); solid(depth, false)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(...bare ? [0, 0, 0, 0] : [.914, .929, .945, 1]); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      gl.useProgram(main.p); gl.uniformMatrix4fv(main.u.L, false, L); gl.uniformMatrix4fv(main.u.V, false, V); gl.uniform3fv(main.u.eye, eye); gl.uniform3fv(main.u.sun, sun); gl.uniform3fv(main.u.aim, aim)
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(main.u.sh, 0)
      gl.uniform1f(main.u.mode, 0); solid(main, true)
      if (bare) return
      gl.uniform1f(main.u.mode, 2); for (const a of things) if (a.flat) put(main, a.m, a.M, a.c)
      gl.uniform1f(main.u.mode, 1); put(main, floor, TR([Math.round(aim[0]), Math.round(aim[1]), 0], [1, 0, 0, 0]))
    },
    ONE}
}
