/* The clay table: a small WebGL2 renderer for soft things under one large window. No library.  (MIT)
   - Everything is a mesh over bones and drawn in rows (instances); the bones lie in one texture, so twelve creatures
   are one call.
   - Shadows on the table are not searched for, they are painted: what stands there is thrown on the table in four
   slices by its height, and every slice is blurred as much as its height asks. No noise, no steps, and the cost does
   not grow with the number of creatures.
   - Shadows on the clay itself: one shadow map with an edge that gets wider with distance. The dark of the corners is
   known since the sculpting and lies in the corners of the mesh.
   - At the end: the depth of a real lens, and a curve for the light that leaves the colours as they are. */
import {look, mul, norm, cross} from './math.js'

const HEAD = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;precision highp sampler3D;`
const BONES = `
layout(location=0) in vec3 p;
layout(location=1) in vec4 n;
layout(location=2) in uvec4 b;
layout(location=3) in vec4 bw;
layout(location=4) in vec4 tone;
uniform sampler2D rows;uniform int row;
mat3x4 bone(uint i,int r) {
  int x=int(i)*3;
  return mat3x4(texelFetch(rows,ivec2(x,r),0),texelFetch(rows,ivec2(x+1,r),0),texelFetch(rows,ivec2(x+2,r),0));
}
mat3x4 body(int r) {
  return bone(b.x,r)*bw.x+(bw.y>0.?bone(b.y,r)*bw.y:mat3x4(0.))+(bw.z>0.?bone(b.z,r)*bw.z:mat3x4(0.))
      +(bw.w>0.?bone(b.w,r)*bw.w:mat3x4(0.));
}`
const VS = HEAD + BONES
  + `
uniform mat4 VP;out vec3 w,nn,rest;out float ao;out vec4 own;flat out vec4 c1,c2,c3;
void main() {
  int r=row+gl_InstanceID;
  mat3x4 m=body(r);
  w=vec4(p,1.)*m;
  nn=vec3(dot(n.xyz,cross(m[1].xyz,m[2].xyz)),dot(n.xyz,cross(m[2].xyz,m[0].xyz)),
      dot(n.xyz,cross(m[0].xyz,m[1].xyz)));
  rest=p;
  ao=n.w*.5+.5;
  c1=texelFetch(rows,ivec2(144,r),0);
  c2=texelFetch(rows,ivec2(145,r),0);
  c3=texelFetch(rows,ivec2(146,r),0);
  own=vec4(pow(tone.rgb,vec3(2.2)),tone.a);
  gl_Position=VP*vec4(w,1.);
}`
const SHADE_VS = HEAD + BONES
  + `
uniform mat4 VP;uniform vec2 lean;out float z;
void main() {
  vec3 w=vec4(p,1.)*body(row+gl_InstanceID);
  z=w.z;
  gl_Position=VP*vec4(w.xy-lean*w.z,lean==vec2(0.)||VP[2][2]!=0.?w.z:0.,1.);
}`
const SHADE_FS = HEAD + `in float z;void main(){}`
// a height belongs to two slices at once, so that no step shows
const SLICE_FS = HEAD
  + `
in float z;out vec4 o;uniform vec4 H;
void main() {
  if(z<-.02)discard;
  float t=max(z,0.);
  o=vec4(1.-smoothstep(H.x,H.y,t),smoothstep(H.x,H.y,t)*(1.-smoothstep(H.y,H.z,t)),smoothstep(H.y,H.z,t)
      *(1.-smoothstep(H.z,H.w,t)),smoothstep(H.z,H.w,t)*(1.-smoothstep(H.w,H.w*2.6,t)*.5));
}`
const QUAD =
  HEAD + `out vec2 t;void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1);t=c;gl_Position=vec4(c*2.-1.,0.,1.);}`
const BLUR_FS = HEAD
  + `
in vec2 t;out vec4 o;uniform sampler2D s;uniform vec2 d;uniform vec4 R;uniform float size;
void main() {
  o=vec4(0.);
  float W=0.;
  vec4 lod=log2(max(vec4(1.),R*size*.5));
  for(int i=-6;i<=6;i++) {
    float x=float(i)*.5,g=exp(-x*x*.5);
    vec4 r=R*x;
    o+=g*vec4(textureLod(s,t+d*r.x,lod.x).r,textureLod(s,t+d*r.y,lod.y).g,textureLod(s,t+d*r.z,lod.z).b,
        textureLod(s,t+d*r.w,lod.w).a);
    W+=g;
  }
  o/=W;
}`

const LIGHT = `
uniform vec3 eye,L,Lx,Ly,key,sky,low,back;uniform vec4 map;uniform sampler2D thrown,under,deep;uniform mat4 K;
uniform vec3 kk;uniform sampler3D dust;uniform float gobo,time,pane;uniform vec2 slide;uniform vec3 mid;
uniform int looks;
const float PI=3.14159;
uniform vec3 lens;
float sharp(float z) {
  float q=1.-lens.y/max(.05,z);
  return sign(q)*min(1.,lens.x*max(0.,abs(q)-lens.z));
}
vec2 on(vec2 p) {
  return (p-map.xy)/(2.*map.z)+.5;
}
// the key light that arrives on the table, and how much of the room it sees
float lit(vec2 p) {
  vec4 s=textureLod(thrown,on(p),0.);
  return clamp(1.-min(1.,dot(s,vec4(1.)))*.97,0.,1.);
}
float open_(vec2 p) {
  vec4 s=textureLod(under,on(p),0.);
  return (1.-.94*s.x)*(1.-.78*s.y)*(1.-.6*s.z)*(1.-.34*s.w);
}
// the window: three times two panes, very soft, far away; it lies as light on the table
float panes(vec3 w) {
  vec3 q=w-mid;
  vec2 u=(vec2(dot(q,Lx),dot(q,Ly))+slide)/pane;
  u=mod(u+vec2(1.75,1.9),vec2(3.5,3.8))-vec2(1.75,1.9);
  vec2 a=abs(u)-1.;
  float e=smoothstep(.16,-.12,a.x)*smoothstep(.16,-.12,a.y),c=smoothstep(.0,.1,abs(u.x))
      *smoothstep(.0,.13,abs(abs(u.y)-.33));
  return mix(1.,mix(.5,1.1,e*mix(.55,1.,c)),gobo*smoothstep(2.3,1.35,length(w.xy-map.xy)/map.z));
}
vec2 disk(int i,float a) {
  float r=sqrt((float(i)+.5)/float(looks)),b=float(i)*2.39996+a;
  return r*vec2(cos(b),sin(b));
}
float shade(vec3 w,vec3 n,float turn) {
  vec3 q=(K*vec4(w+n*.005,1.)).xyz*.5+.5;
  if(max(abs(q.x-.5),abs(q.y-.5))>.48)return 1.;
  float far=0.,k=0.,o=0.;
  for(int i=0;i<looks;i++) {
    float d=q.z-.0024/kk.y-texture(deep,q.xy+disk(i,turn)*kk.x*.045).r;
    if(d>0.) {
      far+=d;
      k+=1.;
    }
  }
  if(k<.5)return 1.;
  float r=clamp(far/k*kk.y*.34,.011,.06)*kk.x;
  for(int i=0;i<looks;i++) {
    vec2 e=disk(i,turn)*r;
    float d=(q.z-.0024/kk.y-texture(deep,q.xy+e).r)*kk.y;
    o+=smoothstep(.006,-.001,d);
  }
  return o/float(looks);
}`
const FS = HEAD
  + `
in vec3 w,nn,rest;in float ao;in vec4 own;flat in vec4 c1,c2,c3;out vec4 o;uniform sampler2D thumb;
uniform highp sampler2DArray paint;uniform vec4 paintBox;uniform vec4 prints[6];uniform int marks;
uniform float alone;uniform mat3 V;`
  + LIGHT
  + `
void main() {
  int kind=int(c1.w);
  vec3 base=c1.rgb*clamp(own.rgb,0.,1.),n=normalize(nn),v=normalize(eye-w);
  float rough=c2.w,dark=ao,gloss=c3.x;
  vec3 at=rest*c3.y+c3.z*7.31;
  if(kind==0) {
    base=mix(base,mix(vec3(dot(base,vec3(.3,.5,.2))),vec3(1.),.45)
        *mix(vec3(1.),base/max(.02,max(base.r,max(base.g,base.b))),.55),c2.x);
    // made by hand: wide dents, small ones, a few thumbs
    vec4 a=texture(dust,at*1.7)-.5,b=texture(dust,at*6.1+.37)-.5,f=texture(dust,at*23.)-.5;
    vec3 g=a.yzw*.3+b.yzw*.2+f.yzw*.075;
    n=normalize(n-g+n*dot(g,n));
    base*=1.+a.x*.12+b.x*.07+f.x*.07;
    dark*=1.+min(0.,b.x*.35);
    for(int i=0;i<marks;i++) {
      vec3 q=vec3(rest.x,-abs(rest.y),rest.z)-prints[i].xyz*vec3(1.,-1.,1.);
      float r=length(q)/prints[i].w;
      if(r<1.&&own.a>.5) {
        vec3 m=normalize(nn),tx=normalize(cross(m,vec3(.3,.2,1.))),ty=cross(m,tx);
        vec4 h=texture(thumb,vec2(dot(q,tx),dot(q,ty))/prints[i].w*.5+.5);
        float k=h.a*(1.-smoothstep(.55,1.,r));
        n=normalize(n+(tx*(h.x-.5)+ty*(h.y-.5))*.95*k);
        dark*=1.-.1*k*(1.-h.z);
      }
    }
    if(paintBox.z>0.) {
      vec2 u=(rest.xz-paintBox.xy)/paintBox.zw;
      vec4 t=texture(paint,vec3(u,c2.y));
      float k=t.a*smoothstep(.35,.65,own.a);
      if(k>.002) {
        // what somebody drew inside the lines: pressed in with a brush
        vec3 dx=dFdx(w),dy=dFdy(w),m=normalize(nn),r1=cross(dy,m),r2=cross(m,dx);
        float det=dot(dx,r1);
        vec3 g=sign(det)*(dFdx(k)*r1+dFdy(k)*r2);
        n=normalize(abs(det)*n+g*.0042);
        base=mix(base,pow(t.rgb/max(t.a,.004),vec3(2.2))*(1.+a.x*.12+b.x*.07),k);
        dark*=1.-.5*k*(1.-k);
      }
    }
  } else if(kind==1) {
    // an eye: a white ball of clay with varnish on it, and a black middle
    vec3 q=normalize(rest);
    float e=acos(clamp(q.x,-1.,1.)),p=c2.x,aa=fwidth(e);
    base=mix(vec3(.022,.016,.022),base,smoothstep(p-aa,p+aa,e));
    rough=.1;
    gloss=mix(1.6,1.,smoothstep(p-aa,p+aa,e));
    n=normalize(n+(texture(dust,at*.6).yzw-.5)*.03);
  } else {
    vec4 f=texture(dust,at*9.)-.5;
    n=normalize(n-f.yzw*.05);
  }
  float turn=6.283*fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584)))),sh=shade(w,normalize(nn),turn),
      nl=dot(n,L),nv=max(dot(n,v),.02);
  vec3 warm=base/max(.05,max(base.r,max(base.g,base.b)));
  // clay lets a little light in: where it turns away from the lamp its own colour gets deeper, not grey
  vec3 wrap=.18+.17*warm,d=max(vec3(0.),(nl+wrap)/(1.+wrap));
  d*=mix(d,vec3(1.),.45);
  vec3 s3=pow(vec3(sh),1./(1.+.6*warm));
  float near=smoothstep(.55,0.,w.z),seen=mix(1.,open_(w.xy+n.xy*.07),near*.85),
      floor_=mix(1.,lit(w.xy+n.xy*.06),near);
  vec3 dk=vec3(dark);
  dk=max(dk,((dk*(2.04*base-.33)-4.8*base+.64)*dk+2.76*base+.69)*dk);
  // light that goes around in a corner takes the colour along
  vec3 E=key*panes(w)*d*s3*mix(1.,dark,.35)
      +(sky*(.55+.45*n.z)+back*max(0.,.5+.5*dot(n,normalize(vec3(-.7,.5,.35))))+low*(.5-.5*n.z)
      *mix(.35,1.,floor_)*seen)*dk;
  vec3 c=base*E;
  vec3 h=normalize(L+v);
  float al=rough*rough,w2=min(1.,al+.16),nh=max(dot(n,h),0.),D2=al*al/(w2*w2)/(PI*pow(nh*nh*(w2*w2-1.)+1.,2.))
      *w2*w2/(al*al),fr=pow(1.-nv,5.);
  if(kind==1||rough<.25) {
    // what shines shows the window itself
    vec3 r=reflect(-v,n);
    vec2 u=vec2(dot(r,Lx),dot(r,Ly))/max(.05,dot(r,L));
    vec2 a=abs(u)-vec2(.36,.46);
    float e=smoothstep(.05,-.03,max(a.x,a.y))*step(0.,dot(r,L)),x=smoothstep(.015,.05,abs(u.x))
        *smoothstep(.015,.05,abs(u.y+.05));
    c+=gloss*(vec3(.9)*e*x*(.25+.75*sh)+.045*(.4+.6*smoothstep(-.3,.8,r.z))*sky*(1.+5.*fr));
  } else c+=key*max(nl,0.)*sh*D2*.012*gloss+(sky+back)*pow(1.-nv,3.)*.13*dark*(.3+.7*warm);
  o=vec4(c,alone>.5?1.:sharp(dot(eye-w,V[2])));
}`
// ---- the table and the wall behind it, one sheet
const SET_VS = HEAD
  + `
layout(location=0) in vec3 p;
layout(location=1) in vec3 n;
uniform mat4 VP;uniform vec3 move;uniform vec2 turn;out vec3 w,nn,own;
vec3 r_(vec3 v) {
  return vec3(turn.x*v.x-turn.y*v.y,turn.y*v.x+turn.x*v.y,v.z);
}
void main() {
  w=r_(p)+move;
  own=n;
  nn=r_(n);
  gl_Position=VP*vec4(w,1.);
}`
const SET_FS = HEAD
  + `
in vec3 w,nn,own;out vec4 o;uniform vec3 table,wall,tint,inkNow;uniform sampler2D ink,now,said,stamp;
uniform vec4 sheet,ruler,label;uniform vec2 rise,turn;uniform float gone;uniform mat3 V;
uniform float alone,strength;`
  + LIGHT
  + `
void main() {
  vec3 n=normalize(mix(normalize(nn),vec3(.34*turn.y,-.34*turn.x,.94),smoothstep(0.,.7,w.z))),
      v=normalize(eye-w);
  float flat_=smoothstep(.02,.0,w.z);
  vec3 base=mix(table,wall,smoothstep(rise.x,rise.y,w.z));
  vec4 a=texture(dust,w*.9)-.5,b=texture(dust,w*3.3+.2)-.5,f=texture(dust,w*13.)-.5;
  vec3 g=(a.yzw*.06+b.yzw*.05+f.yzw*.028)*strength;
  n=normalize(n-g+n*dot(g,n));
  base*=1.+(a.x*.05+b.x*.03+f.x*.025)*strength;
  float deepen=1.;
  // metres, pressed into the table: a line for every half of one, and a number for the whole ones. ruler: where 0 is, how
  // long one is, from y to y; label: its y, height, how many metres there are (at most 12), how deep
  if(label.w>0.&&flat_>0.) {
    float x=(w.x-ruler.x)/ruler.y,i=floor(x*2.+.5),e=(x-i*.5)*ruler.y,big=step(abs(mod(i,2.)),.1),
        r=mix(.0062,.0105,big),q=abs(e)/r,aa=fwidth(e)/r;
    float on_=label.w*step(-.1,i)*step(i,2.*label.z-.9)*smoothstep(ruler.z-.01,ruler.z+.01,w.y)
        *smoothstep(ruler.w,ruler.w-.3,w.y);
    float t=on_*(1.-smoothstep(.75-aa,1.25+aa,q)),s=on_*smoothstep(.3,.9,q)
        *(1.-smoothstep(1.,1.7+aa,q))/(1.+aa);
    n=normalize(n-vec3(sign(e)*s*.5,0.,0.));
    base*=1.-.4*t;
    float j=floor(x+.5),u=(x-j)*ruler.y/(label.y*1.7)+.5,v=(w.y-label.x)/label.y;
    if(j>=0.&&j<label.z&&u>0.&&u<1.&&v>0.&&v<1.) {
      vec2 at=vec2((j+u)/12.,v);
      vec4 k=texture(stamp,at);
      n=normalize(n+vec3(k.xy-.5,0.)*1.5*label.w);
      base*=1.-.42*k.z*label.w;
    }
  }
  if(sheet.z>0.&&flat_>0.) {
    vec2 u=(w.xy-sheet.xy)/sheet.zw;
    if(u.x>0.&&u.x<1.&&u.y>0.&&u.y<1.) {
      vec4 k=texture(ink,u);
      vec3 t=min(min(k.rgb,texture(said,u).rgb),mix(vec3(1.),inkNow,texture(now,u).r));
      float n2=k.a*4.+texture(now,u).r;
      base*=mix(t*mix(vec3(1.),.35+.65*t/max(.05,max(t.r,max(t.g,t.b))),clamp(n2-1.,0.,1.)*.42),vec3(1.),gone);
    }
  }
  float nl=max(0.,(dot(n,L)+.1)/1.1),in_=smoothstep(.5,.44,max(abs(on(w.xy).x-.5),abs(on(w.xy).y-.5)))
      *smoothstep(.5,.0,w.z),s=mix(1.,lit(w.xy),in_),k=mix(1.,open_(w.xy),in_);
  // a shadow of clay is never grey: light that went through and around things took their colour along
  vec3 s3=pow(vec3(s),vec3(1.)/(1.+.9*tint))+tint*tint*.16*(1.-s)*(.4+.6*k),
      k3=pow(vec3(k),vec3(1.)/(1.+1.1*tint));
  vec3 E=key*mix(panes(w),1.02,smoothstep(.05,1.1,w.z))*nl*s3*mix(1.,k,.3)
      +(sky*(.6+.4*n.z)+back*max(0.,.35+.5
      *dot(n,normalize(vec3(-.5*turn.x+.6*turn.y,-.5*turn.y-.6*turn.x,.6)))))*k3;
  if(alone>.5) {
    vec3 E0=key*nl+sky+back*.5;
    float q=dot(E,vec3(.33))/dot(E0,vec3(.33));
    o=vec4(tint*.1*(1.-q),1.-q);
    o.a=clamp(1.-q,0.,1.);
    o.rgb=vec3(.16,.07,.05)*o.a;
    return;
  }
  vec3 c=base*E;
  float fr=pow(1.-max(dot(n,v),0.),5.);
  c+=(sky*.5+key*.1)*fr*.12*k;
  o=vec4(c,sharp(dot(eye-w,V[2])));
}`
// ---- the lens, and from light to the screen
const LENS_FS = HEAD
  + `
in vec2 t;out vec4 o;uniform sampler2D s;uniform vec2 px;uniform float most;
void main() {
  vec4 m=texture(s,t);
  float own=abs(m.a)*most;
  vec3 c=m.rgb;
  float W=1.;
  for(int i=1;i<56;i++) {
    float r=sqrt(float(i)/56.)*most,a=float(i)*2.39996;
    vec4 q=texture(s,t+vec2(cos(a),sin(a))*r*px);
    float k=abs(q.a)*most;
    if(q.a>m.a)k=min(k,own*1.6);
    float g=smoothstep(r-1.,r+1.,k);
    c+=mix(c/W,q.rgb,g);
    W+=1.;
  }
  o=vec4(c/W,own);
}`
const OUT_FS = HEAD
  + `
in vec2 t;out vec4 o;uniform sampler2D s,far;uniform float soft,glow,alone;uniform vec2 size;
vec3 film(vec3 c) {
  float x=min(c.r,min(c.g,c.b)),f=x<.08?x-6.25*x*x:.04;
  c-=f;
  float p=max(c.r,max(c.g,c.b));
  const float S=.76,D=.24;
  if(p<S)return c;
  float n=1.-D*D/(p+D-S);
  c*=n/p;
  return mix(c,vec3(n),1.-1./(.15*(p-n)+1.));
}
vec3 srgb(vec3 c) {
  return mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031,c));
}
void main() {
  vec4 c=texture(s,t);
  if(alone>.5) {
    float a=clamp(c.a,0.,1.);
    o=vec4(a>.001?srgb(film(c.rgb/a))*a:vec3(0.),a);
    return;
  }
  if(soft>0.) {
    vec4 q=texture(far,t);
    float a=abs(c.a);
    for(int i=0;i<8;i++) {
      float h=float(i)*.785398;
      a=min(a,abs(texture(s,t+vec2(cos(h),sin(h))*1.6/size).a));
    }
    c.rgb=mix(c.rgb,q.rgb,smoothstep(.3,1.5,a*soft));
  }
  vec2 u=t-.5;
  c.rgb*=1.-glow*dot(u,u);
  float g=fract(52.9829*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))-.5;
  o=vec4(srgb(film(c.rgb))+g*.006,1.);
}`
// ---- the marker: every stroke a row of short rods, the darkest wins, so a stroke does not darken itself; strokes lie over each other
const INK_VS = HEAD
  + `
layout(location=0) in vec4 ab;
layout(location=1) in vec3 lr;
uniform vec4 sheet;out vec2 q;flat out vec4 e;flat out vec3 l;
void main() {
  vec2 a=ab.xy,b=ab.zw,d=b-a;
  float n=length(d);
  d=n>1e-6?d/n:vec2(1.,0.);
  vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1);
  float r=lr.y*1.3;
  q=mix(a-d*r,b+d*r,c.x)+vec2(-d.y,d.x)*r*(c.y*2.-1.);
  e=ab;
  l=lr;
  gl_Position=vec4((q-sheet.xy)/sheet.zw*2.-1.,0.,1.);
}`
const INK_FS = HEAD
  + `
in vec2 q;flat in vec4 e;flat in vec3 l;out vec4 o;uniform sampler3D dust;uniform float seed;
uniform vec4 direct;
void main() {
  vec2 a=e.xy,d=e.zw-a,f=q-a;
  float n=dot(d,d),h=n>0.?clamp(dot(f,d)/n,0.,1.):0.;
  vec2 x=f-d*h;
  float r=length(x),u=(d.x*f.y-d.y*f.x)/sqrt(max(n,1e-12))/l.y,s=l.x+h*sqrt(n),R=l.y
      *(1.+.07*(texture(dust,vec3(q*9.,seed)).x-.5)+.05*(texture(dust,vec3(q*31.,seed)).x-.5)),k=r/R,aa=1.1
      *fwidth(q.x)/R;
  float grain=texture(dust,vec3(u*1.1,s*.9,seed*.37)).x*.6+texture(dust,vec3(u*3.7,s*1.7,seed*.71)).x*.4;
  float side=h>0.&&h<1.?abs(u):0.;
  float c=.95+.14*(grain-.5)+.05*smoothstep(.6,.95,side)+.05*l.z;
  o=vec4(c*(1.-smoothstep(1.-aa,1.+aa,k)));
  if(direct.a>.5)o=vec4(mix(vec3(1.),direct.rgb,o.r),0.);
}`
// coloured in, with the same marker: wide stripes to and fro, a seam where two of them meet
const FILL_FS = HEAD
  + `
in vec2 t;out vec4 o;uniform vec4 sheet;uniform vec3 color;uniform sampler2D s;uniform sampler3D dust;
uniform float wide;uniform vec4 reach;uniform float done;
void main() {
  vec2 q=t*sheet.zw+sheet.xy;
  float m=texture(s,t).r;
  vec2 d=vec2(.5,.866);
  float a=dot(q,vec2(-d.y,d.x)),b=dot(q,d);
  a+=.006*(texture(dust,vec3(q*2.2,.3)).x-.5)*2.;
  float i=floor(a/wide),f=fract(a/wide),g=texture(dust,vec3(f*1.3,b*.8,i*.173)).x*.5
      +texture(dust,vec3(f*4.1,b*1.5,i*.317)).x*.5,seam=smoothstep(.16,.02,f)+smoothstep(.9,.99,f)*.3;
  float i0=floor(reach.x/wide),n=floor(reach.y/wide)-i0+1.,along=(b-reach.z)/max(.001,reach.w-reach.z);
  if(mod(i,2.)>.5)along=1.-along;
  if((i-i0+clamp(along,0.,1.))/n>done)m=0.;
  float c=(.72+.34*(g-.5)+.2*seam)*smoothstep(.45,.6,m);
  o=vec4(mix(vec3(1.),color,c),.25*c);
}`
const TEX_FS = HEAD
  + `
in vec2 t;out vec4 o;uniform sampler2D s;uniform vec3 color;
void main() {
  float c=texture(s,t).r;
  o=vec4(mix(vec3(1.),color,c),.25*c);
}`

export const color = h => [1, 3, 5].map(i => {
  const v = parseInt(h.slice(i, i + 2), 16) / 255
  return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4
})
export const persp = (fovy, aspect, n, f, sx = 0, sy = 0) => {
  const t = 1 / Math.tan(fovy / 2)
  return new Float32Array([t / aspect, 0, 0, 0, 0, t, 0, 0, sx, sy, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0])
}

export function createClay(canvas, {size = 2048, slices = 1024, looks = 16, samples = 4} = {}) {
  const gl = canvas.getContext('webgl2', {alpha: false, antialias: false, powerPreference: 'high-performance'})
  if (!gl) return null
  gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')
  gl.getExtension('OES_texture_float_linear')
  const make = (vs, fs) => {
    const p = gl.createProgram()
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const o = gl.createShader(t)
      gl.shaderSource(o, s)
      gl.compileShader(o)
      gl.attachShader(p, o)
    }
    gl.linkProgram(p)
    let u
    return {
      p,
      get u() {
        if (!u) {
          if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
            throw new Error(
              gl.getProgramInfoLog(p) + gl.getAttachedShaders(p).map(s => gl.getShaderInfoLog(s)).join('')
            )
          }
          u = new Proxy({}, {get: (o, k) => k in o ? o[k] : o[k] = gl.getUniformLocation(p, k)})
        }
        return u
      }
    }
  }
  const clay = make(VS, FS)
  const set = make(SET_VS, SET_FS)
  const shadeP = make(SHADE_VS, SHADE_FS)
  const slice = make(SHADE_VS, SLICE_FS)
  const blur = make(QUAD, BLUR_FS)
  const lensP = make(QUAD, LENS_FS)
  const out = make(QUAD, OUT_FS)
  const inkP = make(INK_VS, INK_FS)
  const fillP = make(QUAD, FILL_FS)
  const texP = make(QUAD, TEX_FS)
  const tex = (w, h, inner, fmt, type, min = gl.LINEAR, mag = min === gl.LINEAR_MIPMAP_LINEAR ? gl.LINEAR : min, data = null) => {
    const t = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, fmt, type, data)
    for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, min], [gl.TEXTURE_MAG_FILTER, mag],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) {
      gl.texParameteri(gl.TEXTURE_2D, a, b)
    }
    return t
  }
  const frameOf = (c, d) => {
    const f = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, f)
    if (c) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, c, 0)
    if (d) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, d, 0)
    return f
  }
  const none = gl.createVertexArray()
  const W = 160
  const MAX = 200
  const rows = new Float32Array(W * MAX * 4)
  const rowsT = tex(W, MAX, gl.RGBA32F, gl.RGBA, gl.FLOAT, gl.NEAREST)
  const deepT = tex(size, size, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, gl.NEAREST)
  const deepF = frameOf(null, deepT)
  const NS = slices
  const sl = [0, 1, 2, 3].map(() => tex(NS, NS, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR_MIPMAP_LINEAR))
  const slF = sl.map(t => frameOf(t))
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  const blank = tex(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.NEAREST, gl.NEAREST, new Uint8Array([0, 0, 0, 0]))
  const white = tex(
    1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.NEAREST, gl.NEAREST, new Uint8Array([255, 255, 255, 255])
  )
  // ---- dust: a soft noise and where it rises, 32 x 32 x 32, without a seam
  const dust = gl.createTexture()
  {
    const N = 32
    const r = new Float32Array(N ** 3)
    const s = new Float32Array(N ** 3)
    const o = new Uint8Array(N ** 3 * 4)
    let q = 7
    const rnd = () => (q = Math.imul(q, 48271) % 2147483647, (q >>> 0) % 65536 / 65536)
    const at = (a, x, y, z) => a[(z & N - 1) * N * N + (y & N - 1) * N + (x & N - 1)]
    for (let f = 4, k = 1; f <= 16; f *= 2, k *= .5) {
      const g = Array.from({length: f ** 3}, rnd)
      const e = (x, y, z) => g[(z % f) * f * f + (y % f) * f + x % f]
      const m = t => t * t * (3 - 2 * t)
      for (let z = 0; z < N; z++) {
        for (let y = 0; y < N; y++) {
          for (let x = 0; x < N; x++) {
            const a = x * f / N
            const b = y * f / N
            const c = z * f / N
            const i = a | 0
            const j = b | 0
            const l = c | 0
            const u = m(a - i)
            const v = m(b - j)
            const w = m(c - l)
            let t = 0
            for (let n = 0; n < 8; n++) {
              t += e(i + (n & 1), j + (n >> 1 & 1), l + (n >> 2)) * (n & 1 ? u : 1 - u) * (n >> 1 & 1 ? v : 1 - v)
                * (n >> 2 ? w : 1 - w)
            }
            r[(z * N + y) * N + x] += t * k
          }
        }
      }
    }
    let lo = 1e9
    let hi = -1e9
    for (const v of r) {
      lo = Math.min(lo, v)
      hi = Math.max(hi, v)
    }
    r.forEach((v, i) => s[i] = (v - lo) / (hi - lo))
    for (let z = 0; z < N; z++) {
      for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
          const i = (z * N + y) * N + x
          o.set(
            [
              s[i] * 255, 127.5 + 300 * (at(s, x + 1, y, z) - at(s, x - 1, y, z)),
              127.5 + 300 * (at(s, x, y + 1, z) - at(s, x, y - 1, z)),
              127.5 + 300 * (at(s, x, y, z + 1) - at(s, x, y, z - 1))
            ].map(v => Math.max(0, Math.min(255, v))), i * 4
          )
        }
      }
    }
    gl.bindTexture(gl.TEXTURE_3D, dust)
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, N, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, o)
    gl.generateMipmap(gl.TEXTURE_3D)
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  }
  // ---- where a thumb was pressed into the clay: a soft, uneven dent, as slopes
  const thumb = (() => {
    const N = 64, o = new Uint8Array(N * N * 4)
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const a = (x + .5) / N * 2 - 1, b = (y + .5) / N * 2 - 1, way = Math.atan2(b, a)
        const r = Math.min(1, Math.hypot(a * 1.15, b) * (1.08 + .1 * Math.sin(2 * way + 1) + .06 * Math.sin(3 * way)))
        const slope = -.34 * Math.sin(Math.PI * r ** 1.4)
        const put = [.5 + .5 * slope * Math.cos(way), .5 + .5 * slope * Math.sin(way), r, 1 - r ** 4]
        o.set(put.map(v => 255 * v), (y * N + x) * 4)
      }
    }
    const t = tex(N, N, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR, o)
    gl.generateMipmap(gl.TEXTURE_2D)
    return t
  })()
  // ---- meshes
  const meshes = new Map()
  /** 28 bytes a corner, as field.js makes them. A name that is there already gets the new one. */
  function mesh(name, {verts, index}) {
    drop(name)
    const a = gl.createVertexArray()
    const vb = gl.createBuffer()
    const ib = gl.createBuffer()
    gl.bindVertexArray(a)
    gl.bindBuffer(gl.ARRAY_BUFFER, vb)
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW)
    for (let i = 0; i < 5; i++) gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0)
    gl.vertexAttribPointer(1, 4, gl.BYTE, true, 28, 12)
    gl.vertexAttribIPointer(2, 4, gl.UNSIGNED_BYTE, 28, 16)
    gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, 28, 20)
    gl.vertexAttribPointer(4, 4, gl.UNSIGNED_BYTE, true, 28, 24)
    gl.bindVertexArray(null)
    meshes.set(name, {
      a, vb, ib, n: index.length, t: index.BYTES_PER_ELEMENT === 4 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT
    })
  }
  function drop(name) {
    const m = meshes.get(name)
    if (!m) return
    gl.deleteVertexArray(m.a)
    gl.deleteBuffer(m.vb)
    gl.deleteBuffer(m.ib)
    meshes.delete(name)
  }
  // the table: flat, then a wide bend up into the wall
  const table_ = (() => {
    const P = []
    const tri = []
    const prof = [[-16, 0, 0, 1], [4.2, 0, 0, 1]]
    for (let i = 1; i <= 24; i++) {
      const a = i / 24 * Math.PI / 2
      prof.push([4.2 + 2.2 * Math.sin(a), 2.2 - 2.2 * Math.cos(a), -Math.sin(a), Math.cos(a)])
    }
    prof.push([6.4, 12, -1, 0])
    prof.forEach(([y, z, ny, nz]) => P.push(-24, y, z, 0, ny, nz, 24, y, z, 0, ny, nz))
    for (let i = 0; i < prof.length - 1; i++) {
      const a = 2 * i
      tri.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
    const a = gl.createVertexArray()
    gl.bindVertexArray(a)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(P), gl.STATIC_DRAW)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(tri), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0)
    gl.enableVertexAttribArray(1)
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12)
    gl.bindVertexArray(null)
    return {a, n: tri.length}
  })()
  const quad = () => {
    gl.bindVertexArray(none)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }
  const bind = (i, t, k = gl.TEXTURE_2D) => {
    gl.activeTexture(gl.TEXTURE0 + i)
    gl.bindTexture(k, t)
  }

  // ---- ink. Three layers: what is finished, the stroke under the pen, and what the page adds by itself while it is still growing
  const inks = {sheet: [0, 0, 0, 0], color: [1, 1, 1], nowOn: false, saidOn: false, gone: 0}
  const strokeB = gl.createBuffer()
  const strokeA = gl.createVertexArray()
  gl.bindVertexArray(strokeA)
  gl.bindBuffer(gl.ARRAY_BUFFER, strokeB)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 28, 0)
  gl.vertexAttribDivisor(0, 1)
  gl.enableVertexAttribArray(1)
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 16)
  gl.vertexAttribDivisor(1, 1)
  gl.bindVertexArray(null)
  const clear = (f, ...c) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, f)
    gl.clearColor(...c)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  }
  const mips = t => {
    bind(0, t)
    gl.generateMipmap(gl.TEXTURE_2D)
  }
  /** The part of the table that can be drawn on. */
  function sheet(x, y, w, h, px = 2048) {
    for (const k of ['ink', 'now', 'said']) {
      if (inks[k]) {
        gl.deleteTexture(inks[k])
        gl.deleteFramebuffer(inks[k + 'F'])
      }
    }
    inks.sheet = [x, y, w, h]
    inks.w = px
    inks.h = Math.round(px * h / w)
    inks.ink = tex(inks.w, inks.h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR_MIPMAP_LINEAR)
    inks.inkF = frameOf(inks.ink)
    inks.now = tex(inks.w, inks.h, gl.R8, gl.RED, gl.UNSIGNED_BYTE, gl.LINEAR)
    inks.nowF = frameOf(inks.now)
    inks.said = tex(inks.w, inks.h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR)
    inks.saidF = frameOf(inks.said)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    wipe()
  }
  const rods = (pts, r, seed) => {
    const o = []
    let s = 0
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, b] = [pts[i], pts[i + 1]]
      const l = Math.hypot(b[0] - a[0], b[1] - a[1])
      const pool = Math.max(0, 1 - s / (r * 1.6)) + (i > pts.length - 4 ? .5 : 0)
      o.push(a[0], a[1], b[0], b[1], s, r * (1 + .05 * Math.sin(s * 21 + seed * 40)), pool)
      s += l
    }
    return new Float32Array(o)
  }
  function rodsInto(f, pts, r, seed, direct, fresh) {
    const o = rods(pts, r, seed)
    gl.bindFramebuffer(gl.FRAMEBUFFER, f)
    gl.viewport(0, 0, inks.w, inks.h)
    gl.disable(gl.DEPTH_TEST)
    gl.disable(gl.CULL_FACE)
    if (fresh) {
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
    }
    gl.enable(gl.BLEND)
    gl.blendEquation(direct ? gl.MIN : gl.MAX)
    gl.blendFunc(gl.ONE, gl.ONE)
    gl.useProgram(inkP.p)
    gl.uniform4fv(inkP.u.sheet, inks.sheet)
    gl.uniform1f(inkP.u.seed, seed)
    gl.uniform4fv(inkP.u.direct, direct ? [...direct, 1] : [0, 0, 0, 0])
    bind(0, dust, gl.TEXTURE_3D)
    gl.uniform1i(inkP.u.dust, 0)
    gl.bindVertexArray(strokeA)
    gl.bindBuffer(gl.ARRAY_BUFFER, strokeB)
    gl.bufferData(gl.ARRAY_BUFFER, o, gl.DYNAMIC_DRAW)
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, o.length / 7)
    gl.blendEquation(gl.FUNC_ADD)
    gl.disable(gl.BLEND)
    gl.bindVertexArray(null)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  }
  /** The stroke that is being drawn: points, its half width, its colour (what the ink lets through). */
  function stroke(pts, r, col, seed = .1) {
    inks.color = col
    inks.nowOn = pts.length > 1
    rodsInto(inks.nowF, pts, r, seed, null, true)
  }
  const press = (prog, go, f = inks.inkF) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, f)
    gl.viewport(0, 0, inks.w, inks.h)
    gl.disable(gl.DEPTH_TEST)
    gl.enable(gl.BLEND)
    gl.blendEquationSeparate(gl.MIN, gl.FUNC_ADD)
    gl.blendFunc(gl.ONE, gl.ONE)
    gl.useProgram(prog.p)
    go(prog.u)
    quad()
    gl.blendEquation(gl.FUNC_ADD)
    gl.disable(gl.BLEND)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  }
  /** It is finished: now it belongs to the sheet. dry(): after the last one, so that it also looks good from far away.
      */
  function keep() {
    press(texP, u => {
      bind(0, inks.now)
      gl.uniform1i(u.s, 0)
      gl.uniform3fv(u.color, inks.color)
    })
    inks.nowOn = false
  }
  const dry = () => mips(inks.ink)
  /** What an outline encloses, as a mask. Delete it with free(). */
  function mask(pts) {
    const c = document.createElement('canvas')
    const [x, y, w, h] = inks.sheet
    c.width = inks.w >> 1
    c.height = inks.h >> 1
    const g = c.getContext('2d')
    g.fillStyle = '#000'
    g.fillRect(0, 0, c.width, c.height)
    g.fillStyle = '#fff'
    g.beginPath()
    pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo']((p[0] - x) / w * c.width, (p[1] - y) / h * c.height))
    g.fill()
    const t = tex(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c)
    let a0 = 1e9
    let a1 = -1e9
    let b0 = 1e9
    let b1 = -1e9
    for (const [X, Y] of pts) {
      const a = -.866 * X + .5 * Y
      const b = .5 * X + .866 * Y
      a0 = Math.min(a0, a)
      a1 = Math.max(a1, a)
      b0 = Math.min(b0, b)
      b1 = Math.max(b1, b)
    }
    return {t, reach: [a0, a1, b0, b1]}
  }
  const free = m => gl.deleteTexture(m.t)
  /** Coloured in, as far as `done` says. */
  const fill = (m, col, wide = .03, done = 2, f = inks.inkF) => press(
    fillP,
    u => {
      bind(0, m.t)
      gl.uniform1i(u.s, 0)
      bind(1, dust, gl.TEXTURE_3D)
      gl.uniform1i(u.dust, 1)
      gl.uniform4fv(u.sheet, inks.sheet)
      gl.uniform3fv(u.color, col)
      gl.uniform1f(u.wide, wide)
      gl.uniform4fv(u.reach, m.reach)
      gl.uniform1f(u.done, done)
    }, f
  )
  /** What the page adds: [{pts, r, color, seed} or {mask, color, wide, done}], all of it anew for every picture. */
  function said(list) {
    inks.saidOn = list.length > 0
    clear(inks.saidF, 1, 1, 1, 0)
    for (const o of list) {
      o.mask
        ? fill(o.mask, o.color, o.wide, o.done, inks.saidF)
        : o.pts.length > 1 && rodsInto(inks.saidF, o.pts, o.r, o.seed || .1, o.color)
    }
  }
  /** A stroke of the page that is finished. */
  const line = (pts, r, col, seed) => rodsInto(inks.inkF, pts, r, seed, col)
  function wipe() {
    clear(inks.inkF, 1, 1, 1, 0)
    clear(inks.nowF, 0, 0, 0, 0)
    clear(inks.saidF, 1, 1, 1, 0)
    dry()
    inks.nowOn = inks.saidOn = false
  }

  // ---- what is pressed into the table: a picture, white where it is deep; the slopes are found here
  let stampT = null
  function stamp(c) {
    const g = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
    const w = c.width
    const h = c.height
    const o = new Uint8Array(w * h * 4)
    const v = (x, y) => g[(Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))) * 4]
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = ((h - 1 - y) * w + x) * 4
        o[i] = 127.5 + .5 * (v(x + 1, y) - v(x - 1, y))
        o[i + 1] = 127.5 - .5 * (v(x, y + 1) - v(x, y - 1))
        o[i + 2] = v(x, y)
        o[i + 3] = 255
      }
    }
    if (stampT) gl.deleteTexture(stampT)
    stampT = tex(w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR, o)
    gl.generateMipmap(gl.TEXTURE_2D)
    const e = gl.getExtension('EXT_texture_filter_anisotropic')
    if (e) gl.texParameteri(gl.TEXTURE_2D, e.TEXTURE_MAX_ANISOTROPY_EXT, 8)
  }
  const paints = new Map()
  const noPaint = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, noPaint)
  gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, 1, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
  /** Several pictures of the same size, one for each face that a creature can make. */
  function paint(name, list) {
    unpaint(name)
    const t = gl.createTexture()
    const {width: w, height: h} = list[0]
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.floor(Math.log2(Math.max(w, h))) + 1, gl.RGBA8, w, h, list.length)
    list.forEach((c, i) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, w, h, 1, gl.RGBA, gl.UNSIGNED_BYTE, c))
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY)
    for (const [a, b] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]
    ]) {
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, a, b)
    }
    paints.set(name, t)
  }
  function unpaint(name) {
    if (paints.has(name)) gl.deleteTexture(paints.get(name))
    paints.delete(name)
  }

  // ---- rooms for the picture, and how much work goes into it
  let room = null
  let cut = NS
  const how = {looks, slices: NS, samples: Math.min(samples, gl.getParameter(gl.MAX_SAMPLES)), lens: true}
  function roomFor(w, h) {
    if (room?.w === w && room.h === h && room.n === how.samples) return room
    if (room) {
      room.r.forEach(x => gl.deleteRenderbuffer(x))
      room.t.forEach(x => gl.deleteTexture(x))
      room.f.forEach(x => gl.deleteFramebuffer(x))
    }
    const f = gl.createFramebuffer()
    const r = [gl.RGBA16F, gl.DEPTH_COMPONENT24].map((k, i) => {
      const b = gl.createRenderbuffer()
      gl.bindRenderbuffer(gl.RENDERBUFFER, b)
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, how.samples, k, w, h)
      gl.bindFramebuffer(gl.FRAMEBUFFER, f)
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, i ? gl.DEPTH_ATTACHMENT : gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, b)
      return b
    })
    const a = tex(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT)
    const b = tex(w >> 1, h >> 1, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT)
    return room = {w, h, n: how.samples, r, t: [a, b], f: [f, frameOf(a), frameOf(b)]}
  }

  /** view: {eye, at, up, fov, shift, near, far, flat}; light: {from, key, sky, low, back, gobo, pane, soft, mid,
      slide}; focus: [x, y, half width of what gets shadows, height]; lens: [strength, distance, most px, sharp zone];
      things: [{mesh, paint, paintBox, prints, quiet, of: [{bones: [matrix], color, kind, rough, gloss, grain, seed,
      pale, face, pupil}]}]; turn: how far the wall behind is turned; move: where it stands; ink: true, or [x, y]: the
      sheet lies so far away from its place */
  function frame({
    view, light, focus, lens = [0, 1, 0], things, table, wall, tint = [1, .5, .4], rise = [.1, 1.6],
    ruler = [0, 1, 0, 0], label = [0, 1, 0, 0], ink = false, move = [0, 0, 0], turn = 0, strength = 1, glow = .25,
    into = null, alone = false, time = 0
  }) {
    const w = into ? into[0] : canvas.width
    const h = into ? into[1] : canvas.height
    const R = roomFor(w, h)
    const L = norm(light.from)
    const Lx = norm(cross([0, 0, 1], L))
    const Ly = cross(L, Lx)
    const [fx, fy, fr, fh] = focus
    const NS = how.slices
    const about = [Math.cos(turn), Math.sin(turn)]
    if (NS !== cut) {
      for (const t of sl) {
        bind(0, t)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, NS, NS, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
      }
      cut = NS
    }
    let n = 0
    for (const t of things) {
      t.row = n
      for (const o of t.of) {
        if (n >= MAX) break
        const at = n++ * W * 4
        const B = o.bones
        for (let i = 0; i < B.length; i++) {
          const m = B[i]
          const q = at + i * 12
          rows[q] = m[0]
          rows[q + 1] = m[4]
          rows[q + 2] = m[8]
          rows[q + 3] = m[12]
          rows[q + 4] = m[1]
          rows[q + 5] = m[5]
          rows[q + 6] = m[9]
          rows[q + 7] = m[13]
          rows[q + 8] = m[2]
          rows[q + 9] = m[6]
          rows[q + 10] = m[10]
          rows[q + 11] = m[14]
        }
        const c = o.color || ONE
        const a = at + 576
        rows[a] = c[0]
        rows[a + 1] = c[1]
        rows[a + 2] = c[2]
        rows[a + 3] = o.kind || 0
        rows[a + 4] = o.kind === 1 ? o.pupil ?? .5 : o.pale || 0
        rows[a + 5] = o.face || 0
        rows[a + 6] = 0
        rows[a + 7] = o.kind === 1 ? .1 : o.rough ?? .5
        rows[a + 8] = o.gloss ?? 1
        rows[a + 9] = o.grain ?? 1
        rows[a + 10] = o.seed ?? 0
        rows[a + 11] = 0
      }
    }
    bind(0, rowsT)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W, Math.max(1, n), gl.RGBA, gl.FLOAT, rows)
    const all = u => {
      for (const t of things) {
        if (t.quiet || !t.of.length) continue
        const m = meshes.get(t.mesh)
        if (!m) continue
        gl.uniform1i(u.row, t.row)
        gl.bindVertexArray(m.a)
        gl.drawElementsInstanced(gl.TRIANGLES, m.n, m.t, 0, t.of.length)
      }
    }
    gl.disable(gl.BLEND)
    gl.disable(gl.CULL_FACE)
    gl.enable(gl.DEPTH_TEST)
    gl.depthMask(true)
    // the shadow map of the clay itself
    const far = 3 * fr + 2
    const ort = (r, nn, ff) => new Float32Array([1 / r, 0, 0, 0, 0, 1 / r, 0, 0, 0, 0, -2 / (ff - nn), 0, 0, 0,
      -(ff + nn) / (ff - nn), 1])
    const K = mul(
      ort(fr, .01, 2 * far),
      look([fx + L[0] * far, fy + L[1] * far, fh * .4 + L[2] * far], [fx, fy, fh * .4], [0, 1, .001])
    )
    gl.useProgram(shadeP.p)
    gl.bindFramebuffer(gl.FRAMEBUFFER, deepF)
    gl.viewport(0, 0, size, size)
    gl.clear(gl.DEPTH_BUFFER_BIT)
    gl.enable(gl.POLYGON_OFFSET_FILL)
    gl.polygonOffset(1.5, 3)
    gl.uniform1i(shadeP.u.rows, 0)
    gl.uniformMatrix4fv(shadeP.u.VP, false, K)
    gl.uniform2f(shadeP.u.lean, 0, 0)
    all(shadeP.u)
    gl.disable(gl.POLYGON_OFFSET_FILL)
    // the table: in slices, along the light and straight down
    gl.disable(gl.DEPTH_TEST)
    const flat = new Float32Array([1 / fr, 0, 0, 0, 0, 1 / fr, 0, 0, 0, 0, 0, 0, -fx / fr, -fy / fr, 0, 1])
    const HS = [.018, .07, .18, .42]
    const HA = [.02, .07, .16, .34]
    for (const [i, lean, H] of [[0, [L[0] / L[2], L[1] / L[2]], HS], [2, [0, 0], HA]]) {
      gl.useProgram(slice.p)
      gl.uniform1i(slice.u.rows, 0)
      bind(0, rowsT)
      gl.bindFramebuffer(gl.FRAMEBUFFER, slF[i])
      gl.viewport(0, 0, NS, NS)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.enable(gl.BLEND)
      gl.blendEquation(gl.MAX)
      gl.blendFunc(gl.ONE, gl.ONE)
      gl.uniformMatrix4fv(slice.u.VP, false, flat)
      gl.uniform2fv(slice.u.lean, lean)
      gl.uniform4fv(slice.u.H, H)
      all(slice.u)
      gl.blendEquation(gl.FUNC_ADD)
      gl.disable(gl.BLEND)
      const s = light.soft ?? 1
      const r = (i ? [.014, .036, .075, .15] : [.005, .018, .052, .125].map(v => v * s)).map(v => v / (2 * fr))
      gl.useProgram(blur.p)
      gl.uniform1i(blur.u.s, 0)
      gl.uniform4fv(blur.u.R, r)
      gl.uniform1f(blur.u.size, NS)
      for (const [a, b, d] of [[i, i + 1, [1, 0]], [i + 1, i, [0, 1]]]) {
        bind(0, sl[a])
        gl.generateMipmap(gl.TEXTURE_2D)
        gl.bindFramebuffer(gl.FRAMEBUFFER, slF[b])
        gl.uniform2fv(blur.u.d, d)
        quad()
      }
    }
    // the picture
    const P = view.flat
      ? (() => {
          const [a, b] = view.flat
          return new Float32Array([1 / a, 0, 0, 0, 0, 1 / b, 0, 0, 0, 0, -.1, 0, view.shift?.[0] || 0,
            view.shift?.[1] || 0, 0, 1])
        })()
      : persp(view.fov, w / h, view.near || .05, view.far || 40, ...(view.shift || [0, 0]))
    const Vm = look(view.eye, view.at, view.up || [0, 0, 1])
    const VP = mul(P, Vm)
    const V3 = new Float32Array([Vm[0], Vm[4], Vm[8], Vm[1], Vm[5], Vm[9], Vm[2], Vm[6], Vm[10]])
    gl.enable(gl.DEPTH_TEST)
    gl.bindFramebuffer(gl.FRAMEBUFFER, R.f[0])
    gl.viewport(0, 0, w, h)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    const mid = light.mid || [fx, fy]
    const common = p => {
      gl.useProgram(p.p)
      const u = p.u
      gl.uniformMatrix4fv(u.VP, false, VP)
      gl.uniformMatrix3fv(u.V, false, V3)
      for (const [k, v] of [['eye', view.eye], ['L', L], ['Lx', Lx], ['Ly', Ly], ['key', light.key],
        ['sky', light.sky], ['low', light.low], ['back', light.back]]) {
        gl.uniform3fv(u[k], v)
      }
      gl.uniform4f(u.map, fx, fy, fr, 0)
      gl.uniform3f(u.mid, mid[0], mid[1], 0)
      gl.uniform2f(u.slide, light.slide?.[0] || 0, light.slide?.[1] || 0)
      gl.uniformMatrix4fv(u.K, false, K)
      gl.uniform3f(u.kk, 1 / (2 * fr), 2 * far, 0)
      gl.uniform1f(u.gobo, light.gobo ?? 0)
      gl.uniform1f(u.pane, light.pane ?? .6)
      gl.uniform1f(u.time, time)
      gl.uniform1i(u.looks, how.looks)
      gl.uniform3f(u.lens, lens[0], lens[1], lens[3] ?? .1)
      bind(1, sl[0])
      gl.uniform1i(u.thrown, 1)
      bind(2, sl[2])
      gl.uniform1i(u.under, 2)
      bind(3, deepT)
      gl.uniform1i(u.deep, 3)
      bind(4, dust, gl.TEXTURE_3D)
      gl.uniform1i(u.dust, 4)
      return u
    }
    let u = common(clay)
    gl.uniform1f(u.alone, alone ? 1 : 0)
    bind(0, rowsT)
    gl.uniform1i(u.rows, 0)
    bind(5, thumb)
    gl.uniform1i(u.thumb, 5)
    gl.uniform1i(u.paint, 8)
    for (const t of things) {
      const m = meshes.get(t.mesh)
      if (!m || !t.of.length) continue
      gl.uniform1i(u.marks, t.prints ? Math.min(6, t.prints.length) : 0)
      if (t.prints?.length) gl.uniform4fv(u.prints, t.prints.slice(0, 6).flat())
      const p = t.paint && paints.get(t.paint)
      bind(8, p || noPaint, gl.TEXTURE_2D_ARRAY)
      gl.uniform4fv(u.paintBox, p ? t.paintBox : [0, 0, 0, 0])
      gl.uniform1i(u.row, t.row)
      gl.bindVertexArray(m.a)
      gl.drawElementsInstanced(gl.TRIANGLES, m.n, m.t, 0, t.of.length)
    }
    u = common(set)
    gl.uniform3fv(u.table, table)
    gl.uniform3fv(u.wall, wall || table)
    gl.uniform3fv(u.tint, tint)
    gl.uniform2fv(u.rise, rise)
    gl.uniform3fv(u.move, move)
    gl.uniform2fv(u.turn, about)
    gl.uniform1f(u.alone, alone ? 1 : 0)
    gl.uniform1f(u.strength, strength)
    gl.uniform4fv(
      u.sheet,
      ink ? [inks.sheet[0] + (ink[0] || 0), inks.sheet[1] + (ink[1] || 0), inks.sheet[2], inks.sheet[3]] : [0, 0, 0, 0]
    )
    gl.uniform1f(u.gone, inks.gone)
    gl.uniform4fv(u.ruler, ruler)
    gl.uniform4fv(u.label, label)
    gl.uniform3fv(u.inkNow, inks.color)
    bind(5, ink && inks.ink || white)
    gl.uniform1i(u.ink, 5)
    bind(6, ink && inks.nowOn ? inks.now : blank)
    gl.uniform1i(u.now, 6)
    bind(7, stampT || blank)
    gl.uniform1i(u.stamp, 7)
    bind(8, ink && inks.saidOn ? inks.said : white)
    gl.uniform1i(u.said, 8)
    gl.bindVertexArray(table_.a)
    gl.drawElements(gl.TRIANGLES, table_.n, gl.UNSIGNED_SHORT, 0)
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, R.f[0])
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, R.f[1])
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST)
    gl.disable(gl.DEPTH_TEST)
    const soft = alone || !how.lens ? 0 : lens[2]
    if (soft > 0) {
      gl.useProgram(lensP.p)
      gl.bindFramebuffer(gl.FRAMEBUFFER, R.f[2])
      gl.viewport(0, 0, w >> 1, h >> 1)
      bind(0, R.t[0])
      gl.uniform1i(lensP.u.s, 0)
      gl.uniform2f(lensP.u.px, 1 / w, 1 / h)
      gl.uniform1f(lensP.u.most, soft)
      quad()
    }
    gl.useProgram(out.p)
    gl.bindFramebuffer(gl.FRAMEBUFFER, into ? into[2] : null)
    gl.viewport(0, 0, w, h)
    bind(0, R.t[0])
    bind(1, R.t[1])
    gl.uniform1i(out.u.s, 0)
    gl.uniform1i(out.u.far, 1)
    gl.uniform1f(out.u.soft, soft)
    gl.uniform1f(out.u.glow, glow)
    gl.uniform1f(out.u.alone, alone ? 1 : 0)
    gl.uniform2f(out.u.size, w, h)
    quad()
    gl.bindVertexArray(null)
    return {VP}
  }
  /** A picture of a thing with its soft shadow on nothing, for a button of the page: made once, costs nothing
      afterwards. */
  function still(o, w, h) {
    const before = {...how}
    const kept = room
    how.looks = looks
    how.slices = NS
    how.samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES))
    room = null
    const t = tex(w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE)
    const f = frameOf(t)
    frame({...o, into: [w, h, f], alone: true})
    gl.bindFramebuffer(gl.FRAMEBUFFER, f)
    const d = new Uint8Array(w * h * 4)
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, d)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.deleteFramebuffer(f)
    gl.deleteTexture(t)
    room.r.forEach(x => gl.deleteRenderbuffer(x))
    room.t.forEach(x => gl.deleteTexture(x))
    room.f.forEach(x => gl.deleteFramebuffer(x))
    room = kept
    Object.assign(how, before)
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    const g = c.getContext('2d')
    const i = g.createImageData(w, h)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const a = ((h - 1 - y) * w + x) * 4
        const b = (y * w + x) * 4
        const k = d[a + 3] ? 255 / d[a + 3] : 0
        i.data[b] = d[a] * k
        i.data[b + 1] = d[a + 1] * k
        i.data[b + 2] = d[a + 2] * k
        i.data[b + 3] = d[a + 3]
      }
    }
    g.putImageData(i, 0, 0)
    return c
  }
  return {
    gl, how, mesh, drop, paint, unpaint, frame, still, sheet, stroke, keep, dry, mask, free, fill, said, line, wipe,
    stamp, inks, has: n => meshes.has(n)
  }
}
const ONE = [1, 1, 1]
