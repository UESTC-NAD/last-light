import { THREE, U, MAP, COMMON, mat, fsMat, pass, rt, clamp, sstep, lerp, TRK_SIZE } from './lib.js';

// ---------- course design ----------
const keys = (tbl) => (d) => {
  if (d <= tbl[0][0]) return tbl[0][1];
  for (let i = 1; i < tbl.length; i++) if (d < tbl[i][0]) return lerp(tbl[i - 1][1], tbl[i][1], sstep(tbl[i - 1][0], tbl[i][0], d));
  return tbl[tbl.length - 1][1];
};
const slopeDeg = keys([[-400, -42], [-40, -34], [-14, -4], [0, 3], [18, 12], [60, 20], [150, 21], [260, 15], [380, 25], [520, 18], [680, 14], [820, 15],
  [846, 7], [856, 5], [860, 47], [884, 45], [900, 33], [990, 26], [1100, 16], [1280, 15], [1420, 24], [1700, 26], [2000, 24], [2250, 25], [2420, 16], [2600, 17], [2900, 18],
  [3150, 17], [3400, 15], [3650, 19], [3900, 14], [4150, 15], [4300, 11], [4450, 6], [4560, 2.5], [4680, 0], [5800, -3]]);
const halfW = keys([[-400, 40], [0, 34], [200, 50], [700, 52], [860, 46], [1100, 50], [1500, 80], [2200, 74], [2450, 34], [2900, 28], [3300, 25], [4200, 24], [4500, 42], [4700, 60]]);
const leftS = keys([[0, -0.95], [900, -0.9], [1250, 0.1], [1500, 0.62], [2300, 0.55], [2600, 0.36], [3000, 0.4], [4300, 0.45], [4600, 0.3]]);
const rightS = keys([[0, -0.75], [140, -0.5], [330, 0.7], [1000, 0.95], [1500, 0.7], [2300, 0.55], [2600, 0.4], [3000, 0.45], [4300, 0.45], [4600, 0.3]]);
const crag = keys([[0, 0.55], [300, 1], [1100, 1.1], [1500, 0.8], [2200, 0.55], [2500, 0.25], [4700, 0.35]]);
const forestK = keys([[2330, 0], [2480, 0.55], [2650, 1], [4380, 1], [4470, 0.5], [5600, 0.8]]);
const rollK = keys([[-30, 0], [40, 0.3], [160, 1], [4300, 0.9], [4480, 0]]);
export const centerX = (d) => sstep(40, 260, d) * (1 - sstep(4250, 4560, d)) * (Math.sin(d / 310) * 46 + Math.sin(d / 137 + 1) * 13);
export const halfWidth = halfW;
export const FINISH = 4600;
export const DROP = 858;

// kickers: d, lateral offset, half width, height
export const JUMPS = [[250, 10, 8, 1.5], [470, -14, 8, 2.0], [650, 12, 9, 2.2], [1160, 0, 10, 2.4], [1370, -16, 9, 2.0], [1640, 20, 11, 2.6], [1860, -14, 11, 2.6], [2090, 8, 12, 3.0], [2560, 4, 7, 1.7], [2790, -6, 7, 1.6], [3430, 5, 7, 1.7], [3700, -5, 7, 2.0], [3960, 3, 7, 1.8], [4210, 0, 8, 2.0]];

export const World = { h: null, base: null };

export function buildTables() {
  const N = MAP.H, t1 = new Float32Array(N * 4 * 3); let h = 0; const base = new Float32Array(N);
  for (let i = 0; i < N; i++) { const d = MAP.D0 + i * 2; base[i] = h; h -= Math.tan(slopeDeg(d + 1) * Math.PI / 180) * 2; }
  const f = base[(FINISH - MAP.D0) / 2]; for (let i = 0; i < N; i++) base[i] -= f;
  for (let i = 0; i < N; i++) {
    const d = MAP.D0 + i * 2;
    t1.set([base[i], centerX(d), halfW(d), rollK(d)], i * 4);
    t1.set([leftS(d), rightS(d), crag(d), forestK(d)], (N + i) * 4);
  }
  World.base = base;
  const at = (d) => base[Math.round((d - MAP.D0) / 2)];
  World.baseAt = at;
  U.uCloud.value.set(at(3130), at(2925));
  const tex = new THREE.DataTexture(t1, N, 3, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true;
  return tex;
}

const NOISE = /* glsl */`
vec2 g2(vec2 p){ float a=hash1(p)*6.2831853; return vec2(cos(a),sin(a)); }
// gradient noise with analytic derivative (value, dx, dy)
vec3 gnd(vec2 p){ vec2 i=floor(p),f=p-i; vec2 u=f*f*f*(f*(f*6.-15.)+10.),du=30.*f*f*(f*(f-2.)+1.);
  vec2 a=g2(i),b=g2(i+vec2(1,0)),c=g2(i+vec2(0,1)),d=g2(i+vec2(1,1));
  float va=dot(a,f),vb=dot(b,f-vec2(1,0)),vc=dot(c,f-vec2(0,1)),vd=dot(d,f-vec2(1,1));
  return vec3(va+u.x*(vb-va)+u.y*(vc-va)+u.x*u.y*(va-vb-vc+vd),
   a+u.x*(b-a)+u.y*(c-a)+u.x*u.y*(a-b-c+d)+du*(u.yx*(va-vb-vc+vd)+vec2(vb,vc)-va)); }
// eroded ridged multifractal
float ridged(vec2 p,int oct){ float a=.5,s=0.,w=1.; vec2 d=vec2(0.); mat2 m=mat2(1.6,1.2,-1.2,1.6);
  for(int i=0;i<oct;i++){ vec3 n=gnd(p); float r=1.-abs(n.x)*1.9; r*=r; d+=n.yz*a*sign(-n.x); s+=a*r*w/(1.+dot(d,d)*.55); w=clamp(r*1.5,0.,1.); a*=.5; p=m*p; }
  return s; }
float fbm(vec2 p,int o){ float a=.5,s=0.; mat2 m=mat2(1.6,1.2,-1.2,1.6); for(int i=0;i<o;i++){ s+=a*gnd(p).x; a*=.5; p=m*p; } return s; }
`;

export function bakeNoise(r) {
  const t = rt(512, 512, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8 });
  pass(r, fsMat(`
  vec2 gp(vec2 i,float P){ i=mod(i,P); float a=hash1(i+P*7.13)*6.2831853; return vec2(cos(a),sin(a)); }
  vec3 pn(vec2 p,float P){ vec2 i=floor(p),f=p-i; vec2 u=f*f*f*(f*(f*6.-15.)+10.),du=30.*f*f*(f*(f-2.)+1.);
   vec2 a=gp(i,P),b=gp(i+vec2(1,0),P),c=gp(i+vec2(0,1),P),d=gp(i+vec2(1,1),P);
   float va=dot(a,f),vb=dot(b,f-vec2(1,0)),vc=dot(c,f-vec2(0,1)),vd=dot(d,f-vec2(1,1));
   return vec3(va+u.x*(vb-va)+u.y*(vc-va)+u.x*u.y*(va-vb-vc+vd), a+u.x*(b-a)+u.y*(c-a)+u.x*u.y*(a-b-c+d)+du*(u.yx*(va-vb-vc+vd)+vec2(vb,vc)-va)); }
  void main(){ float P=4.,a=1.; vec3 s=vec3(0.); for(int i=0;i<6;i++){ vec3 n=pn(vUv*P,P); s.x+=n.x*a; s.yz+=n.yz*a*P/4.; a*=.52; P*=2.; }
   gl_FragColor=vec4(s, hash1(floor(vUv*512.)+3.7)); }`, {}, { }), t);
  U.uNoise.value = t.texture;
}

export function bakeTerrain(r, tbl) {
  const hT = rt(MAP.W, MAP.H, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const jumps = JUMPS.map(j => new THREE.Vector4(...j));
  pass(r, fsMat(NOISE + `
  uniform sampler2D uTbl; uniform vec4 uJ[${JUMPS.length}];
  float side(float a,float s,float k,vec2 p){
    float berm=(s<0.?7.:9.)*smoothstep(0.,42.,a);
    float up=max(s,0.)*a*a/(a+45.); up=330.*(1.-exp(-up/330.));
    float q=max(a-48.,0.); float dn=min(s,0.)*q*q/(q+40.);
    float cr=smoothstep(12.,240.,a)*k*(ridged(p/310.+7.,8)-.28)*(s>0.?210.:170.);
    float cr2=smoothstep(8.,60.,a)*k*max(ridged(p/95.+3.,6)-.42,0.)*46.;
    return berm+up+dn+cr+cr2;
  }
  void main(){
    ivec2 ip=ivec2(gl_FragCoord.xy); float x=float(ip.x)*2.-1024., d=float(ip.y)*2.-400.;
    vec4 a=texelFetch(uTbl,ivec2(ip.y,0),0), b=texelFetch(uTbl,ivec2(ip.y,1),0);
    float lx=x-a.y; vec2 p=vec2(x,d);
    float e=abs(lx)-a.z+fbm(p/60.,3)*9.; float al=max(e,0.);
    float L=side(al,b.x,b.z,p), R=side(al,b.y,b.z,p); float h=a.x+mix(L,R,smoothstep(-10.,10.,lx));
    h+=(fbm(p/85.,3)*5.2+fbm(p/24.+9.,2)*.9)*a.w;
    h+=fbm(p/11.,2)*.35*a.w;
    h-=2.2*(1.-smoothstep(0.,a.z,abs(lx)))*a.w;        // soft gully keeps you on line
    for(int i=0;i<${JUMPS.length};i++){ vec4 j=uJ[i]; float t=(d-j.x)/24.+1.; float w=1.-smoothstep(j.z*.75,j.z*1.35,abs(lx-j.y));
      if(t>0.&&t<1.7) h+=j.w*w*(t<=1.?t*t*(1.25-.25*t):exp(-(t-1.)*24./2.6)); }
    gl_FragColor=vec4(h,0.,0.,1.);
  }`, { uTbl: { value: tbl }, uJ: { value: jumps } }), hT);
  // read back for physics
  const H = new Float32Array(MAP.W * MAP.H), T = 512, buf = new Float32Array(MAP.W * T * 4);
  for (let y = 0; y < MAP.H; y += T) { r.readRenderTargetPixels(hT, 0, y, MAP.W, T, buf); for (let i = 0; i < MAP.W * T; i++) H[y * MAP.W + i] = buf[i * 4]; }
  World.h = H; U.uHgt.value = hT.texture;
  // gradient + sun visibility
  const a = rt(MAP.W, MAP.H, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8 });
  pass(r, fsMat(`
  void main(){ ivec2 i=ivec2(gl_FragCoord.xy); 
    float gx=0.,gy=0.; 
    gx=(hTex(i+ivec2(1,0))-hTex(i-ivec2(1,0)))*.5+.25*((hTex(i+ivec2(1,1))-hTex(i+ivec2(-1,1)))+(hTex(i+ivec2(1,-1))-hTex(i+ivec2(-1,-1)))); gx/=4.;
    gy=(hTex(i+ivec2(0,1))-hTex(i-ivec2(0,1)))*.5+.25*((hTex(i+ivec2(1,1))-hTex(i+ivec2(1,-1)))+(hTex(i+ivec2(-1,1))-hTex(i+ivec2(-1,-1)))); gy/=4.;
    vec2 xz=vec2(float(i.x)*2.-1024., 400.-float(i.y)*2.); float h0=hTex(i)+.4; float v=1.; 
    vec2 sd=normalize(uSunDir.xz); float tn=uSunDir.y/length(uSunDir.xz); float t=5.;
    for(int k=0;k<110;k++){ vec2 q=xz+sd*t; vec2 g=vec2((q.x+1024.)/2.,(400.-q.y)/2.); if(g.x<0.||g.y<0.||g.x>1023.||g.y>3071.) break;
      float hh=hTex(ivec2(g)); v=min(v,.5+(h0+t*tn-hh)/(t*.022+.5)*.5); if(v<0.) break; t+=2.5+t*.022; }
    v=smoothstep(0.,1.,v);
    gl_FragColor=vec4(gx,-gy,0.,v); }`), a);
  U.uMapA.value = a.texture;
}

// CPU sampling of the very same B-spline surface the GPU draws
const wx = [0, 0, 0, 0], wy = [0, 0, 0, 0];
const bs = (t, o) => { const s = 1 - t, t2 = t * t, t3 = t2 * t; o[0] = s * s * s / 6; o[1] = (3 * t3 - 6 * t2 + 4) / 6; o[2] = (-3 * t3 + 3 * t2 + 3 * t + 1) / 6; o[3] = t3 / 6; };
export function heightAt(x, z) {
  const gx = clamp((x + 1024) / 2, 1, 1021), gy = clamp((-z + 400) / 2, 1, 3069), ix = Math.floor(gx), iy = Math.floor(gy);
  bs(gx - ix, wx); bs(gy - iy, wy); let h = 0; const H = World.h;
  for (let j = 0; j < 4; j++) { const o = (iy - 1 + j) * 1024 + ix - 1; h += wy[j] * (wx[0] * H[o] + wx[1] * H[o + 1] + wx[2] * H[o + 2] + wx[3] * H[o + 3]); }
  return h;
}
export function normalAt(x, z, out, e = 0.7) {
  return out.set(heightAt(x - e, z) - heightAt(x + e, z), 2 * e, heightAt(x, z - e) - heightAt(x, z + e)).normalize();
}

// ---------- clipmap terrain ----------
const SNOW = /* glsl */`
uniform float uAv;
vec3 shadeSnow(vec3 p, vec3 n, vec3 macroN, vec3 V, float sun, float ao, float dist, float extraRough){
  vec3 L=uSunDir; float nl=dot(n,L); vec3 sunC=mix(uSunCol,vec3(dot(uSunCol,vec3(.3,.55,.15)))*vec3(1.05,1.,.93),.42);
  vec3 alb=vec3(.90,.925,.96);
  float dif=max(nl,0.); float wrap=max((nl+.35)/1.35,0.);
  vec3 direct=sunC*(dif*.92+wrap*wrap*vec3(.045,.06,.10))*sun;
  vec3 amb=skyL(normalize(n+vec3(0.,.25,0.)),6.)*1.15; amb*=vec3(.84,.98,1.16)*mix(1.18,1.,uUnder);
  vec3 col=alb*(direct/PI*1.9+amb*ao);
  float back=pow(max(dot(-V,L),0.),6.); float gr=pow(1.-max(dot(n,V),0.),4.);
  col+=uSunCol*sun*(ggx(n,V,L,.42)*max(nl,0.)*.10+back*gr*.22);
  float ha; vec3 loc=localLights(p,n,ha); col+=alb*loc*mix(1.,ao,.5);
  // glints
  float cs=exp2(ceil(log2(max(dist*.0021,.004)))); vec2 cp=p.xz/cs; vec2 ci=floor(cp); vec3 h=hash3(ci); vec2 o=fract(cp)-.5-(h.xy-.5)*.5;
  float dotm=smoothstep(.45,.15,length(o)); vec3 mN=normalize((hash3(ci+91.7)-.5)*1.5+n);
  vec3 H=normalize(V+L); float g=smoothstep(.985,1.,dot(mN,H))*step(.72,h.z);
  col+=uSunCol*sun*g*dotm*5.5*smoothstep(260.,20.,dist);
  if(ha>.01){ float g2=smoothstep(.975,1.,dot(mN,V)); col+=vec3(1.,.95,.86)*ha*g2*dotm*7.; }
  return col;
}
vec3 rockAlb(vec3 p, vec3 n){
  float a=texture2D(uNoise,p.xz*.021+p.y*.013).x, b=texture2D(uNoise,vec2(p.x+p.z*.7,p.y*1.7+p.x*.5)*.045).x, c=texture2D(uNoise,vec2(p.x-p.z,p.y)*.31).x;
  vec3 k=mix(vec3(.085,.078,.075),vec3(.24,.205,.175),clamp(.5+a*.6+b*.7,0.,1.)); return k*(1.+c*.8);
}
`;
export { SNOW };

export function makeTerrain(scene) {
  const HALF = 96, n = HALF * 2 + 1, pos = new Float32Array(n * n * 3), idx = new Uint32Array(HALF * HALF * 4 * 6);
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++) { pos[k++] = i - HALF; pos[k++] = 0; pos[k++] = j - HALF; }
  for (let j = 0, k = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
    if ((i + j) & 1) { idx.set([a, c, b, b, c, d], k); } else { idx.set([a, c, d, a, d, b], k); } k += 6;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  const vert = `uniform float uS; uniform vec2 uC; varying vec3 vP;
   void main(){ vec2 q=position.xz; vec2 a=abs(q)/${HALF}.; float m=smoothstep(.70,.94,max(a.x,a.y)); vec2 w=uC+(q-mod(q,2.)*m)*uS;
    vP=vec3(w.x,terrainH(w),w.y); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`;
  const frag = SNOW + `uniform vec4 uInner; varying vec3 vP;
   float trk(vec2 u){ vec4 t=texture2D(uTrk,u); return t.g*.075-t.r*.13; }
   void main(){
    if(vP.x>uInner.x&&vP.x<uInner.z&&vP.z>uInner.y&&vP.z<uInner.w) discard;
    vec3 V=uCam-vP; float dist=length(V); V/=dist; vec2 uv=mapUV(vP.xz);
    vec4 A=texture2D(uMapA,uv); vec4 B=texture2D(uMapB,uv);
    vec3 mN=normalize(vec3(-A.x,1.,-A.y));
    vec2 x=vP.xz; vec2 g=vec2(0.);
    // wind-packed ripples (sastrugi), drift and grain
    vec2 r=vec2(x.x*.86+x.y*.5,-x.x*.5+x.y*.86); vec4 n1=texture2D(uNoise,r*vec2(.030,.0085)); 
    vec4 n2=texture2D(uNoise,r*vec2(.125,.034)+.37); vec4 n3=texture2D(uNoise,x*.52); vec4 n0=texture2D(uNoise,x*.006+.1);
    float patchy=smoothstep(-.35,.5,n0.x);
    vec2 rr=vec2(n1.y*1.+0.,n1.z*.28)*.062*(.35+patchy)+vec2(n2.y,n2.z*.28)*.060*patchy*smoothstep(260.,30.,dist); vec4 nw=texture2D(uNoise,x*.0135+.6); g+=nw.yz*.052; g+=vec2(rr.x*.86-rr.y*.5,rr.x*.5+rr.y*.86);
    g+=n3.yz*.040*smoothstep(70.,5.,dist);
    float gz=smoothstep(4260.,4420.,-vP.z); if(gz>0.){ float c=sin(vP.x*26.); g.x+=c*.10*gz*smoothstep(45.,8.,dist)*smoothstep(60.,40.,abs(vP.x)); g*=mix(1.,.8,gz); }
    float tr=0.; vec2 td=abs(x-uTrkC);
    if(max(td.x,td.y)<48.){ vec2 tu=x/${TRK_SIZE.toFixed(1)}; float e=1./3400.; float f=smoothstep(48.,40.,max(td.x,td.y));
      float c0=trk(tu); vec2 tg=vec2(trk(tu+vec2(e,0.))-trk(tu-vec2(e,0.)),trk(tu+vec2(0.,e))-trk(tu-vec2(0.,e)))/(2.*e*${TRK_SIZE.toFixed(1)}); g+=clamp(tg,-1.6,1.6)*f; tr=clamp(-c0*9.,0.,1.)*f; }
    vec3 N=normalize(vec3(-A.x-g.x,1.,-A.y-g.y));
    float sun=sunVis(vP,mN); float ao=B.r*(1.-tr*.42);
    float steep=1.-mN.y; float rk=smoothstep(.245,.335,steep+n1.x*.055+n2.x*.05+texture2D(uNoise,x*.021).x*.05);
    rk*=1.-smoothstep(.2,.9,n0.x)*.35;
    vec3 col=shadeSnow(vP,N,mN,V,sun,ao,dist,0.);
    if(rk>.003){ float wy=vP.y+texture2D(uNoise,vP.xz*.012).x*9.+(vP.x-vP.z)*.22; vec4 q1=texture2D(uNoise,vec2(vP.z,wy)*.052),q2=texture2D(uNoise,vec2(vP.x,wy)*.052),q3=texture2D(uNoise,vec2(vP.x*.8+vP.z*.6,wy*1.15)*.27);
      vec3 rn=normalize(mN+vec3(q2.y*.9+q3.y*.35,(q1.z+q2.z)*.45,q1.y*.9+q3.y*.35)*.42);
      // snow caught on ledges
      vec4 q4=texture2D(uNoise,vP.xz*.045+vP.y*.021); float led=smoothstep(.60,.80,mN.y*.55+rn.y*.42+q3.x*.10+q4.x*.22);
      vec3 al=rockAlb(vP,rn); vec3 rc=al*(uSunCol*max(dot(rn,uSunDir),0.)*sun/PI*1.9+skyL(rn,6.)*ao*1.05); float hh; rc+=al*localLights(vP,rn,hh);
      col=mix(col,rc,rk*(1.-led)); }
    gl_FragColor=vec4(applyFog(col,vP),1.);
   }`;
  const levels = [];
  for (let l = 0; l < 7; l++) {
    const m = mat({ vert, frag, uniforms: { uS: { value: 0.5 * 2 ** l }, uC: { value: new THREE.Vector2() }, uInner: { value: new THREE.Vector4(1e9, 1e9, -1e9, -1e9) } } });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = l; scene.add(mesh); levels.push(mesh);
  }
  return {
    update(x, z) {
      let prev = null;
      for (const L of levels) {
        const u = L.material.uniforms, s = u.uS.value, cx = Math.round(x / (2 * s)) * 2 * s, cz = Math.round(z / (2 * s)) * 2 * s;
        u.uC.value.set(cx, cz); if (prev) u.uInner.value.set(...prev);
        const e = HALF * s; prev = [cx - e, cz - e, cx + e, cz + e];
      }
    }
  };
}

// ---------- distant range ----------
export function makeBackdrop(r, scene) {
  const S = 2048, EXT = 30000, hT = rt(S, S, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const top = U.uCloud.value.y;
  pass(r, fsMat(NOISE + `uniform float uTop;
   float peak(vec2 p,vec2 c,float h,float s,float rot){ p-=c; float cs=cos(rot),sn=sin(rot); p=mat2(cs,sn,-sn,cs)*p; vec2 w=vec2(fbm(p/1900.+3.,4),fbm(p/1900.+13.,4))*900.; p+=w;
     float d=max(abs(p.x)*.92+abs(p.y)*.35, abs(p.y)*1.02+abs(p.x)*.18); return h-pow(d,.93)*s*1.75; }
   void main(){ vec2 p=(vUv-.5)*2.*${EXT}.; float rr=length(p-vec2(0.,-2300.));
    vec2 w=vec2(fbm(p/5200.,3),fbm(p/5200.+31.,3))*1700.;
    float rg=ridged((p+w)/6400.+4.3,11); float big=fbm(p/11000.+2.,3);
    float h=uTop-900.+rg*2500.+big*1500.; 
    h=max(h, peak(p,vec2(3300.,-11800.),uTop+2350.,1.,.5)+(ridged(p/1700.+1.,9)-.5)*520.);
    h=max(h, peak(p,vec2(-7600.,-16500.),uTop+1650.,.85,1.1)+(ridged(p/1900.+5.,9)-.5)*480.);
    h=max(h, peak(p,vec2(8800.,-9000.),uTop+1500.,.9,.2)+(ridged(p/1700.+8.,9)-.5)*460.);
    h=mix(uTop-900.,h,smoothstep(3600.,7600.,rr));
    gl_FragColor=vec4(h,0.,0.,1.); }`, { uTop: { value: top } }), hT);
  const nT = rt(S, S, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 8 });
  const texel = 2 * EXT / S;
  pass(r, fsMat(`uniform sampler2D uB; float H(ivec2 i){ return texelFetch(uB,clamp(i,ivec2(0),ivec2(${S - 1})),0).r; }
   void main(){ ivec2 i=ivec2(gl_FragCoord.xy); vec2 g=vec2(H(i+ivec2(1,0))-H(i-ivec2(1,0)),H(i+ivec2(0,1))-H(i-ivec2(0,1)))/(2.*${texel});
    float h0=H(i)+6.,v=1.,t=1.5; vec2 sd=normalize(uSunDir.xz); float tn=uSunDir.y/length(uSunDir.xz);
    for(int k=0;k<120;k++){ ivec2 q=i+ivec2(sd*t); if(q.x<0||q.y<0||q.x>=${S}||q.y>=${S}) break; v=min(v,.5+(h0+t*${texel}*tn-H(q))/(t*${texel}*.03+8.)*.5); if(v<0.)break; t+=1.+t*.02; }
    gl_FragColor=vec4(g,h0,smoothstep(0.,1.,v)); }`, { uB: { value: hT.texture } }), nT);
  const geo = new THREE.PlaneGeometry(2 * EXT, 2 * EXT, 700, 700); geo.rotateX(-Math.PI / 2);
  const m = mat({
    vert: `uniform sampler2D uB; varying vec3 vP; varying vec2 vU; void main(){ vU=position.xz/${2 * EXT}.+.5; vec2 f=vU*${S}.-.5; ivec2 i=ivec2(floor(f)); f=fract(f); ivec2 mx=ivec2(${S - 1}); 
      #define H(o) texelFetch(uB,clamp(i+o,ivec2(0),mx),0).r
      float h=mix(mix(H(ivec2(0,0)),H(ivec2(1,0)),f.x),mix(H(ivec2(0,1)),H(ivec2(1,1)),f.x),f.y); vP=vec3(position.x,h,position.z); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
    frag: SNOW + `uniform sampler2D uBN; varying vec3 vP; varying vec2 vU; void main(){
      if(vP.y<uCloud.x-150.) discard;
      vec4 A=texture2D(uBN,vU); vec4 d=texture2D(uNoise,vP.xz*.0011),e=texture2D(uNoise,vP.xz*.0046); 
      vec3 mN=normalize(vec3(-A.x,1.,-A.y)); vec3 N=normalize(vec3(-A.x-d.y*.10-e.y*.10,1.,-A.y-d.z*.10-e.z*.10));
      float sun=A.w; float rk=smoothstep(.27,.40,1.-mN.y+d.x*.09+e.x*.07);
      vec3 amb=skyL(normalize(N+vec3(0.,.3,0.)),6.);
      vec3 sn=vec3(.90,.92,.96)*(uSunCol*max(dot(N,uSunDir),0.)*sun*.6+amb*1.15*vec3(.9,1.,1.15));
      vec3 rc=mix(vec3(.10,.09,.09),vec3(.20,.17,.15),clamp(.5+e.x,0.,1.))*(uSunCol*max(dot(N,uSunDir),0.)*sun*.6+amb);
      gl_FragColor=vec4(applyFog(mix(sn,rc,rk),vP),1.); }`,
    uniforms: { uB: { value: hT.texture }, uBN: { value: nT.texture } },
  });
  const mesh = new THREE.Mesh(geo, m); mesh.frustumCulled = false; scene.add(mesh); return mesh;
}
