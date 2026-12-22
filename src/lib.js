import * as THREE from 'three';
export { THREE };

// ---------- shared uniforms (referenced by every material) ----------
export const U = {
  uTime: { value: 0 },
  uCam: { value: new THREE.Vector3() },
  uSunDir: { value: new THREE.Vector3(-0.50, 0.150, -0.85).normalize() },
  uSunCol: { value: new THREE.Color(1.0, 0.60, 0.345).multiplyScalar(6.2) },
  uSky: { value: null },
  uNoise: { value: null },
  uUnder: { value: 0 },
  uHgt: { value: null },
  uMapA: { value: null },
  uMapB: { value: null },
  uSh0: { value: null }, uSh1: { value: null },
  uShM0: { value: new THREE.Matrix4() }, uShM1: { value: new THREE.Matrix4() },
  uHeadPos: { value: new THREE.Vector3() }, uHeadDir: { value: new THREE.Vector3(0, 0, -1) }, uHead: { value: 0 },
  uCloud: { value: new THREE.Vector2(700, 800) },
  uTrk: { value: null }, uTrkC: { value: new THREE.Vector2() },
};
export const MAP = { W: 1024, H: 3072, CELL: 2, X0: -1024, D0: -400 };
export const TRK_SIZE = 102.4;

export const COMMON = /* glsl */`
precision highp float; precision highp sampler2D; precision highp sampler3D;
uniform float uTime, uUnder, uHead;
uniform vec3 uCam, uSunDir, uSunCol, uHeadPos, uHeadDir;
uniform sampler2D uSky, uNoise, uHgt, uMapA, uMapB, uSh0, uSh1, uTrk;
uniform mat4 uShM0, uShM1; uniform vec2 uCloud, uTrkC;
#define PI 3.14159265
float hash1(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec3 hash3(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yxz+33.33); return fract((q.xxy+q.yzz)*q.zyx); }
vec2 mapUV(vec2 xz){ return vec2((xz.x+1025.)/2048., (-xz.y+401.)/6144.); }
float hTex(ivec2 i){ return texelFetch(uHgt, clamp(i,ivec2(0),ivec2(1023,3071)),0).r; }
vec4 bsp(float t){ float s=1.-t,t2=t*t,t3=t2*t; return vec4(s*s*s,3.*t3-6.*t2+4.,-3.*t3+3.*t2+3.*t+1.,t3)/6.; }
float terrainH(vec2 xz){
  vec2 g=vec2((xz.x+1024.)/2.,(-xz.y+400.)/2.); vec2 e=max(vec2(0.),max(-g,g-vec2(1023.,3071.)));
  g=clamp(g,vec2(0.),vec2(1023.,3071.));
  vec2 f=floor(g); vec4 wx=bsp(g.x-f.x), wy=bsp(g.y-f.y); ivec2 b=ivec2(f)-1; float h=0.;
  for(int j=0;j<4;j++){ h+=wy[j]*(wx.x*hTex(b+ivec2(0,j))+wx.y*hTex(b+ivec2(1,j))+wx.z*hTex(b+ivec2(2,j))+wx.w*hTex(b+ivec2(3,j))); }
  return h-(e.x+e.y)*2.2;
}
`;

export const LIGHT = /* glsl */`
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
vec3 skyL(vec3 d,float lod){ return textureLod(uSky, vec2(atan(d.x,-d.z)/(2.*PI)+.5, 1.-acos(clamp(d.y,-1.,1.))/PI), lod).rgb; }
float shTap(sampler2D s, vec3 c, float r, float bias){
  float a=ign(gl_FragCoord.xy)*6.2832, v=0.; 
  for(int i=0;i<10;i++){ float q=sqrt((float(i)+.5)/10.)*r; float t=float(i)*2.39996+a; v+=step(c.z-bias,texture2D(s,c.xy+vec2(cos(t),sin(t))*q).r); }
  return v/10.;
}
float objShadow(vec3 p, vec3 n){
  if(uUnder>.98) return 1.;
  vec3 c0=(uShM0*vec4(p+n*.02,1.)).xyz; vec3 a=abs(c0-.5);
  if(max(a.x,a.y)<.48&&a.z<.5) { vec3 c1=(uShM1*vec4(p+n*.15,1.)).xyz;
    return min(shTap(uSh0,c0,.0022,.0006), shTap(uSh1,c1,.0011,.0012)); }
  vec3 c1=(uShM1*vec4(p+n*.15,1.)).xyz; a=abs(c1-.5);
  float e=max(a.x,a.y); if(e<.5&&a.z<.5) return mix(shTap(uSh1,c1,.0011,.0012),1.,smoothstep(.42,.5,e));
  return 1.;
}
float sunVis(vec3 p, vec3 n){
  float c=smoothstep(uCloud.x+15.,uCloud.y+6.,p.y);
  if(c<=0.) return 0.;
  return c*texture2D(uMapA,mapUV(p.xz)).w*objShadow(p,n);
}
float sunVisC(vec3 p){ float c=smoothstep(uCloud.x+15.,uCloud.y+6.,p.y); return c<=0.?0.:c*textureLod(uMapA,mapUV(p.xz),0.).w; }
// warm lantern light + headlamp
vec3 localLights(vec3 p, vec3 n, out float headAmt){
  float l=texture2D(uMapB,mapUV(p.xz)).g; float gy=p.y-textureLod(uHgt,mapUV(p.xz),0.).r;
  vec3 c=vec3(1.,.50,.17)*l*l*5.5*exp(-max(gy-2.,0.)*.22)*(.65+.35*n.y);
  headAmt=0.;
  if(uHead>.001){ vec3 d=p-uHeadPos; float r=length(d); d/=r; float cn=dot(d,uHeadDir);
    float s=smoothstep(.70,.98,cn)*.45+smoothstep(.93,.998,cn)*.8;
    headAmt=s*uHead/(1.+r*r*.006)*smoothstep(1.,2.5,r); c+=vec3(1.,.93,.80)*headAmt*1.7*(.25+.75*max(dot(n,-d),0.)); }
  return c;
}
vec3 applyFog(vec3 col, vec3 p){
  vec3 v=p-uCam; float d=length(v); v/=max(d,1e-3);
  float b=mix(2.0e-5,1./330.,uUnder*uUnder);
  float f=1.-exp(-d*b);
  vec3 fc=skyL(normalize(vec3(v.x,max(v.y,.015),v.z)),2.5);
  float l=texture2D(uMapB,mapUV(mix(uCam.xz,p.xz,.8))).g;
  fc+=vec3(1.,.5,.18)*l*.10*uUnder;
  return mix(col,fc,f);
}
float ggx(vec3 n,vec3 v,vec3 l,float r){ vec3 h=normalize(v+l); float a=r*r,a2=a*a; float nh=max(dot(n,h),0.); float d=nh*nh*(a2-1.)+1.;
  float k=(r+1.)*(r+1.)/8.; float nv=max(dot(n,v),.02), nl=max(dot(n,l),0.);
  return a2/(PI*d*d)/(4.*(nl*(1.-k)+k)*(nv*(1.-k)+k)); }
`;

// ---------- helpers ----------
export function mat(opts) {
  const { vert, frag, uniforms = {}, light = true, ...rest } = opts;
  return new THREE.ShaderMaterial({
    uniforms: Object.assign({}, U, uniforms),
    vertexShader: COMMON + vert,
    fragmentShader: COMMON + (light ? LIGHT : '') + frag,
    ...rest,
  });
}
const fsGeo = new THREE.BufferGeometry();
fsGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const fsScene = new THREE.Scene(), fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const fsMesh = new THREE.Mesh(fsGeo); fsMesh.frustumCulled = false; fsScene.add(fsMesh);
export function fsMat(frag, uniforms = {}, extra = {}) {
  return mat({
    vert: `varying vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }`,
    frag: `varying vec2 vUv;\n` + frag, uniforms, depthTest: false, depthWrite: false, ...extra,
  });
}
export function pass(r, m, rt) { fsMesh.material = m; r.setRenderTarget(rt); r.render(fsScene, fsCam); }
export function rt(w, h, o = {}) {
  return new THREE.WebGLRenderTarget(w, h, {
    type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    depthBuffer: false, generateMipmaps: false, ...o,
  });
}
export function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

// geometry builder with colour + material attributes (rough, emissive, mirror, snowable)
export class Geo {
  constructor() { this.p = []; this.n = []; this.c = []; this.m = []; this.i = []; }
  add(g, color, m = [0.7, 0, 0, 0], matrix) {
    g = g.clone(); if (matrix) g.applyMatrix4(matrix);
    const o = this.p.length / 3, pa = g.attributes.position, na = g.attributes.normal, c = new THREE.Color(color);
    for (let k = 0; k < pa.count; k++) {
      this.p.push(pa.getX(k), pa.getY(k), pa.getZ(k)); this.n.push(na.getX(k), na.getY(k), na.getZ(k));
      this.c.push(c.r, c.g, c.b); this.m.push(...m);
    }
    if (g.index) for (let k = 0; k < g.index.count; k++) this.i.push(o + g.index.getX(k));
    else for (let k = 0; k < pa.count; k++) this.i.push(o + k);
    return this;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('aCol', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aMat', new THREE.Float32BufferAttribute(this.m, 4));
    g.setIndex(this.i); return g;
  }
}
export const T = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
