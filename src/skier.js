import { THREE, U, mat, Geo, T, clamp, lerp, damp } from './lib.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// Bind pose: +Y up, facing -Z. Units: metres.
const J = {
  pelvis: V(0, .95, 0), chest: V(0, 1.22, .0), neck: V(0, 1.50, .0), head: V(0, 1.60, -.01),
  shL: V(-.185, 1.435, 0), elL: V(-.40, 1.21, .0), haL: V(-.58, 1.02, .0),
  shR: V(.185, 1.435, 0), elR: V(.40, 1.21, .0), haR: V(.58, 1.02, .0),
  hipL: V(-.10, .90, 0), knL: V(-.125, .50, 0), anL: V(-.135, .12, 0),
  hipR: V(.10, .90, 0), knR: V(.125, .50, 0), anR: V(.135, .12, 0),
};
export const LEN = { ua: J.shL.distanceTo(J.elL), fa: J.elL.distanceTo(J.haL), th: J.hipL.distanceTo(J.knL), sh: J.knL.distanceTo(J.anL) };
const B = { pelvis: 0, chest: 1, head: 2, uaL: 3, faL: 4, uaR: 5, faR: 6, thL: 7, shL: 8, thR: 9, shR: 10, boL: 11, boR: 12, poL: 13, poR: 14 };
const NB = 15;

// ---- signed distance cloth body, polygonised with surface nets ----
const cap = (p, a, b, ra, rb, sx = 1, sz = 1) => {
  const bx = b.x - a.x, by = b.y - a.y, bz = b.z - a.z, px = p[0] - a.x, py = p[1] - a.y, pz = p[2] - a.z;
  const t = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz), 0, 1);
  const dx = (px - bx * t) / sx, dy = py - by * t, dz = (pz - bz * t) / sz; return Math.hypot(dx, dy, dz) * Math.min(sx, sz, 1) - lerp(ra, rb, t);
};
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
const n3 = (x, y, z) => Math.sin(x * 1.7 + 1.3 * Math.sin(y * 1.3 + z)) * Math.sin(y * 2.1 + 1.1 * Math.sin(z * 1.7 + x * .7)) * Math.sin(z * 1.9 + 1.2 * Math.sin(x * 1.1));
function jacket(p) {
  const m = Math.abs(p[0]), q = [m, p[1], p[2]], z = p[2];
  let d = cap(q, V(.055, 1.36, .005), V(.06, 1.02, 0), .152, .148, 1.02, .82);           // torso
  d = smin(d, cap(q, V(.04, .98, .0), V(.05, .845, .005), .168, .178, 1.04, .88), .08);      // hem
  d = smin(d, cap(q, V(0, 1.46, .015), V(.15, 1.435, 0), .088, .082), .09);                  // yoke
  d = smin(d, cap(q, V(.185, 1.43, 0), V(.40, 1.21, 0), .088, .070), .055);                  // sleeve
  d = smin(d, cap(q, V(.40, 1.21, 0), V(.555, 1.045, 0), .070, .056), .035);
  d = smin(d, cap(q, V(0, 1.46, .0), V(0, 1.535, -.005), .078, .074), .04);                  // collar
  d = smin(d, cap(q, V(0, 1.475, .115), V(.055, 1.455, .105), .040, .036), .05);             // hood roll
  // folds: rings along limbs + soft creases on torso
  const arm = clamp((m - .22) * 8, 0, 1), el = Math.exp(-Math.pow((m - .40) * 9, 2));
  d += Math.sin((m * .72 - p[1] * .70) * 92 + Math.sin(z * 26) * 1.2) * .0050 * arm * (.35 + el);
  d += n3(p[0] * 11, p[1] * 13, z * 11) * .0065 + n3(p[0] * 27, p[1] * 19 + 4, z * 26) * .0016;
  d += Math.sin(p[1] * 60 + Math.sin(p[0] * 21) * 1.4) * .0035 * Math.exp(-Math.pow((p[1] - 1.0) * 8, 2)) * (1 - arm);
  return Math.max(d, .822 - p[1]);
}
function pants(p) {
  const s = p[0] < 0 ? -1 : 1, m = Math.abs(p[0]), q = [m, p[1], p[2]];
  let d = cap(q, V(.045, .985, .0), V(.06, .90, .01), .132, .142, 1, .92);
  d = smin(d, cap(q, V(.10, .89, .005), V(.125, .50, -.005), .112, .088), .055);
  d = smin(d, cap(q, V(.125, .50, -.005), V(.135, .20, .012), .088, .098), .04);
  const kn = Math.exp(-Math.pow((p[1] - .50) * 8, 2)), an = Math.exp(-Math.pow((p[1] - .24) * 11, 2));
  d += Math.sin(p[1] * 78 + Math.sin(p[2] * 24 + s) * 1.6) * .0052 * (kn * .8 + an + .16) + n3(p[0] * 13 + 3, p[1] * 12, p[2] * 13) * .0065 + n3(p[0] * 27, p[1] * 20, p[2] * 27) * .0016;
  return Math.max(d, .155 - p[1]);
}
function surfaceNets(f, lo, hi, s) {
  const nx = Math.ceil((hi[0] - lo[0]) / s) + 1, ny = Math.ceil((hi[1] - lo[1]) / s) + 1, nz = Math.ceil((hi[2] - lo[2]) / s) + 1;
  const g = new Float32Array(nx * ny * nz), id = (i, j, k) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) g[id(i, j, k)] = f([lo[0] + i * s, lo[1] + j * s, lo[2] + k * s]);
  const vi = new Int32Array(nx * ny * nz).fill(-1), P = [], N = [], I = [];
  const C = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]], E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let x = 0, y = 0, z = 0, c = 0; const v = C.map(o => g[id(i + o[0], j + o[1], k + o[2])]);
    for (const [a, b] of E) if ((v[a] < 0) !== (v[b] < 0)) { const t = v[a] / (v[a] - v[b]); x += lerp(C[a][0], C[b][0], t); y += lerp(C[a][1], C[b][1], t); z += lerp(C[a][2], C[b][2], t); c++; }
    if (!c) continue; vi[id(i, j, k)] = P.length / 3; const p = [lo[0] + (i + x / c) * s, lo[1] + (j + y / c) * s, lo[2] + (k + z / c) * s]; P.push(...p);
    const e = .003, n = V(f([p[0] + e, p[1], p[2]]) - f([p[0] - e, p[1], p[2]]), f([p[0], p[1] + e, p[2]]) - f([p[0], p[1] - e, p[2]]), f([p[0], p[1], p[2] + e]) - f([p[0], p[1], p[2] - e])).normalize(); N.push(n.x, n.y, n.z);
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = g[id(i, j, k)] < 0; const q = (A, B, C, D, fl) => { if (fl) I.push(A, B, C, A, C, D); else I.push(A, C, B, A, D, C); };
    if (a !== g[id(i + 1, j, k)] < 0) q(vi[id(i, j - 1, k - 1)], vi[id(i, j, k - 1)], vi[id(i, j, k)], vi[id(i, j - 1, k)], a);
    if (a !== g[id(i, j + 1, k)] < 0) q(vi[id(i - 1, j, k - 1)], vi[id(i - 1, j, k)], vi[id(i, j, k)], vi[id(i, j, k - 1)], a);
    if (a !== g[id(i, j, k + 1)] < 0) q(vi[id(i - 1, j - 1, k)], vi[id(i, j - 1, k)], vi[id(i, j, k)], vi[id(i - 1, j, k)], a);
  }
  return { P, N, I };
}
const segD = (p, a, b) => { const ab = b.clone().sub(a), t = clamp(p.clone().sub(a).dot(ab) / ab.lengthSq(), 0, 1); return p.distanceTo(a.clone().addScaledVector(ab, t)); };
function weights(p, bones) {
  const w = bones.map(([b, a, c, r]) => [b, Math.pow(1 / Math.max(segD(p, a, c) / r, .02), 7)]).sort((x, y) => y[1] - x[1]).slice(0, 4);
  const s = w.reduce((a, x) => a + x[1], 0); return w.map(x => [x[0], x[1] / s]);
}

class SkinGeo {
  constructor() { this.p = []; this.n = []; this.c = []; this.m = []; this.si = []; this.sw = []; this.i = []; }
  push(P, N, I, col, m, wf) {
    const o = this.p.length / 3; const n = P.length / 3; const p = V();
    for (let k = 0; k < n; k++) {
      p.fromArray(P, k * 3); const c = new THREE.Color(typeof col === 'function' ? col(p) : col); this.p.push(p.x, p.y, p.z); this.n.push(N[k * 3], N[k * 3 + 1], N[k * 3 + 2]); this.c.push(c.r, c.g, c.b); this.m.push(...m);
      const w = wf(p); for (let q = 0; q < 4; q++) { this.si.push(w[q] ? w[q][0] : 0); this.sw.push(w[q] ? w[q][1] : 0); }
    }
    for (const i of I) this.i.push(o + i);
  }
  rigid(geo, col, m, bone, M) { geo = geo.clone(); if (M) geo.applyMatrix4(M); const n = geo.attributes.position.count; this.push([...geo.attributes.position.array], [...geo.attributes.normal.array], geo.index ? [...geo.index.array] : [...Array(n).keys()], col, m, () => [[bone, 1]]); }
  build() {
    const g = new THREE.BufferGeometry(), A = (n, a, s) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s));
    A('position', this.p, 3); A('normal', this.n, 3); A('aCol', this.c, 3); A('aMat', this.m, 4); A('aSI', this.si, 4); A('aSW', this.sw, 4); g.setIndex(this.i); return g;
  }
}

function buildGeo() {
  const G = new SkinGeo();
  const jb = [[B.pelvis, V(0, .80, 0), V(0, 1.02, 0), 1.1], [B.chest, V(0, 1.14, 0), V(0, 1.48, 0), 1.25],
  [B.uaL, J.shL, J.elL, .62], [B.faL, J.elL, J.haL, .62], [B.uaR, J.shR, J.elR, .62], [B.faR, J.elR, J.haR, .62]];
  const pb = [[B.pelvis, V(0, .95, 0), V(0, 1.05, 0), 1.2], [B.thL, J.hipL, J.knL, 1], [B.shL, J.knL, J.anL, 1], [B.thR, J.hipR, J.knR, 1], [B.shR, J.knR, J.anR, 1]];
  const j = surfaceNets(jacket, [-.68, .80, -.22], [.68, 1.64, .24], .0125);
  G.push(j.P, j.N, j.I, p => (p.y > 1.335 + Math.abs(p.x) * .12 && Math.abs(p.x) < .30) ? '#c23a10' : (Math.abs(p.y - (1.335 + Math.abs(p.x) * .12)) < .012 && Math.abs(p.x) < .3 ? '#15171b' : '#d8480f'), [.62, 0, .12, 1], p => weights(p, jb));
  const q = surfaceNets(pants, [-.32, .13, -.20], [.32, 1.16, .22], .0135);
  G.push(q.P, q.N, q.I, p => p.y < .20 ? '#0b0c0f' : '#1b1f27', [.70, 0, .10, 1], p => weights(p, pb));
  // head: helmet, goggles, face mask
  const sp = (r, a = 32, b = 20) => new THREE.SphereGeometry(r, a, b);
  G.rigid(new THREE.SphereGeometry(.132, 40, 24, 0, 6.2832, 0, 1.72), '#e9ebee', [.26, 0, .45, 0], B.head, T(0, 1.655, .008, .10, 0, 0, .94, 1.0, 1.10));
  G.rigid(new THREE.TorusGeometry(.128, .009, 10, 48), '#14161a', [.5, 0, .1, 0], B.head, T(0, 1.645, .010, Math.PI / 2 + .10, 0, 0, .945, 1.10, 1));
  for (let i = -2; i <= 2; i++) G.rigid(new THREE.BoxGeometry(.011, .008, .085), '#23262c', [.6, 0, .05, 0], B.head, T(i * .031, 1.782 - Math.abs(i) * .0065, .02, .06, 0, -i * .24));
  G.rigid(sp(.098), '#16181d', [.85, 0, 0, 0], B.head, T(0, 1.60, -.012, 0, 0, 0, .92, 1.12, 1.02));
  G.rigid(new THREE.CapsuleGeometry(.030, .11, 8, 20), '#0d0e11', [.5, 0, .1, 0], B.head, T(0, 1.640, -.094, 0, 0, Math.PI / 2, 1.15, 1, 1.0));
  G.rigid(new THREE.CapsuleGeometry(.027, .10, 8, 24), '#d98a2e', [.06, 0, 1, 0], B.head, T(0, 1.641, -.106, 0, 0, Math.PI / 2, 1.12, 1, .85));
  G.rigid(new THREE.TorusGeometry(.128, .0125, 8, 40), '#101114', [.7, 0, 0, 0], B.head, T(0, 1.652, .012, Math.PI / 2, 0, 0, .955, 1.12, 1.35));
  G.rigid(new THREE.BoxGeometry(.034, .026, .024), '#17191d', [.4, 0, .1, 0], B.head, T(0, 1.735, -.128, -.5));   // headlamp
  G.rigid(new THREE.CylinderGeometry(.010, .010, .006, 16), '#fff6e0', [.2, 9, 0, 0], B.head, T(0, 1.733, -.142, Math.PI / 2 - .3));
  // backpack
  const rb = (x, y, z, r = .3) => { const g = new THREE.BoxGeometry(1, 1, 1, 10, 12, 8), a = g.attributes.position; const n = g.attributes.normal; for (let i = 0; i < a.count; i++) { const v = V().fromBufferAttribute(a, i).multiplyScalar(2), l = Math.pow(Math.abs(v.x) ** 5 + Math.abs(v.y) ** 5 + Math.abs(v.z) ** 5, 1 / 5); v.divideScalar(l); const m = V(Math.sign(v.x) * Math.abs(v.x) ** 4 / x, Math.sign(v.y) * Math.abs(v.y) ** 4 / y, Math.sign(v.z) * Math.abs(v.z) ** 4 / z).normalize(); a.setXYZ(i, v.x * x / 2, v.y * y / 2, v.z * z / 2); n.setXYZ(i, m.x, m.y, m.z); } return g; };
  G.rigid(rb(.255, .41, .145), '#22303a', [.75, 0, .08, 1], B.chest, T(0, 1.215, .195, -.03));
  G.rigid(rb(.205, .20, .06), '#1a252d', [.75, 0, .08, 1], B.chest, T(0, 1.135, .275, -.03));
  G.rigid(rb(.258, .10, .15), '#1a252d', [.75, 0, .08, 1], B.chest, T(0, 1.405, .185, .1));
  for (const s of [-1, 1]) { G.rigid(new THREE.BoxGeometry(.018, .37, .010), '#0b0d10', [.6, 0, .1, 0], B.chest, T(s * .075, 1.21, .27, -.03)); G.rigid(new THREE.TorusGeometry(.13, .017, 8, 24, 3.5), '#11161a', [.8, 0, 0, 0], B.chest, T(s * .105, 1.33, .03, 0, Math.PI / 2, 0, 1.0, .95, .9)); }
  G.rigid(new THREE.CylinderGeometry(.0075, .0075, .06, 8), '#e8b400', [.4, 0, .2, 0], B.chest, T(.115, 1.40, .265, 0, 0, .3));
  for (const s of [-1, 1]) {
    const f = s < 0 ? B.faL : B.faR, h = s < 0 ? J.haL : J.haR, e = s < 0 ? J.elL : J.elR, bo = s < 0 ? B.boL : B.boR, po = s < 0 ? B.poL : B.poR, an = s < 0 ? J.anL : J.anR;
    // glove: cuff + fist
    const dir = h.clone().sub(e).normalize(), qr = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir), M = (o, sc, off = V()) => new THREE.Matrix4().compose(h.clone().addScaledVector(dir, o).add(off), qr, sc);
    G.rigid(new THREE.CylinderGeometry(.052, .060, .085, 20), '#0f1114', [.7, 0, .08, 0], f, M(-.045, V(1, 1, 1)));
    G.rigid(rb(.092, .105, .105), '#16181d', [.65, 0, .1, 0], f, M(.045, V(1, 1, 1)));
    for (let k = 0; k < 4; k++) G.rigid(new THREE.CapsuleGeometry(.0145, .04, 5, 10), '#1b1e24', [.65, 0, .1, 0], f, M(.062, V(1, 1, 1), V(0, 0, -.036 + k * .024)));
    // boot
    G.rigid(new THREE.CylinderGeometry(.064, .062, .20, 24), '#c9ccd2', [.24, 0, .5, 0], bo, T(an.x, .175, .005, -.16, 0, 0, .86, 1, 1.05));
    G.rigid(rb(.104, .108, .305), '#c2c5cb', [.24, 0, .5, 0], bo, T(an.x, .083, -.035));
    G.rigid(new THREE.BoxGeometry(.084, .028, .325), '#111318', [.6, 0, .1, 0], bo, T(an.x, .030, -.035));
    for (const [y, z] of [[.215, -.045], [.13, -.085], [.115, -.135]]) G.rigid(new THREE.BoxGeometry(.118, .014, .022), '#2a2d33', [.3, 0, .8, 0], bo, T(an.x, y, z - .015, .2));
    // ski: shaped, rockered tip
    const L = 1.80, n = 40, P = [], N = [], I = []; for (let i = 0; i <= n; i++) { const t = i / n, z = L * .56 - t * L, w = (.050 - .0165 * Math.sin(Math.PI * clamp((t - .04) / .86, 0, 1))) * Math.sqrt(clamp(t * 14, .12, 1)) * Math.sqrt(clamp((1 - t) * 9, .02, 1)), y = Math.pow(clamp((t - .80) / .2, 0, 1), 2.1) * .115 + Math.pow(clamp((.07 - t) / .07, 0, 1), 2) * .03; const sl = i < n ? 0 : 0; for (const [a, h2] of [[-1, 0], [-.86, .013], [.86, .013], [1, 0]]) { P.push(an.x + a * w, y + h2, z); N.push(a * (h2 ? .35 : 1), h2 ? 1 : .1, sl); } if (i < n) { const o = i * 4; for (let k = 0; k < 3; k++) I.push(o + k, o + k + 1, o + k + 5, o + k, o + k + 5, o + k + 4); I.push(o + 3, o, o + 4, o + 3, o + 4, o + 7); } }
    G.push(P, N, I, p => { const z = p.z; return (z < -.46 && z > -.60) || (z < -.63 && z > -.65) ? '#e04a10' : (z > .44 && z < .50 ? '#e04a10' : '#14171c'); }, [.22, 0, .5, 0], () => [[bo, 1]]);
    G.rigid(new THREE.BoxGeometry(.070, .030, .085), '#c9ccd2', [.3, 0, .7, 0], bo, T(an.x, .030, -.205)); G.rigid(new THREE.BoxGeometry(.066, .055, .080), '#c9ccd2', [.3, 0, .7, 0], bo, T(an.x, .040, .145));
    // pole: grip at origin of pole bone, shaft down -Y
    G.rigid(new THREE.CapsuleGeometry(.0165, .11, 6, 12), '#0c0d10', [.7, 0, 0, 0], po, T(0, .015, 0)); G.rigid(new THREE.CylinderGeometry(.0085, .0060, 1.06, 12), '#b9bec7', [.25, 0, .9, 0], po, T(0, -.56, 0));
    G.rigid(new THREE.CylinderGeometry(.013, .043, .022, 16), '#111317', [.5, 0, .1, 0], po, T(0, -1.03, 0)); G.rigid(new THREE.CylinderGeometry(.009, .009, .16, 12), '#d8480f', [.3, 0, .4, 0], po, T(0, -.20, 0));
  }
  return G.build();
}

export const SKIN_V = `attribute vec3 aCol; attribute vec4 aMat,aSI,aSW; uniform mat4 uB[${NB}]; varying vec3 vP,vN,vC,vO; varying vec4 vM;
  void main(){ mat4 m=uB[int(aSI.x)]*aSW.x+uB[int(aSI.y)]*aSW.y+uB[int(aSI.z)]*aSW.z+uB[int(aSI.w)]*aSW.w; vec4 w=m*vec4(position,1.); vP=w.xyz; vN=mat3(m)*normal; vC=aCol*aCol*vec3(1.); vC=aCol; vM=aMat; vO=position; gl_Position=projectionMatrix*viewMatrix*w; }`;
export const OBJ_F = `
  vec3 shadeObj(vec3 p,vec3 n,vec3 alb,vec4 m,float ao){ vec3 V=normalize(uCam-p); float sun=sunVis(p,n); float nl=max(dot(n,uSunDir),0.);
    vec3 col=alb*(uSunCol*nl*sun/PI*1.9+skyL(n,6.)*ao*1.15);
    float up=max(-n.y*.6+.4,0.); col+=alb*uSunCol*vec3(.92,.94,1.)*up*.085*sun*ao+alb*skyL(vec3(0.,1.,0.),6.)*up*.5*ao; // bounce off the snow
    float fr=pow(1.-max(dot(n,V),0.),5.); vec3 R=reflect(-V,n); float f0=mix(.035,.60,m.z); float f=f0+(1.-f0)*fr;
    col+=mix(vec3(1.),alb,m.z*.55)*skyL(R,m.x*7.)*f*(1.-m.x*.55)*ao+uSunCol*sun*nl*ggx(n,V,uSunDir,max(m.x,.12))*f*1.4;
    col+=uSunCol*sun*pow(1.-max(dot(n,V),0.),3.)*pow(max(dot(-V,uSunDir),0.),2.)*.22*(alb+.12);
    float ha; vec3 l=localLights(p,n,ha); col+=alb*l*ao+l*f*.35; col+=alb*m.y*mix(1.,1.,uUnder); return col; }`;

export class Skier {
  constructor(scene) {
    this.mats = Array.from({ length: NB }, () => new THREE.Matrix4()); this.uB = { value: this.mats }; const geo = buildGeo();
    const m = mat({
      vert: SKIN_V, uniforms: { uB: this.uB, uSnowy: { value: .25 } },
      frag: OBJ_F + `uniform float uSnowy; varying vec3 vP,vN,vC,vO; varying vec4 vM; void main(){ vec3 n=normalize(vN); vec3 alb=vC; vec4 m=vM; float ao=1.; vec3 o=vO;
        if(m.w>.5){ vec4 a=texture2D(uNoise,o.xy*2.1+o.z*1.3),b=texture2D(uNoise,o.zy*2.3+o.x); vec4 w=texture2D(uNoise,vec2(o.x+o.z,o.y)*19.); 
          n=normalize(n+vec3(a.y,a.z+b.z,b.y)*.020+vec3(w.y,w.z,w.y)*.022); ao=clamp(1.+(a.x+b.x)*.07,.7,1.1); alb*=1.+w.x*.10; 
          float rib=smoothstep(.0035,.0,abs(o.x))*step(o.z,0.)*step(.86,o.y)*step(o.y,1.52); alb=mix(alb,vec3(.02),rib);
          float sn=smoothstep(.62-uSnowy*.35,.95,n.y*.7+w.x*.35+a.x*.35)*uSnowy*1.4; sn+=smoothstep(.34,.18,o.y)*smoothstep(-.1,.5,w.x+a.x*.5)*.75; alb=mix(alb,vec3(.86,.9,.95),clamp(sn,0.,.9)); }
        gl_FragColor=vec4(applyFog(shadeObj(vP,n,alb,m,ao),vP),0.); }`, side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geo, m); this.mesh.frustumCulled = false; scene.add(this.mesh);
    this.mesh.userData.depth = mat({ vert: SKIN_V, frag: `void main(){ gl_FragColor=vec4(1.); }`, uniforms: { uB: this.uB }, light: false, side: THREE.DoubleSide });
    this.root = new THREE.Matrix4(); this.pose = { crouch: .3, lean: 0, twist: 0, pitch: 0, split: 0, tuck: 0, arms: 0, grab: 0, brake: 0, armL: V(), armR: V(), plantL: 0, plantR: 0, wave: 0, breathe: 0, plow: 0 };
    this.sm = { ...this.pose, armL: V(), armR: V() }; this.headWorld = V(); this.footL = V(); this.footR = V(); this.handL = V(); this.handR = V(); this.poleL = V(); this.poleR = V();
  }
  // root: ski-frame (origin on snow between skis, -Z forward, +Y surface normal)
  update(root, target, dt, k = 9) {
    const s = this.sm; for (const n in target) if (typeof s[n] === 'number') s[n] = damp(s[n], target[n], k, dt);
    const c = s.crouch, tk = s.tuck, lean = s.lean;
    const X = (b, m) => this.mats[b].multiplyMatrices(root, m);
    const legLen = LEN.th + LEN.sh, up = V(0, 1, 0);
    // boots
    const w = .125 + s.plow * .08 + s.arms * .03, ank = [], bootR = [];
    for (const i of [-1, 1]) {
      const fz = i * s.split * .16 + (i * lean > 0 ? .06 : -.06) * Math.abs(lean), rl = -lean * .92, py = s.plow * -i * .22;
      const lift = i * lean > 0 ? Math.abs(lean) * .11 : 0;     // inside leg shortens in a carve
      const m = new THREE.Matrix4().compose(V(i * w - lean * .06, lift, fz), new THREE.Quaternion().setFromEuler(new THREE.Euler(s.grab * .35, py, rl + s.plow * i * .18, 'YXZ')), V(1, 1, 1));
      const bind = i < 0 ? J.anL : J.anR; const b = m.clone().multiply(new THREE.Matrix4().makeTranslation(-bind.x, 0, 0)); X(i < 0 ? B.boL : B.boR, b); ank.push(V(0, .13, .0).applyMatrix4(m)); bootR.push(m);
    }
    // pelvis: carve inclination moves hips to the inside, crouch lowers them
    const H = lerp(.93, .55, c), hip = V(lean * .50 * (1 - c * .25), H * Math.cos(lean * .85), lerp(.02, .20, c) + s.grab * .05 - s.brake * -.05 + s.breathe * .004);
    const pr = new THREE.Quaternion().setFromEuler(new THREE.Euler(-lerp(.10, .55, c) - tk * .20, s.twist * .35, -lean * .62, 'YXZ'));
    const pm = new THREE.Matrix4().compose(hip, pr, V(1, 1, 1)); X(B.pelvis, pm.clone().multiply(T(-J.pelvis.x, -J.pelvis.y, 0)));
    // chest: angulated (counter-leans against the hips) and faces the fall line
    const cr = new THREE.Quaternion().setFromEuler(new THREE.Euler(-lerp(.16, .62, c) - tk * .52 - s.pitch + s.brake * .12 + s.breathe * .015, s.twist * 1.0, -lean * .22, 'YXZ'));
    const cp = V(0, .16, 0).applyQuaternion(pr).add(hip), cm = new THREE.Matrix4().compose(cp, cr, V(1, 1, 1)); X(B.chest, cm.clone().multiply(T(0, -1.11, 0)));
    const nk = V(0, 1.50 - 1.11, 0).applyMatrix4(cm); const hr = new THREE.Quaternion().setFromEuler(new THREE.Euler(-.10 - c * .10 - tk * .05, s.twist * 1.35, -lean * .10 + 0, 'YXZ')); hr.slerp(cr, .22);
    const hm = new THREE.Matrix4().compose(nk, hr, V(1, 1, 1)); X(B.head, hm.clone().multiply(T(0, -1.50, 0))); this.headWorld.set(0, .23, -.16).applyMatrix4(hm).applyMatrix4(root);
    // legs IK
    const ik = (a, b, l1, l2, pole, bi, bj, bA, bB, jA, jB, jC) => {
      const d = b.clone().sub(a); let L = d.length(); const mx = (l1 + l2) * .995; if (L > mx) { b = a.clone().addScaledVector(d, mx / L); L = mx; d.copy(b).sub(a); } d.divideScalar(L);
      const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(l1 * l1 - x * x, 0)); const pv = pole.clone().addScaledVector(d, -pole.dot(d)).normalize(); const k = a.clone().addScaledVector(d, x).addScaledVector(pv, h);
      const seg = (p, q, jp, jq, bn, front) => { // map bind segment to posed segment keeping front orientation
        const y0 = jq.clone().sub(jp).normalize(), y1 = q.clone().sub(p).normalize(); const mk = (y, f) => { const x = V().crossVectors(y, f).normalize(), z = V().crossVectors(x, y); return new THREE.Matrix4().makeBasis(x, y, z); };
        const R = mk(y1, front).multiply(mk(y0, jA === J.shL || jA === J.shR ? V(0, 0, 1) : V(0, 0, -1)).transpose()); const m = R.clone().setPosition(p); X(bn, m.multiply(T(-jp.x, -jp.y, -jp.z))); };
      seg(a, k, jA, jB, bA, pv); seg(k, b, jB, jC, bB, pv); return b;
    };
    [[-1, J.hipL, J.knL, J.anL, B.thL, B.shL], [1, J.hipR, J.knR, J.anR, B.thR, B.shR]].forEach(([i, a, b, d, t, h], n) => {
      const hp = V(i * .10, -.05, 0).applyQuaternion(pr).add(hip); ik(hp, ank[n], LEN.th, LEN.sh, V(lean * .55 + i * (.10 - s.plow * .3), .1, -1), 0, 0, t, h, a, b, d);
    });
    // arms
    const armT = [], G = s.grab, tw = this.tw = (this.tw || 0) + dt;
    for (const i of [-1, 1]) {
      const plant = i < 0 ? s.plantL : s.plantR;
      const base = V(i * .36, -.02 - c * .02, -.40), tuckP = V(i * .13, .02, -.46), wide = V(i * .66, .26 + Math.sin(tw * 5 + i) * .03, -.10), pl = V(i * .33, .10, -.52);
      const t = base.lerp(tuckP, tk).lerp(wide, clamp(s.arms, 0, 1)).lerp(pl, plant); t.y += -i * lean * .16; t.x += lean * .05;
      const sh = V(i * .185, 1.435 - 1.11, 0).applyMatrix4(cm); let q = t.clone().applyQuaternion(cr.clone().slerp(new THREE.Quaternion(), .35)).add(sh.clone().lerp(cp, .55)).add(V(0, .06, 0));
      if (i > 0 && G > .01) q.lerp(V(.20, .16, -.12).applyMatrix4(bootR[1]), G); if (i < 0 && G > .01) q.lerp(V(-.72, .42, .15).add(sh), G * .9);
      if (i > 0 && s.wave > .01) q.lerp(sh.clone().add(V(.20 + Math.sin(tw * 7) * .07, .52, -.05)), s.wave); if (i < 0 && s.wave > .01) q.lerp(sh.clone().add(V(-.28, .46, -.05)), s.wave * .9);
      q = ik(sh, q, LEN.ua, LEN.fa, V(i * .75, -.55, .55), 0, 0, i < 0 ? B.uaL : B.uaR, i < 0 ? B.faL : B.faR, i < 0 ? J.shL : J.shR, i < 0 ? J.elL : J.elR, i < 0 ? J.haL : J.haR); armT.push(q);
      // pole trails behind, tucks under the arm, swings forward to plant
      const an = new THREE.Euler(lerp(lerp(.95, 1.32, tk), -.15, plant) + s.arms * -.25 - s.wave * 1.6, i * (.12 - tk * .15) + s.twist * .5, i * (.18 + s.arms * .45 - tk * .12) - lean * .3, 'YXZ');
      const pq = new THREE.Quaternion().setFromEuler(an); an.x = -an.x; pq.setFromEuler(an); const hp = q.clone().add(V(0, .0, 0)); X(i < 0 ? B.poL : B.poR, new THREE.Matrix4().compose(hp, pq, V(1, 1, 1)));
      (i < 0 ? this.poleL : this.poleR).set(0, -1.08, 0).applyMatrix4(this.mats[i < 0 ? B.poL : B.poR]);
    }
    this.handL.copy(armT[0]).applyMatrix4(root); this.handR.copy(armT[1]).applyMatrix4(root);
    this.footL.set(0, 0, 0).applyMatrix4(bootR[0]).applyMatrix4(root); this.footR.set(0, 0, 0).applyMatrix4(bootR[1]).applyMatrix4(root); this.chest = V(0, .2, 0).applyMatrix4(cm).applyMatrix4(root);
  }
}
