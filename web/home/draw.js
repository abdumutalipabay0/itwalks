/* The studio: the lamps, the sky and the bright floor of the pictures of the dog (dog/studio.py), measured against them; a floor that only takes shadows. WebGL2, no library.  (MIT)
   The picture is see-through where nothing stands, so the page's own colour is the wall. */
import {look, mul, norm, ortho} from './math.js'

const POISSON = '-.613,.618,.17,-.04,-.3,-.79,.76,.45,.68,-.61,-.93,-.2,.1,.93,.27,-.37,-.46,.13,.38,.36,.02,-.6,-.13,.42,.93,-.06,-.62,-.44,.4,.79,.46,-.02'
const HEAD = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;`
const VS = HEAD + `layout(location=0) in vec3 p;layout(location=1) in vec3 n;layout(location=2) in float m;layout(location=3) in vec2 t;
uniform mat4 VP,M;uniform float k,fat;uniform mat3 N;out vec3 w,nn;out vec2 uv;flat out int mt;
void main(){vec4 q=M*vec4(p*k+n*fat,1.);w=q.xyz;nn=N*n;uv=t;mt=int(m+.5);gl_Position=VP*q;}`
// the shadow is compared here and not by the sampler (sampler2DShadow): Safari in the simulator of an iPhone answered "dark" to everything
const LIGHT = `uniform vec3 eye,L;uniform sampler2D keyMap,skyMap,lowMap;uniform mat4 K,S,U;uniform vec2 kk,ks,ku;uniform int many;
const vec2 D[16]=vec2[16](${POISSON.split(',').reduce((a, x, i) => (i % 2 ? a[a.length - 1].push(x) : a.push([x]), a), []).map(q => `vec2(${q.map(x => (+x).toFixed(3))})`).join(',')});
// how much of a lamp a place sees. First how far away stands what is between them, then as wide an edge as the lamp is large. k: the map for a metre, metres for its whole depth; aside: a wall looks away from itself
float soft(sampler2D s,mat4 M,vec2 k,vec3 w,vec3 n,float a,float wide,float most,float aside){
 vec3 q=(M*vec4(w+n*.0018,1.)).xyz*.5+.5,f=vec3(dot(n,normalize(vec3(M[0][0],M[1][0],M[2][0]))),dot(n,normalize(vec3(M[0][1],M[1][1],M[2][1]))),dot(n,normalize(vec3(M[0][2],M[1][2],M[2][2]))));
 vec2 g=-f.xy/(min(f.z,-.3)*k.x*k.y)*smoothstep(-.25,-.55,f.z),h=f.xy*aside;float b=.0016/k.y,far=0.,c=0.,o=0.;mat2 R=mat2(cos(a),sin(a),-sin(a),cos(a));
 for(int i=0;i<many;i++){vec2 e=(R*D[i]+h)*most*k.x;float d=q.z+dot(g,e)-b-texture(s,q.xy+e).r;if(d>0.){far+=d;c+=1.;}}
 if(c<.5)return 1.;float r=clamp(far/c*k.y*wide,.0014,most)*k.x;
 for(int i=0;i<many;i++){vec2 e=(R*D[i]+h)*r;o+=step(q.z+dot(g,e)-b,texture(s,q.xy+e).r);}return o/float(many);}
/** The key lamp, the sky above, the bright floor below. */
vec3 open3(vec3 w,vec3 n,float a){return vec3(dot(n,L)>-.1?soft(keyMap,K,kk,w,n,a,.24,.045,0.):0.,soft(skyMap,S,ks,w,n,a,.8,.05,1.),soft(lowMap,U,ku,w,n,a,.8,.05,1.));}`
/** What lies before the camera: which way it looks, and how far away it is. Drawn first, once, without smooth edges: from it come the rounded edges and the dark in every corner. */
const DEEP = `uniform mat3 V;uniform vec3 Z;float deep(vec4 q){return q.b*(255./256.)+q.a*(255./65536.);}vec3 facing(vec4 q){vec2 a=q.xy*2.-1.;return vec3(a,sqrt(max(0.,1.-dot(a,a))));}`
const PRE_FS = HEAD + `in vec3 w,nn;in vec2 uv;flat in int mt;out vec4 o;uniform vec3 eye;` + DEEP + `
void main(){vec3 n=normalize(V*nn);if(dot(w-eye,transpose(V)*n)>0.)n=-n;float z=clamp((dot(eye-w,transpose(V)[2])-Z.x)/Z.y,0.,.998)*256.;o=vec4(n.xy*.5+.5,floor(z)/255.,fract(z)*256./255.);}`
// at half the size: the dark in the corners, twelve looks around each place, up to 2 cm far; and the three shadows
const NOOK_FS = HEAD + `out vec4 o;uniform sampler2D pre;uniform vec4 P;uniform float reach;` + LIGHT + DEEP + `
vec3 place(ivec2 q,out float d){vec4 a=texelFetch(pre,q,0);d=deep(a);float z=Z.x+d*Z.y;return vec3((vec2(q)+.5-P.xy)*P.z*z,-z);}
void main(){ivec2 q=ivec2(gl_FragCoord.xy)*2;float d,e;vec3 c=place(q,d);if(d>.99){o=vec4(1.);return;}vec3 n=facing(texelFetch(pre,q,0));
 int j=int(gl_FragCoord.x)%4+4*(int(gl_FragCoord.y)%4);float a=float((j*7)%16)*.3927,r=min(reach/(P.z*-c.z),90.),s=0.,u=0.;
 for(int i=0;i<12;i++){float k=(float(i)+.5)/12.,t=a+float(i)*2.4;vec3 v=place(q+ivec2(r*k*vec2(cos(t),sin(t))),e)-c;if(e>.99)continue;float l=dot(v,v);u+=step(.0025,v.z)*k;s+=max(0.,dot(v,n)-.0005-.04*sqrt(l))/(l+.00002)*smoothstep(reach*reach*1.6,0.,l)*k;}
 mat3 T=transpose(V);o=vec4((1.-min(1.,s*.0075*P.w))*(1.-.93*smoothstep(3.1,4.9,u)),open3(eye+T*c,normalize(T*n),a));}`
const SOFT_FS = HEAD + `out vec4 o;uniform sampler2D s,pre;` + DEEP + `void main(){ivec2 q=ivec2(gl_FragCoord.xy);vec4 m=texelFetch(pre,q*2,0),c=vec4(0.);float d=deep(m),w=0.;o=vec4(1.);if(d>.99)return;for(int i=0;i<16;i++){ivec2 e=q+ivec2(i%4,i/4)-1;vec4 p=texelFetch(pre,e*2,0);vec2 a=p.xy-m.xy;float g=1./(1.+pow((deep(p)-d)*500.,2.)+120.*dot(a,a));c+=texelFetch(s,e,0)*g;w+=g;}o=c/w;}`
const FS = HEAD + `in vec3 w,nn;in vec2 uv;flat in int mt;out vec4 o;uniform vec4 A[28],B[28],P,LP[5],LC[5];uniform vec3 LN[5],mid;uniform sampler2D print,page,mini,pre,nook;uniform float fade,top,lives,rim,light,dim,span;` + LIGHT + DEEP + `
const vec3 SKY=vec3(.47,.51,.55),FLOOR=vec3(1.66,1.67,1.68);
// what stands around, in a rough or a clear mirror: the sky, and the floor, which is dark under the thing
vec3 around(vec3 d,float r){float x=.03+r*.5;return mix(FLOOR,SKY,smoothstep(-x,x,d.z));}
// the edge of a lamp in what shines: two strips that wander over it when it turns
float strips(vec3 d){float x=dot(V*d,vec3(.94,-.34,0.));return smoothstep(.034,.012,abs(x+.786))+.6*smoothstep(.012,.004,abs(x+.734));}
// from light to the screen as in the pictures of the dog: AgX (Troy Sobotka), a little more contrast
vec3 film(vec3 c){c=mat3(.8425,.0423,.0424,.0784,.8785,.0784,.0792,.0792,.8791)*c;c=clamp((log2(max(c,1e-6))+12.47393)/16.5,0.,1.);c=clamp((c-.4)*1.35+.4,0.,1.);vec3 q=c*c,h=q*q;c=15.5*h*q-40.14*h*c+31.96*h-6.868*q*c+.4298*q+.1191*c-.00232;return clamp(mat3(1.1969,-.0529,-.053,-.098,1.1519,-.098,-.099,-.099,1.1511)*c,0.,1.);}
void main(){
 vec4 a=A[mt],b=B[mt];vec3 base=a.rgb;float rough=a.a,metal=b.x;
 if(b.z>.5){vec4 t=texture(print,uv);base=mix(base,t.rgb*t.rgb,t.a);}
 vec3 n=normalize(nn),v=normalize(eye-w);if(dot(n,v)<0.)n=normalize(n-1.02*dot(n,v)*v);
 float ao=1.;vec3 see;                        // see: the key lamp, the sky, the floor
 if(rim!=0.){
  ivec2 c=ivec2(gl_FragCoord.xy);float vz=dot(eye-w,transpose(V)[2]),z=(vz-Z.x)/Z.y,far=.0012/Z.y;vec3 y=V*n,m=y*(metal>.5?7.:1.6);vec2 r=vec2(clamp(rim/vz,.8,3.2),0.);
  if(rim>0.)for(int i=0;i<4;i++){               // no real edge is sharp: half a millimetre around it looks both ways
   vec4 e=texelFetch(pre,c+ivec2(floor((i<2?r:r.yx)*(i%2==0?1.:-1.)+.5)),0);if(abs(deep(e)-z)<far)m+=facing(e);}
  n=normalize(transpose(V)*m);
  vec4 s=vec4(0.);float g=1e-4;for(int i=0;i<4;i++){ivec2 q=(c-1)/2+ivec2(i%2,i/2);vec4 e=texelFetch(pre,q*2,0);vec2 a=e.xy*2.-1.-y.xy;float k=1./(1.+pow((deep(e)-z)*600.,2.)+30.*dot(a,a))+1e-4;s+=texelFetch(nook,q,0)*k;g+=k;}s/=g;ao=s.x;see=s.yzw;
 }else see=open3(w,n,.6);
 float nv=max(dot(n,v),.03),al=rough*rough,out_=smoothstep(0.,.7,see.y+see.z),key=see.x*smoothstep(0.,.35,see.y+see.z),sky=mix(.3*out_,1.,see.y),low=mix(.3*out_,1.,see.z);
 vec3 r=reflect(-v,n),f0=mix(vec3(.04),base,metal),F=f0+(max(vec3(1.-rough),f0)-f0)*pow(1.-nv,5.),diff=base*(1.-metal),E,G;
 // the floor is bright around the thing, and dark under it
 float lit=mix(.4,1.,smoothstep(.15,1.1,length(w.xy+n.xy*max(w.z,0.)*.9-mid.xy+L.xy*.4*span)/span));lit=mix(1.,lit,top);
 E=(SKY*(.5+.5*n.z)*sky+FLOOR*lit*(.5-.5*n.z)*low)*ao;
 float so=mix(low*lit,sky,smoothstep(-.35,.35,r.z));G=around(normalize(r+(w-mid)*1.6),rough)*F*vec3(1.3,1.28,1.24)*so*ao+metal*base*.2*so*ao;
 if(rough<.2)G+=vec3(1.05,1.1,1.2)*strips(normalize(r+(w-mid)*4.))*so*F;
 for(int i=0;i<5;i++){
  vec3 l=LP[i].xyz-w,m=LN[i];float d2=dot(l,l),d=sqrt(d2),h=LP[i].w,k=.6*h/d;l/=d;
  float s=i==0?key:sky*ao,c=max(dot(-l,m),0.)/d2;
  E+=LC[i].rgb*clamp((dot(n,l)+k)/(1.+k),0.,1.)*c*s*(i==0?mix(ao,1.,.6):1.);
  // its gloss: the place on the lamp that the mirror shows, or the nearest to it
  float t=dot(LP[i].xyz-w,m)/min(dot(r,m),-.02);vec3 X=normalize(cross(m,vec3(0.,0.,1.)+.001)),Y=cross(X,m),q=t>0.?w+r*t-LP[i].xyz:vec3(0.),j=normalize(LP[i].xyz+X*clamp(dot(q,X),-h,h)+Y*clamp(dot(q,Y),-.6*h,.6*h)-w),e=normalize(j+v);
  float nh=max(dot(n,e),0.),nj=max(dot(n,j),0.),wide=min(1.,al+.5*h/d),D2=al*al/(wide*(nh*nh*(al*al-1.)+1.));
  vec3 g=LC[i].rgb*c*D2*D2*nj*.5/mix(2.*nj*nv,nj+nv,al)*(f0+(1.-f0)*pow(1.-max(dot(e,v),0.),5.))*(i==0?mix(.33,1.,key):sky*mix(ao,1.,.4))*top;G+=g/(1.+.4*g.g);
 }
 E*=dim;G*=dim;
 vec3 c=film((diff*E+G+base*b.y)*light);
 // the one bright colour: light makes it lighter or darker, never redder
 if(b.w>.5){float x=dot(E,vec3(.333));c=pow(a.rgb,vec3(1./2.2))*mix(.6,1.04,smoothstep(-.3,2.4,x))+.4*light*G.g;}
 // the glass of the phone: the page, the small robot on it, and a little of the studio
 if(lives>.5&&b.y>.5){vec2 q=(uv-P.xy)/P.zw;vec4 d=texture(mini,vec2(q.x,1.-q.y)),u=texture(page,q);c=mix(vec3(.965,.965,.957),vec3(.925,.925,.918),smoothstep(0.,.74,q.y))*(1.-d.a)+d.rgb;c=c*(1.-u.a)+u.rgb+around(r,.05)*F*.25;}
 o=vec4(c,1.)*fade;}`
// the floor: the soft dark under a thing, and the shadow of the key light, both drawn from below and blurred, so that nothing in them is grainy
const FLOOR_VS = HEAD + `uniform mat4 VP;uniform vec4 at;uniform vec2 az;out vec2 q;void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;q=c;gl_Position=VP*vec4(at.xy+mat2(az.x,az.y,-az.y,az.x)*c*at.z,0.,1.);}`
const FLOOR_FS = HEAD + `in vec2 q;out vec4 o;uniform sampler2D under;uniform float fade,top;
void main(){vec4 u=texture(under,vec2(-q.x,q.y)*.5+.5);float e=1.-smoothstep(.62,1.,length(q)),a=(1.-(1.-min(u.r*1.2,.94)*mix(.62,1.,top))*(1.-u.g*mix(.12,.5,top))*(1.-u.b*mix(.2,.3,top)))*e;o=vec4(vec3(.055,.06,.075)*a,a)*fade;}`
const SHADOW_VS = HEAD + `layout(location=0) in vec3 p;uniform mat4 VP,M;uniform float k;out float z;void main(){vec4 q=M*vec4(p*k,1.);z=q.z;gl_Position=VP*q;}`
const NONE_FS = HEAD + `in float z;void main(){}`
const UNDER_FS = HEAD + `in float z;out vec4 o;uniform vec2 H;void main(){o=vec4(pow(clamp(1.-z/H.x,0.,1.),2.6),pow(clamp(1.-z/H.y,0.,1.),1.5),1.,1.);}`
const BLUR_VS = HEAD + `out vec2 t;void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1);t=c;gl_Position=vec4(c*2.-1.,0.,1.);}`
const BLUR_FS = HEAD + `in vec2 t;out vec4 o;uniform sampler2D s;uniform vec2 d,e,f;void main(){vec3 c=vec3(0.);float W=0.;for(int i=-9;i<=9;i++){float g=exp(-float(i*i)/32.);c.r+=g*texture(s,t+d*float(i)).r;c.g+=g*texture(s,t+e*float(i)).g;c.b+=g*texture(s,t+f*float(i)).b;W+=g;}o=vec4(c/W,1.);}`

/** The meshes as make/build.mjs packed them -> 16 bytes a corner, then the triangles. */
export function unpack(model, bytes) {
  const a = new Uint8Array(bytes), n = model.verts, out = new ArrayBuffer(n * 16 + model.index * 2), w16 = new Uint16Array(out), w8 = new Uint8Array(out); let r = 0
  const wide = (at, step, k) => { let last = 0; for (let i = 0; i < k; i++) { const z = a[r + i] | a[r + k + i] << 8; last = last + (z >> 1 ^ -(z & 1)) & 65535; w16[at + i * step] = last } r += 2 * k }
  for (const o of [0, 1, 2, 6, 7]) wide(o, 8, n)
  for (const o of [8, 9, 10, 11]) { let last = 0; for (let i = 0; i < n; i++) w8[o + 16 * i] = last = last + a[r++] & 255 }
  for (const {t: [at, k]} of Object.values(model.meshes)) for (let i = at, most = 0; i < at + k; i++) { const d = a[r + i] | a[r + model.index + i] << 8; w16[n * 8 + i] = most - d; if (!d) most++ }      // a corner is told by how long ago it was new
  return out
}

export function createDraw(canvas, {small = false, edges = true} = {}) {
  const gl = canvas.getContext('webgl2', {alpha: true, premultipliedAlpha: true, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false})
  if (!gl) return null
  // no graphics card: the processor draws every point. Then hard shadows and no dark corners, and the page asks for fewer points
  const card = gl.getExtension('WEBGL_debug_renderer_info'), poor = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(gl.getParameter(card ? card.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
  const make = (vs, fs) => {
    const p = gl.createProgram()
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); gl.attachShader(p, o) }
    gl.linkProgram(p)
    let u = null
    return {p, get u() { if (!u) { if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) + gl.getAttachedShaders(p).map(s => gl.getShaderInfoLog(s)).join('')); u = new Proxy({}, {get: (o, k) => k in o ? o[k] : o[k] = gl.getUniformLocation(p, k)}) } return u }}
  }
  const main = make(VS, FS), before = make(VS, PRE_FS), nook = make(BLUR_VS, NOOK_FS), soft = make(BLUR_VS, SOFT_FS), floor = make(FLOOR_VS, FLOOR_FS), shade = make(SHADOW_VS, NONE_FS), under = make(SHADOW_VS, UNDER_FS), blur = make(BLUR_VS, BLUR_FS)
  const tex = (w, h, inner, fmt, type, filter) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, fmt, type, null); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); return t }
  const target = (color, depth) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); if (color) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0); if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0); return f }
  const NK = poor ? 768 : small ? 1536 : 2048, NS = poor ? 384 : small ? 768 : 1024, NU = poor ? 256 : small ? 512 : 1024
  const deep = n => tex(n, n, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, gl.NEAREST)
  const keyT = deep(NK), skyT = deep(NS), keyF = target(null, keyT), skyF = target(null, skyT)
  const uT = [0, 1].map(() => tex(NU, NU, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR)), uD = deep(NU), uF = [target(uT[0], uD), target(uT[1])]
  const prints = new Map(), blank = tex(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR), none = gl.createVertexArray(), meshes = new Map()
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)

  function load(model, bytes, of = '') {      // the packed meshes of a file of model/: of + name
    const vb = gl.createBuffer(), ib = gl.createBuffer(), at = model.verts * 16
    gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(bytes, 0, at), gl.STATIC_DRAW)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint8Array(bytes, at, model.index * 2), gl.STATIC_DRAW)
    for (const [name, m] of Object.entries(model.meshes)) {
      const a = gl.createVertexArray(), o = m.v[0] * 16
      gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib)
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.SHORT, false, 16, o); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.BYTE, true, 16, o + 8)
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.UNSIGNED_BYTE, false, 16, o + 11); gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.UNSIGNED_SHORT, true, 16, o + 12)
      meshes.set(of + name, {a, n: m.t[1], at: m.t[0] * 2, k: m.k})
    }
    gl.bindVertexArray(null)
  }
  /** What is printed on things: a picture for each dog. */
  function setPrint(name, source) { const p = tex(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR); prints.set(name, p); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); const e = gl.getExtension('EXT_texture_filter_anisotropic'); if (e) gl.texParameteri(gl.TEXTURE_2D, e.TEXTURE_MAX_ANISOTROPY_EXT, 8) }

  // ---- the phone: its page comes as a canvas, the robot on it is drawn into a picture of its own
  const pages = {page: null, mini: null}, fine = t => { gl.bindTexture(gl.TEXTURE_2D, t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); const e = gl.getExtension('EXT_texture_filter_anisotropic'); if (e) gl.texParameteri(gl.TEXTURE_2D, e.TEXTURE_MAX_ANISOTROPY_EXT, 8) }
  function setPage(source) { gl.activeTexture(gl.TEXTURE0); if (!pages.page) fine(pages.page = tex(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR)); gl.bindTexture(gl.TEXTURE_2D, pages.page); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.generateMipmap(gl.TEXTURE_2D) }
  let film = null
  function filmOf(w, h) {
    if (film?.w === w && film.h === h) return film
    if (film) { gl.deleteFramebuffer(film.f); gl.deleteFramebuffer(film.g); gl.deleteTexture(pages.mini); film.r.forEach(x => gl.deleteRenderbuffer(x)) }
    const n = Math.min(4, gl.getParameter(gl.MAX_SAMPLES)), f = gl.createFramebuffer(), r = [gl.RGBA8, gl.DEPTH_COMPONENT24].map((kind, i) => { const b = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, b); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, kind, w, h); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, i ? gl.DEPTH_ATTACHMENT : gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, b); return b })
    pages.mini = tex(w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR); fine(pages.mini); return film = {w, h, f, r, g: target(pages.mini)}
  }

  const normals = m => { const o = new Float32Array(9); for (let c = 0; c < 3; c++) { const a = m[4 * c], b = m[4 * c + 1], d = m[4 * c + 2], l = a * a + b * b + d * d; o[3 * c] = a / l; o[3 * c + 1] = b / l; o[3 * c + 2] = d / l } const s = Math.hypot(o[0], o[1], o[2]); return o.map(x => x / s) }
  const mirrored = m => m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]) < 0
  function each(items, prog, full, plain = false) {
    for (const it of items) {
      const g = meshes.get(it.mesh); if (!g || full && it.quiet || !full && it.noShadow) continue
      gl.uniformMatrix4fv(prog.u.M, false, it.m); gl.uniform1f(prog.u.k, g.k)
      if (full) { if (!plain) { gl.uniform1f(prog.u.lives, it.lives ? 1 : 0); gl.uniform1f(prog.u.dim, it.dim ?? 1) } gl.uniform1f(prog.u.fat, it.fat || 0); gl.uniformMatrix3fv(prog.u.N, false, normals(it.m)); gl.frontFace(mirrored(it.m) ? gl.CW : gl.CCW); if (!plain && it.pal !== pal) { pal = it.pal; paint(pal) } }
      gl.bindVertexArray(g.a); gl.drawElements(gl.TRIANGLES, it.part === undefined ? g.n : Math.round(g.n / 3 * it.part) * 3, gl.UNSIGNED_SHORT, g.at)
    }
  }
  let pal = null, base = null, deepOf = null, rich = edges
  /** Room for the picture of depths and for the dark of the corners, as large as the canvas. */
  function roomFor(w, h) {
    if (deepOf?.w === w && deepOf.h === h) return deepOf
    if (deepOf) { deepOf.f.forEach(x => gl.deleteFramebuffer(x)); deepOf.t.forEach(x => gl.deleteTexture(x)) }
    const a = w + 1 >> 1, b = h + 1 >> 1, t = [tex(w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.NEAREST), ...[0, 1].map(() => tex(a, b, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.NEAREST)), tex(w, h, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, gl.NEAREST)]
    return deepOf = {w, h, a, b, t, f: [target(t[0], t[3]), target(t[1]), target(t[2])]}
  }
  function paint(p) { const a = base.a.slice(), b = base.b.slice(); if (p) for (const [i, c, d] of p) { a.set(c, 4 * i); b.set(d, 4 * i) } gl.uniform4fv(main.u.A, a); gl.uniform4fv(main.u.B, b) }

  /** Five lamps around the camera, as in the pictures of the dog (dog/studio.py): the key light stands where its shadow says; one from the other side; two from behind, that draw the edges; one above. [right, up, towards us, half its width, how strong, its color] in sizes of what stands there */
  const LAMPS = [[0, 0, 0, .55, 11.5, [1, .97, .93]], [1.5, .5, .9, .8, 3.5, [.94, .97, 1]], [.9, 1.25, -1.7, .35, 15.5, [.93, .97, 1]], [-1.5, .9, -1.5, .3, 8.5, [1, 1, 1]], [0, 2.2, -.1, .6, 4, [1, 1, 1]]]
  function lamps(u, [x, y, z], r, key, C, R, top) {
    const p = [], c = [], n = []
    LAMPS.forEach(([a, b, d, wide, power, color], i) => {
      const o = i ? [0, 1, 2].map(k => R[k] * a + C[k] * d + (k === 2 ? b : 0)) : key.map(v => v * 2.2), far = top > .5 ? 1 : 1 + 5 * (1 - 2 * top), l = Math.hypot(...o)
      p.push(x + o[0] * r * far, y + o[1] * r * far, z + o[2] * r * far, wide * r * far); c.push(...color.map(v => v * power * r * r * far * far * (i ? .35 + .65 * top : 1) / Math.PI), 0); n.push(...o.map(v => -v / l))
    })
    gl.uniform4fv(u.LP, p); gl.uniform4fv(u.LC, c); gl.uniform3fv(u.LN, n)
  }
  /** items: [{mesh, m, pal, noShadow, part: how much of it, dim: how much light falls on it, lives: the phone with its page, fat: so many mm thicker all around}]; into: [w, h] if it is the picture on the phone; focus: [x, y, radius] of what stands there, high: its height; light: from where the one lamp shines; az: how the camera stands, so that the shadow maps lie straight in the picture and their steps do not show. */
  function frame({view, proj, eye, items, focus: [fx, fy, r], high, light, az = 0, palette, fade = 1, top = 1, print = '', glass = [0, 0, 1, 1], into = null}) {
    const out = into && filmOf(...into)
    const ahead = [Math.cos(az), Math.sin(az), 0], beside = [-ahead[1], ahead[0], 0]
    const KEY = norm(light)
    base = palette; pal = undefined
    const c = [fx, fy, high * .4], far = 4 * r
    const K = mul(ortho(r * 1.12, .01, 2 * far), look([c[0] + KEY[0] * far, c[1] + KEY[1] * far, c[2] + KEY[2] * far], c, ahead)), S = mul(ortho(r * 1.12, .01, 2 * far), look([fx, fy, far], [fx, fy, 0], beside))
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(true); gl.disable(gl.CULL_FACE)
    gl.useProgram(shade.p); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.6, 3)
    for (const [f, n, m] of [[keyF, NK, K], [skyF, NS, S]]) { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.viewport(0, 0, n, n); gl.clear(gl.DEPTH_BUFFER_BIT); gl.uniformMatrix4fv(shade.u.VP, false, m); each(items, shade, false) }
    gl.disable(gl.POLYGON_OFFSET_FILL)
    // from below: how close to the floor is what is above it
    const R = r * 1.5, U = mul(ortho(R, -.01, high * 3), look([fx, fy, 0], [fx, fy, 1], beside))
    gl.bindFramebuffer(gl.FRAMEBUFFER, uF[0]); gl.viewport(0, 0, NU, NU); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.useProgram(under.p); gl.uniformMatrix4fv(under.u.VP, false, U); gl.uniform2f(under.u.H, .012 + high * .07, high * .8); gl.colorMask(true, true, false, false); each(items, under, false)
    const lean = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, -KEY[0] / KEY[2], -KEY[1] / KEY[2], 1, 0, 0, 0, 0, 1])      // where the light of the lamp throws it on the floor
    gl.disable(gl.DEPTH_TEST); gl.colorMask(false, false, true, false); gl.uniformMatrix4fv(under.u.VP, false, mul(U, lean)); each(items, under, false); gl.colorMask(true, true, true, true); gl.useProgram(blur.p); gl.bindVertexArray(none); gl.activeTexture(gl.TEXTURE0); gl.uniform1i(blur.u.s, 0)
    const a = .0011 * high / R / .2, b = .0078 * high / R / .2, e = (.0009 + .0035 * high) / R
    for (const [i, x, y] of [[1, 1, 0], [0, 0, 1], [1, .6, .6], [0, -.6, .6]]) { gl.bindFramebuffer(gl.FRAMEBUFFER, uF[i]); gl.bindTexture(gl.TEXTURE_2D, uT[1 - i]); gl.uniform2f(blur.u.d, a * x, a * y); gl.uniform2f(blur.u.e, b * x, b * y); gl.uniform2f(blur.u.f, e * x, e * y); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4) }
    // the picture
    const VP = mul(proj, view), w = canvas.width, h = canvas.height, deepRoom = out || poor ? null : roomFor(w, h), V = new Float32Array([view[0], view[1], view[2], view[4], view[5], view[6], view[8], view[9], view[10]])
    const away = (eye[0] - fx) * V[2] + (eye[1] - fy) * V[5] + (eye[2] - high * .4) * V[8], Z = [Math.max(.02, away - 1.6 * r - high), 3.2 * r + 2 * high, 0]
    const lit = p => { gl.useProgram(p.p); gl.uniformMatrix4fv(p.u.VP, false, VP); gl.uniform1f(p.u.fade, fade); gl.uniformMatrix3fv(p.u.V, false, V); gl.uniform3fv(p.u.Z, Z); gl.uniform3fv(p.u.eye, eye) }
    const shades = p => { for (const [i, n, m, k, wide, deep] of [[1, 'key', K, 'kk', 2.24 * r, 2 * far], [2, 'sky', S, 'ks', 2.24 * r, 2 * far], [7, 'low', U, 'ku', 2 * R, high * 3]]) { gl.uniform1i(p.u[n + 'Map'], i); gl.uniformMatrix4fv(p.u[n === 'key' ? 'K' : n === 'sky' ? 'S' : 'U'], false, m); gl.uniform2f(p.u[k], 1 / wide, deep) } gl.uniform1i(p.u.many, poor ? 2 : rich || out ? 16 : 6); gl.uniform3fv(p.u.L, KEY); gl.uniform3fv(p.u.eye, eye); gl.uniformMatrix3fv(p.u.V, false, V) }
    for (const [i, t] of [[1, keyT], [2, skyT], [7, uD]]) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t) } gl.activeTexture(gl.TEXTURE0)
    if (deepRoom) {
      const {f, t, a, b} = deepRoom, P = [w / 2 * (1 - proj[8]), h / 2 * (1 - proj[9]), 2 / (w * proj[0]), 1]
      gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.bindFramebuffer(gl.FRAMEBUFFER, f[0]); gl.viewport(0, 0, w, h); gl.clearColor(.5, .5, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); lit(before); each(items, before, true, true); gl.frontFace(gl.CCW)
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.bindVertexArray(none); gl.viewport(0, 0, a, b); gl.activeTexture(gl.TEXTURE0)
      gl.useProgram(nook.p); shades(nook); gl.bindFramebuffer(gl.FRAMEBUFFER, f[1]); gl.bindTexture(gl.TEXTURE_2D, t[0]); gl.uniform1i(nook.u.pre, 0); gl.uniform4fv(nook.u.P, P); gl.uniform3fv(nook.u.Z, Z); gl.uniform1f(nook.u.reach, .022); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      gl.useProgram(soft.p); gl.bindFramebuffer(gl.FRAMEBUFFER, f[2]); gl.bindTexture(gl.TEXTURE_2D, t[1]); gl.uniform1i(soft.u.s, 0); gl.uniform1i(soft.u.pre, 5); gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, t[0]); gl.activeTexture(gl.TEXTURE0); gl.uniform3fv(soft.u.Z, Z); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, out ? out.f : null); gl.viewport(0, 0, out ? out.w : w, out ? out.h : h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    for (const [i, k] of [[5, 0], [6, 2]]) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, deepRoom ? deepRoom.t[k] : blank) } gl.activeTexture(gl.TEXTURE0)
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); lit(main); shades(main); gl.uniform1i(main.u.pre, 5); gl.uniform1i(main.u.nook, 6); gl.uniform1f(main.u.rim, !deepRoom ? 0 : rich ? .00045 * w * proj[0] / 2 : -1); gl.uniform1f(main.u.light, .38 + .16 * (1 - top)); gl.uniform3f(main.u.mid, fx, fy, high * .4); lamps(main.u, [fx, fy, high * .4], 1.42 * r, KEY, ahead, beside, top); gl.uniform1f(main.u.top, top); gl.uniform1f(main.u.span, r); gl.bindTexture(gl.TEXTURE_2D, prints.get(print) || blank); gl.uniform1i(main.u.print, 0)
    gl.uniform4fv(main.u.P, glass); for (const [i, n] of ['page', 'mini'].entries()) { gl.activeTexture(gl.TEXTURE3 + i); gl.bindTexture(gl.TEXTURE_2D, !out && pages[n] || blank); gl.uniform1i(main.u[n], 3 + i) } gl.activeTexture(gl.TEXTURE0)
    each(items, main, true)
    gl.frontFace(gl.CCW); gl.disable(gl.CULL_FACE); gl.useProgram(floor.p); gl.uniformMatrix4fv(floor.u.VP, false, VP); gl.uniform1f(floor.u.fade, fade); gl.uniform1f(floor.u.top, top); gl.uniform4f(floor.u.at, fx, fy, R, 0); gl.uniform2f(floor.u.az, ahead[0], ahead[1]); gl.bindTexture(gl.TEXTURE_2D, uT[0]); gl.uniform1i(floor.u.under, 0)
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE_MINUS_DST_ALPHA, gl.ONE); gl.depthMask(false); gl.bindVertexArray(none); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.depthMask(true)
    gl.bindVertexArray(null)
    if (out) { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, out.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, out.g); gl.blitFramebuffer(0, 0, out.w, out.h, 0, 0, out.w, out.h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, pages.mini); gl.generateMipmap(gl.TEXTURE_2D) }
  }
  return {gl, load, poor, /** Without round edges, and with fewer looks for every shadow: for a machine that cannot keep up. */ plain(yes = true) { rich = !yes }, get rich() { return rich }, setPrint, setPage, frame, has: n => meshes.has(n), printed: n => prints.has(n)}
}
