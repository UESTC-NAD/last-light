import { THREE, U, MAP, mat, fsMat, pass, rt, rng, clamp, lerp, sstep, Geo, T } from './lib.js';
import { OBJ_F } from './skier.js';
import { heightAt, normalAt, centerX, halfWidth, JUMPS, FINISH, SNOW, World } from './world.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ---------- branch sprite (needles + settled snow) ----------
function branchTex(r) {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), R = rng(5); g.clearRect(0, 0, S, S); g.lineCap = 'round';
  const twig = (x, y, a, L, w) => {
    const n = Math.floor(L / 2.6); let px = x, py = y; g.strokeStyle = 'rgb(70,0,0)'; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke();
    for (let i = 0; i < n; i++) { const t = i / n; px = x + Math.cos(a) * L * t; py = y + Math.sin(a) * L * t; const l = (13 + R() * 9) * (1 - t * .45); for (const s of [-1, 1]) { const b = a + s * (.75 + R() * .45); const q = 80 + R() * 140 | 0; g.strokeStyle = `rgb(${q},0,0)`; g.lineWidth = 1.5 + R() * .9; g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(b) * l, py + Math.sin(b) * l); g.stroke(); } }
  };
  const tw = []; for (let i = 0; i < 15; i++) { const t = .05 + i / 15 * .9, L = (1 - t * .80) * 200 * (t < .15 ? .7 : 1); for (const s of [-1, 1]) tw.push([t * S * .93, S / 2, s * (.95 - t * .35 + R() * .15), L * (.85 + R() * .25), 3]); }
  for (const t of tw) twig(...t); twig(0, S / 2, 0, S * .95, 7);
  g.globalCompositeOperation = 'source-atop';
  for (const [x, y, a, L] of [...tw, [0, S / 2, 0, S * .9]]) for (let i = 0; i < L / 9; i++) { const q = i * 9 + R() * 6; const px = x + Math.cos(a) * q, py = y + Math.sin(a) * q, rr = 8 + R() * 13; const gr = g.createRadialGradient(px, py, 0, px, py, rr); gr.addColorStop(0, 'rgba(160,255,0,.75)'); gr.addColorStop(1, 'rgba(160,255,0,0)'); g.fillStyle = gr; g.fillRect(px - rr, py - rr, rr * 2, rr * 2); }
  const t = new THREE.CanvasTexture(c); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 8; t.premultiplyAlpha = false; return t;
}
function treeGeo(whorls, per, seg, wide, seed) {
  const R = rng(seed), P = [], N = [], UV = [], K = [], I = [];
  const trunk = new THREE.CylinderGeometry(.004, .017, 1, seg > 1 ? 9 : 5, 1, true); trunk.translate(0, .5, 0);
  { const a = trunk.attributes; for (let i = 0; i < a.position.count; i++) { P.push(a.position.getX(i), a.position.getY(i), a.position.getZ(i)); N.push(a.normal.getX(i), 0, a.normal.getZ(i)); UV.push(a.uv.getX(i), a.uv.getY(i)); K.push(1); } for (let i = 0; i < trunk.index.count; i++) I.push(trunk.index.getX(i)); }
  for (let w = 0; w < whorls; w++) {
    const t = w / (whorls - 1), y = .085 + Math.pow(t, .88) * .885, len = (.215 * Math.pow(1 - t, .78) + .018) * (.9 + .2 * R()), n = Math.max(3, Math.round(per * (1 - t * .45))), a0 = R() * 6.28;
    for (let b = 0; b < n; b++) {
      const a = a0 + b / n * 6.2832 + (R() - .5) * .5, L = len * (.82 + R() * .36), droop = lerp(.42, -.55, Math.pow(t, 1.4)) + (R() - .5) * .16, ca = Math.cos(a), sa = Math.sin(a), hw = L * wide;
      for (const roll of seg > 1 ? [.35, -.55] : [(R() - .5) * .7]) {
        const o = P.length / 3; const cr = Math.cos(roll), sr = Math.sin(roll);
        for (let s = 0; s <= seg; s++) { const u = s / seg, r = u * L, dy = -droop * r + (droop > 0 ? u * u * L * .20 : 0) - Math.sin(u * 3.14) * L * .03; for (const v of [-1, 1]) { const q = v * hw, sag = seg > 1 ? 0 : 0; P.push(ca * r - sa * q * cr, y + dy + q * sr + sag, sa * r + ca * q * cr); const nn = V(ca * .5 - sa * -sr * 1, .85, sa * .5 + ca * -sr).normalize(); N.push(nn.x, nn.y, nn.z); UV.push(u, v * .5 + .5); K.push(0); } }
        for (let s = 0; s < seg; s++) { const q = o + s * 2; I.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
      }
    }
  }
  const g = new THREE.InstancedBufferGeometry(); const A = (n, a, s) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s)); A('position', P, 3); A('normal', N, 3); A('uv', UV, 2); A('aK', K, 1); g.setIndex(I); return g;
}

export class Props {
  constructor(r, scene) {
    this.scene = scene; this.grid = new Map(); this.trees = []; this.lamps = []; this.gates = [];
    this.placeAll(); this.bakeB(r); this.makeTrees(r); this.makeRocks(); this.makeVillage(); this.makeCourse(); this.makeStart();
  }
  addCol(x, z, r, h, kind) { const k = Math.floor(x / 12) + ',' + Math.floor(z / 12); if (!this.grid.has(k)) this.grid.set(k, []); this.grid.get(k).push({ x, z, r, h, kind }); }
  near(x, z, f) { const a = Math.floor(x / 12), b = Math.floor(z / 12); for (let i = a - 1; i <= a + 1; i++) for (let j = b - 1; j <= b + 1; j++) { const l = this.grid.get(i + ',' + j); if (l) for (const c of l) f(c); } }
  placeAll() {
    const R = rng(77), W = Math.sin, n = V(); this.rocks = [];
    // lanterns
    for (let d = 3010, i = 0; d < 4590; d += 25, i++) { const s = i & 1 ? 1 : -1, x = centerX(d) + s * (halfWidth(d) - 1.5); this.lamps.push({ x, z: -d, y: heightAt(x, -d), s }); }
    // gates: alternate sides so the line asks for real turns
    const gd = [130, 185, 330, 395, 560, 740, 1010, 1080, 1250, 1300, 1500, 1580, 1730, 1790, 1950, 2020, 2200, 2290, 2400, 2480, 2660, 2730, 2890, 2960, 3060, 3140, 3220, 3300, 3370, 3530, 3610, 3790, 3870, 4060, 4130, 4310, 4390];
    gd.forEach((d, i) => { const o = (i & 1 ? 1 : -1) * Math.min(halfWidth(d) * .34, 17) * (.55 + R() * .45); this.gates.push({ d, x: centerX(d) + o, hw: d > 2400 ? 4.2 : 5.2, c: i & 1, y: 0 }); });
    const clearZone = (d, lx, m) => JUMPS.some(j => d > j[0] - 34 && d < j[0] + 62 && Math.abs(lx - j[1]) < j[2] + m) || this.gates.some(g => Math.abs(d - g.d) < 26 && Math.abs(lx + centerX(d) - g.x) < g.hw + 3);
    const forest = (d) => d < 2330 ? 0 : d < 2650 ? sstep(2330, 2650, d) : d < 4380 ? 1 : lerp(1, .5, sstep(4380, 4470, d));
    const cell = 5.6, taken = this.taken = [];
    for (let d = 2330; d < 5150; d += cell) for (let lx = -190; lx < 190; lx += cell) {
      const a = Math.abs(lx), hw = d > 4600 ? 70 : halfWidth(d), jx = lx + (R() - .5) * cell * .9, dd = d + (R() - .5) * cell * .9, x = centerX(dd) + jx, e = a - hw; let p;
      if (d > 4440 && d < 4900 && a < 135) p = a > 118 ? .3 : 0; else if (d >= 4900) p = .4 * (1 - .3 * sstep(4900, 5150, d));
      else if (e < -3) p = d > 2700 && d < 4300 && a > 6 ? .020 : 0; else p = forest(dd) * (.62 - .42 * sstep(20, 130, e)) * (e < 0 ? .35 : 1) * (.55 + .7 * sstep(-.5, .6, W(x * .021 + 2) * W(dd * .017) + W(x * .05) * .3));
      if (R() > p || clearZone(dd, jx, 4) || (e < 2 && this.lamps.some(l => Math.abs(l.x - x) < 2.6 && Math.abs(l.z + dd) < 2.6))) continue; normalAt(x, -dd, n, 2); if (n.y < .74) continue;
      const s = (7 + Math.pow(R(), 1.4) * 13) * (e < -3 ? .62 : 1) * (d < 2600 ? .7 : 1); this.trees.push({ x, z: -dd, y: heightAt(x, -dd) - .25, s, yaw: R() * 6.28, r: R(), lean: (R() - .5) * .06 }); this.addCol(x, -dd, .26 + s * .014, s, 'tree');
    }
    // rocks
    for (let i = 0; i < 1500; i++) {
      const d = 60 + R() * 4300, a = R(), lx = (R() < .5 ? -1 : 1) * (halfWidth(d) * (a < .06 ? .35 + R() * .6 : .95 + R() * 1.3)), x = centerX(d) + lx, on = Math.abs(lx) < halfWidth(d); if (d > 2300 && R() < .72) continue; if (clearZone(d, lx, 7) || (d > 830 && d < 960 && on)) continue; normalAt(x, -d, n, 2); if (n.y < .60) continue;
      const s = on ? .7 + R() * 1.0 : .5 + Math.pow(R(), 3) * 4.2; this.rocks.push({ x, z: -d, y: heightAt(x, -d) - s * .22, s, n: n.clone(), a: R() * 6.28, r: R() }); if (s > .6) this.addCol(x, -d, s * .78, s * .75, 'rock');
    }
  }
  bakeB(r) {
    const b = rt(MAP.W, MAP.H, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 });
    pass(r, fsMat(`void main(){ ivec2 i=ivec2(gl_FragCoord.xy); float h=hTex(i),o=0.; for(int k=0;k<12;k++){ float a=float(k)*.5236; vec2 dr=vec2(cos(a),sin(a)); float m=0.; for(int s=1;s<9;s++){ float t=float(s*s)*.55+1.; m=max(m,(hTex(i+ivec2(dr*t))-h)/(t*2.)); } o+=m/sqrt(1.+m*m); }
      gl_FragColor=vec4(clamp(1.12-o/12.*.95,.3,1.),0.,0.,1.); }`), b);
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const L = [];
    for (const t of this.trees) L.push(t.x, t.z, 2.4 + t.s * .20, 0); for (const t of this.rocks) if (t.s > .6) L.push(t.x, t.z, t.s * 2.1, 0);
    for (const l of this.lamps) L.push(l.x - l.s * 1.4, l.z, 21, 1); for (const h of this.houses()) L.push(h.x, h.z, 24, .85); L.push(centerX(FINISH), -FINISH, 46, .62, 0, -4750, 90, .55);
    g.setAttribute('iA', new THREE.InstancedBufferAttribute(new Float32Array(L), 4)); g.instanceCount = L.length / 4;
    const m = mat({ vert: `attribute vec4 iA; varying vec2 vQ; varying float vK; void main(){ vQ=position.xy; vK=iA.w; vec2 u=mapUV(iA.xy+position.xy*iA.z)*2.-1.; gl_Position=vec4(u,0.,1.); }`, light: false, frag: `varying vec2 vQ; varying float vK; void main(){ float r=length(vQ); if(r>1.) discard; if(vK>0.) gl_FragColor=vec4(1.,exp(-r*r*5.)*(1.-r)*.95*vK,0.,1.); else gl_FragColor=vec4(1.-.52*pow(1.-r,1.2),0.,0.,1.); }`, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, side: THREE.DoubleSide });
    m.blendSrc = THREE.ZeroFactor; m.blendDst = THREE.SrcColorFactor; // R multiplies
    const s = new THREE.Scene(), q = new THREE.Mesh(g, m); q.frustumCulled = false; s.add(q); r.autoClear = false; r.setRenderTarget(b);
    m.fragmentShader = m.fragmentShader.replace('if(vK>0.) gl_FragColor=vec4(1.,exp(-r*r*5.)*(1.-r)*.95*vK,0.,1.); else', 'if(vK>0.) discard; '); r.render(s, new THREE.Camera());
    const mu = m.uniforms; m.uniforms = {}; const m2 = m.clone(); m.uniforms = mu; Object.assign(m2.uniforms, U); m2.fragmentShader = m.fragmentShader.replace('if(vK>0.) discard; ', 'if(vK<=0.) discard; gl_FragColor=vec4(0.,exp(-r*r*5.)*(1.-r)*.95*vK,0.,0.); return; '); m2.blendSrc = THREE.OneFactor; m2.blendDst = THREE.OneFactor; q.material = m2; r.render(s, new THREE.Camera()); r.autoClear = true;
    U.uMapB.value = b.texture;
  }
  makeTrees(r) {
    const tex = branchTex(r), mk = (geo, far) => {
      const cap = this.trees.length + 8; geo.setAttribute('iA', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('iB', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage)); geo.instanceCount = 0;
      const vert = `attribute vec4 iA,iB; attribute float aK; varying vec3 vP,vN,vL; varying vec2 vU; varying vec3 vI; varying float vF;
        void main(){ float c=cos(iB.x),s=sin(iB.x); vec3 p=position; float sw=sin(uTime*.9+iA.x*.3+iA.z*.2)*.006*p.y*p.y; p.xz+=sw; p.x+=iB.z*p.y; mat2 R=mat2(c,s,-s,c); p.xz=R*p.xz*(.85+.3*iB.y); vL=position; vP=p*iA.w+iA.xyz; vN=normal; vN.xz=R*vN.xz; vU=uv; vI=vec3(aK,iB.y,iB.w); float d=length(vP.xz-uCam.xz); vF=${far ? 'smoothstep(58.,68.,d)' : '1.-smoothstep(64.,76.,d)'}; vF*=smoothstep(1.8,5.,distance(vP,uCam)); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`;
      const m = mat({
        vert, uniforms: { tB: { value: tex } }, side: THREE.DoubleSide, alphaToCoverage: true, frag: OBJ_F + `uniform sampler2D tB; varying vec3 vP,vN,vL; varying vec2 vU; varying vec3 vI; varying float vF; void main(){
          vec3 V=normalize(uCam-vP); if(vF<.999&&ign(gl_FragCoord.xy)>vF) discard; 
          if(vI.x>.5){ vec4 n=texture2D(uNoise,vec2(vU.x*1.,vL.y*3.)); vec3 al=vec3(.075,.052,.038)*(1.+n.x*.7); al=mix(al,vec3(.8,.85,.9),smoothstep(.25,.6,n.x+.2*vN.x)*.55); gl_FragColor=vec4(applyFog(shadeObj(vP,normalize(vN),al,vec4(.9,0.,0.,0.),.55),vP),1.); return; }
          vec4 t=texture2D(tB,vU); float mip=max(length(dFdx(vU)),length(dFdy(vU)))*512.; float a=t.a*(1.+log2(max(mip,1.))*.28); a=(a-.42)/max(fwidth(a),.06)+.5; if(a<.05) discard;
          vec3 cn=normalize(cross(dFdx(vP),dFdy(vP))); if(cn.y<0.) cn=-cn; float top=smoothstep(-.10,.20,dot(cn,V)+.06); vec3 lum=t.rgb/max(t.a,.05);
          float in1=clamp(length(vL.xz)/(.225*(1.05-vL.y)),0.,1.); float ao=mix(.28,1.,in1*in1)*mix(.75,1.,vL.y);
          vec3 g=mix(vec3(.012,.028,.019),vec3(.040,.066,.036),lum.r)*(.75+.6*vI.y); float ns=texture2D(uNoise,vP.xz*.35+vP.y*.3).x;
          float sn=smoothstep(.30,.62,lum.g*.62+top*.30+ns*.30+(vI.z-.5)*.45)*mix(.25,1.,top); vec3 al=mix(g,vec3(.80,.85,.92),sn*.95);
          vec3 n=normalize(vN*.8+cn*.5+vec3(0.,.15,0.)); vec3 c=shadeObj(vP,n,al,vec4(.85,0.,0.,0.),ao); float th=max(dot(-V,uSunDir),0.); c+=uSunCol*sunVis(vP,n)*pow(th,3.)*mix(vec3(.030,.034,.008),vec3(.12,.11,.09),sn)*in1;
          gl_FragColor=vec4(applyFog(c,vP),clamp(a,0.,1.)); }`,
      });
      const mesh = new THREE.Mesh(geo, m); mesh.frustumCulled = false; mesh.userData.depth = mat({ vert, uniforms: { tB: { value: tex } }, light: false, side: THREE.DoubleSide, frag: `uniform sampler2D tB; varying vec2 vU; varying vec3 vI; void main(){ if(vI.x<.5&&texture2D(tB,vU).a<.4) discard; gl_FragColor=vec4(1.); }` }); this.scene.add(mesh); return mesh;
    };
    this.tN = mk(treeGeo(27, 8, 3, .52, 3), false); this.tF = mk(treeGeo(13, 6, 1, .72, 9), true); this.lp = V(1e9);
  }
  update(cam, dir) {
    const mv = Math.hypot(cam.x - this.lp.x, cam.z - this.lp.z), dd = this.ld ? Math.abs(dir.x - this.ld.x) + Math.abs(dir.z - this.ld.z) : 9; if (mv < 5 && dd < .12) return; this.lp.copy(cam); this.ld = dir.clone();
    const a = this.tN.geometry, b = this.tF.geometry, A = a.attributes, B = b.attributes; let i = 0, j = 0; const max = U.uUnder.value > .9 ? 640 : 3000, fl = Math.hypot(dir.x, dir.z) + .01;
    for (const t of this.trees) { const dx = t.x - cam.x, dz = t.z - cam.z, d = Math.hypot(dx, dz); if (d > max || (d > 45 && (dx * dir.x + dz * dir.z) / fl < d * .25)) continue; if (d < 82) { A.iA.array.set([t.x, t.y, t.z, t.s], i * 4); A.iB.array.set([t.yaw, t.r, t.lean, t.r * 7.3 % 1], i++ * 4); } if (d > 52) { B.iA.array.set([t.x, t.y, t.z, t.s], j * 4); B.iB.array.set([t.yaw, t.r, t.lean, t.r * 7.3 % 1], j++ * 4); } }
    for (const [X, n, g] of [[A, i, a], [B, j, b]]) { X.iA.clearUpdateRanges(); X.iB.clearUpdateRanges(); X.iA.addUpdateRange(0, n * 4); X.iB.addUpdateRange(0, n * 4); X.iA.needsUpdate = X.iB.needsUpdate = true; g.instanceCount = n; } this.tN.visible = i > 0; this.tF.visible = j > 0;
  }
  // generic instancing with full matrices
  inst(geo, list, o = {}) {
    const g = new THREE.InstancedBufferGeometry(); for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); g.setIndex(geo.index); const M = new Float32Array(list.length * 16); list.forEach((m, i) => m.toArray(M, i * 16)); const ib = new THREE.InstancedInterleavedBuffer(M, 16);
    for (let i = 0; i < 4; i++) g.setAttribute('iM' + i, new THREE.InterleavedBufferAttribute(ib, 4, i * 4)); g.instanceCount = list.length;
    const vert = `attribute vec4 iM0,iM1,iM2,iM3; attribute vec3 aCol; attribute vec4 aMat; varying vec3 vP,vN,vC,vO; varying vec4 vM; varying float vR; void main(){ mat4 m=mat4(iM0,iM1,iM2,iM3); vec3 q=position; vR=fract(iM3.x*.37+iM3.z*.73); ${o.vtx || ''} vec4 w=m*vec4(q,1.); vP=w.xyz; vN=mat3(m)*(normal/vec3(dot(iM0,iM0),dot(iM1,iM1),dot(iM2,iM2))); vC=aCol; vM=aMat; vO=position; gl_Position=projectionMatrix*viewMatrix*w; }`;
    const m = mat({ vert, side: THREE.DoubleSide, frag: (o.rock ? SNOW : '') + OBJ_F + `varying vec3 vP,vN,vC,vO; varying vec4 vM; varying float vR; void main(){ float cd=length(vP-uCam); if(cd<4.&&ign(gl_FragCoord.xy)>(cd-1.6)/2.4) discard; vec3 n=normalize(vN); vec3 alb=vC; vec4 m=vM; float ao=1.; ${o.frag || ''} vec3 c=shadeObj(vP,n,alb,m,ao); ${o.post || ''} gl_FragColor=vec4(applyFog(c,vP),1.); }` });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; if (!o.noShadow) mesh.userData.depth = mat({ vert, light: false, side: THREE.DoubleSide, frag: `void main(){ gl_FragColor=vec4(1.); }` }); this.scene.add(mesh); return mesh;
  }
  makeRocks() {
    const g = new THREE.IcosahedronGeometry(1, 12), p = g.attributes.position, R = rng(4), pl = Array.from({ length: 16 }, () => [V(R() - .5, (R() - .4) * .9, R() - .5).normalize(), .60 + R() * .36]), v = V();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); let s = 1; for (const [n, d] of pl) { const q = v.dot(n); if (q * s > d) s = d / q; } s *= 1 + .028 * Math.sin(v.x * 11 + 2 * Math.sin(v.y * 9)) * Math.sin(v.z * 13 + v.y * 5); p.setXYZ(i, v.x * s, v.y * s, v.z * s); }
    // smooth normals across duplicated verts
    const acc = new Map(), key = i => Math.round(p.getX(i) * 1e4) + '_' + Math.round(p.getY(i) * 1e4) + '_' + Math.round(p.getZ(i) * 1e4); g.computeVertexNormals(); const n = g.attributes.normal; for (let i = 0; i < p.count; i++) { const k = key(i); acc.set(k, (acc.get(k) || V()).add(v.fromBufferAttribute(n, i))); } for (let i = 0; i < p.count; i++) { v.copy(acc.get(key(i))).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
    const G = new Geo().add(g, '#777777', [.85, 0, 0, 0]).build();
    this.inst(G, this.rocks.map(k => { const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), k.n).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler((k.r - .5) * .7, k.a, 0))); return new THREE.Matrix4().compose(V(k.x, k.y, k.z), q, V(k.s * (.9 + k.r * .7), k.s * (.75 + ((k.r * 5) % 1) * .5), k.s)); }), { rock: true,
      frag: `vec4 a=texture2D(uNoise,vP.xy*.13+vP.z*.05),b=texture2D(uNoise,vP.zy*.41+vP.x*.2); n=normalize(n+vec3(a.y,a.z,b.y)*.10+vec3(b.y,b.z,a.y)*.05); alb=rockAlb(vP*1.7,n); ao=smoothstep(-.6,.5,n.y+.35);`,
      post: `float sn=smoothstep(.52,.68,n.y+a.x*.13); if(sn>.01){ vec3 V=uCam-vP; float D=length(V); vec3 sN=normalize(vN+vec3(a.y,0.,b.y)*.05); c=mix(c,shadeSnow(vP,sN,sN,V/D,sunVis(vP,sN),1.,D,0.),sn); }` });
  }
  houses() {
    if (this._h) return this._h; const R = rng(21), h = []; for (const [d, lx, yaw, s] of [[4462, -62, .35, 1], [4500, 66, -.4, 1.1], [4535, -66, .2, 1.15], [4572, 72, -.1, 1], [4618, -74, .3, 1.2], [4640, 70, -.5, 1.1], [4672, -56, .6, 1], [4690, 58, -.7, 1.15], [4712, -92, .4, 1.1], [4728, -24, 1.25, 1.1], [4735, 34, 1.8, 1.2], [4742, 90, -.3, 1], [4775, -66, .5, 1.2], [4782, 66, -.9, 1.1], [4800, -30, 1.5, 1.25], [4830, 98, .2, 1.1], [4835, -100, 0, 1.1], [4845, 35, 1.4, 1.2], [4870, -62, .7, 1], [4885, 70, -.6, 1.2], [4430, -92, .5, 1.1], [4445, 96, -.4, 1.1], [4550, -108, .3, 1], [4600, 112, -.3, 1.1]]) { const x = centerX(d) + lx, z = -d; h.push({ x, z, y: Math.min(heightAt(x - 5, z), heightAt(x + 5, z), heightAt(x, z - 5), heightAt(x, z + 5)) - .2, yaw: yaw + (lx < 0 ? Math.PI / 2 : -Math.PI / 2), s: s * (.94 + R() * .12) }); } return this._h = h;
  }
  makeVillage() {
    const bx = (x, y, z) => new THREE.BoxGeometry(x, y, z), wood = '#4a2c1a', dark = '#2b1a10', G = new Geo(), W = 9.2, D = 8.2;
    G.add(bx(W, 3.4, D), '#8b857c', [.9, 0, 0, 2], T(0, .7, 0)); for (let i = 0; i < 15; i++) G.add(bx(W + .1, .25, D + .1), i % 2 ? wood : '#523220', [.8, 0, 0, 3], T(0, 2.5 + i * .262, 0));
    for (const x of [-1, 1]) for (const z of [-1, 1]) G.add(bx(.36, 4, .36), dark, [.8, 0, 0, 0], T(x * W / 2, 4.3, z * D / 2));
    // gable ends + roof
    const gable = new THREE.Shape(); gable.moveTo(-W / 2, 0); gable.lineTo(W / 2, 0); gable.lineTo(0, 2.55); const gg = new THREE.ExtrudeGeometry(gable, { depth: D, bevelEnabled: false }); G.add(gg, wood, [.8, 0, 0, 3], T(0, 6.3, -D / 2));
    const RL = 6.4, an = .505; for (const s of [-1, 1]) { G.add(bx(RL, .18, D + 2.6), dark, [.8, 0, 0, 0], T(s * 2.72, 7.55, 0, 0, 0, -s * an));
      const sl = bx(RL + .25, .55, D + 2.9, 24, 4, 24), a = sl.attributes.position; for (let i = 0; i < a.count; i++) { const x = a.getX(i) / (RL / 2 + .125), y = a.getY(i), z = a.getZ(i) / (D / 2 + 1.45); const e = Math.pow(1 - Math.pow(Math.abs(x), 8), .5) * Math.pow(1 - Math.pow(Math.abs(z), 10), .5) || 0; a.setY(i, y > 0 ? .06 + .30 * e + .05 * Math.sin(z * 7 + x * 3) * e : -.18); } sl.computeVertexNormals(); G.add(sl, '#e6ebf2', [.8, 0, 0, 0], T(s * 2.70, 7.93, 0, 0, 0, -s * an)); }
    // windows with frames & shutters
    const win = (x, y, z, ry, w = 1.0, h = 1.25, e = 3.2) => { const M = T(x, y, z, 0, ry, 0); const ad = (g, c, m, o) => G.add(g, c, m, M.clone().multiply(o)); ad(bx(w, h, .06), '#ffa648', [.3, e, 0, 0], T(0, 0, .03)); ad(bx(w + .22, .1, .14), '#d9d2c4', [.7, 0, 0, 0], T(0, h / 2 + .03, .05)); ad(bx(w + .3, .13, .24), '#e6ebf2', [.8, 0, 0, 0], T(0, -h / 2 - .02, .1)); ad(bx(.06, h, .1), '#d9d2c4', [.7, 0, 0, 0], T(0, 0, .05)); ad(bx(w, .05, .1), '#d9d2c4', [.7, 0, 0, 0], T(0, .1, .05)); for (const s of [-1, 1]) { ad(bx(.1, h + .1, .12), '#d9d2c4', [.7, 0, 0, 0], T(s * w / 2, 0, .05)); ad(bx(.46, h, .07), '#1f3d2e', [.8, 0, 0, 0], T(s * (w / 2 + .30), 0, .05)); } };
    for (const x of [-2.9, 0, 2.9]) { win(x, 5.05, D / 2 + .05, 0); win(x, 5.05, -D / 2 - .05, Math.PI); if (x) { win(x, 3.25, D / 2 + .05, 0, 1.2, 1.2); win(x, 3.25, -D / 2 - .05, Math.PI, 1.2, 1.2, 2.2); } } win(0, 7.35, D / 2 + .05, 0, .8, .8, 2.4); win(0, 7.35, -D / 2 - .05, Math.PI, .8, .8, 2.4); for (const s of [-1, 1]) for (const z of [-2.1, 2.1]) { win(s * (W / 2 + .06), 4.9, z, s * Math.PI / 2, 1, 1.2, 2.8); win(s * (W / 2 + .06), 3.2, z, s * Math.PI / 2, 1, 1.1, 2); }
    G.add(bx(1.15, 2.1, .12), '#3b2212', [.7, 0, 0, 0], T(0, 3.4, D / 2 + .08)); // balcony
    G.add(bx(W + .4, .16, 1.4), dark, [.8, 0, 0, 0], T(0, 4.25, D / 2 + .7)); G.add(bx(W + .4, .10, .12), dark, [.8, 0, 0, 0], T(0, 5.12, D / 2 + 1.35)); G.add(bx(W + .5, .12, .22), '#e6ebf2', [.8, 0, 0, 0], T(0, 5.22, D / 2 + 1.35)); for (let i = 0; i < 24; i++) G.add(bx(.13, .82, .05), '#5a3a24', [.8, 0, 0, 0], T(-W / 2 + .02 + i * .4, 4.72, D / 2 + 1.35));
    G.add(bx(.85, 2.6, .85), '#77716a', [.9, 0, 0, 2], T(1.7, 9.0, -1.8)); G.add(bx(1.0, .22, 1.0), '#e6ebf2', [.8, 0, 0, 0], T(1.7, 10.4, -1.8));
    const H = this.houses(); this.inst(G.build(), H.map(h => T(h.x, h.y, h.z, 0, h.yaw, 0, h.s)), { frag: `if(m.y>0.){ float q=fract(vR*17.+floor(vO.x*.4)*.37+floor(vO.y*.55)*.71+floor(vO.z*.4)*.53); alb*=mix(.35,1.15,step(.16,q))*(.75+.5*q); m.y*=.55+.45*smoothstep(-.6,.6,fract(vO.y*1.0)); } if(m.w>1.5){ vec4 t=texture2D(uNoise,vec2(vO.x+vO.z,vO.y)*vec2(m.w>2.5?.12:.5,m.w>2.5?1.6:.7)); alb*=1.+t.x*.7; n=normalize(n+vec3(t.y,t.z,t.y)*.05); }` });
    for (const h of H) this.addCol(h.x, h.z, 6.5 * h.s, 9, 'house'); this.chim = H.map(h => { const c = Math.cos(h.yaw), s = Math.sin(h.yaw); return V(h.x + (1.7 * c - 1.8 * s) * h.s, h.y + 10.6 * h.s, h.z + (-1.7 * s - 1.8 * c) * h.s); });
    // chapel
    const C = new Geo(), wall = '#cfc8ba'; C.add(bx(5, 13, 5), wall, [.9, 0, 0, 2], T(0, 6.5, 0)); C.add(new THREE.ConeGeometry(4.0, 11, 4), '#3a4148', [.7, 0, .1, 0], T(0, 18.6, 0, 0, Math.PI / 4)); C.add(new THREE.ConeGeometry(3.75, 7, 4), '#e6ebf2', [.8, 0, 0, 0], T(.12, 17.0, .30, 0, Math.PI / 4)); C.add(bx(8.5, 6.5, 14), wall, [.9, 0, 0, 2], T(0, 3.2, -9)); for (const s of [-1, 1]) C.add(bx(6.4, .5, 14.8), '#e6ebf2', [.8, 0, 0, 0], T(s * 2.35, 8.0, -9, 0, 0, -s * .75)); const gs = new THREE.Shape(); gs.moveTo(-4.25, 0); gs.lineTo(4.25, 0); gs.lineTo(0, 4); C.add(new THREE.ExtrudeGeometry(gs, { depth: 14, bevelEnabled: false }), wall, [.9, 0, 0, 0], T(0, 6.4, -16));
    for (const a of [0, 1, 2, 3]) { const M = T(0, 0, 0, 0, a * Math.PI / 2); C.add(new THREE.CapsuleGeometry(.55, 1.5, 6, 14), '#ffb45e', [.3, 3.4, 0, 0], M.clone().multiply(T(0, 10.4, 2.35, 0, 0, 0, 1, 1, .4))); if (a % 2) for (const z of [-5, -9, -13]) C.add(new THREE.CapsuleGeometry(.5, 2.2, 6, 14), '#ffb45e', [.3, 2.6, 0, 0], T((a - 2) * 4.2, 3.7, z, 0, 0, 0, .3, 1, 1)); } C.add(bx(.12, 1.8, .12), '#d8b260', [.3, .4, .9, 0], T(0, 24.8, 0)); C.add(bx(.9, .12, .12), '#d8b260', [.3, .4, .9, 0], T(0, 25.1, 0)); C.add(bx(1.6, 2.8, .15), '#4a2c1a', [.8, 0, 0, 0], T(0, 1.5, 2.5));
    const cy = heightAt(4, -4772) - .3; this.inst(C.build(), [T(4, cy, -4772, 0, .06, 0, 1.25)]); this.addCol(4, -4772, 9, 20, 'house');
    // lamps
    const L = new Geo(); L.add(new THREE.CylinderGeometry(.045, .065, 3.6, 10), '#15181c', [.5, 0, .5, 0], T(0, 1.8, 0)); L.add(bx(.9, .05, .05), '#15181c', [.5, 0, .5, 0], T(.4, 3.5, 0)); L.add(bx(.30, .05, .30), '#15181c', [.5, 0, .5, 0], T(.75, 3.30, 0)); L.add(bx(.22, .36, .22), '#ffb052', [.3, 13, 0, 0], T(.75, 3.09, 0)); L.add(bx(.30, .04, .30), '#15181c', [.5, 0, .5, 0], T(.75, 2.88, 0)); for (const a of [-1, 1]) for (const b of [-1, 1]) L.add(bx(.025, .4, .025), '#15181c', [.5, 0, .5, 0], T(.75 + a * .12, 3.09, b * .12)); L.add(new THREE.SphereGeometry(.24, 14, 8, 0, 6.3, 0, 1.6), '#e6ebf2', [.8, 0, 0, 0], T(.75, 3.31, 0, 0, 0, 0, 1, .55, 1));
    this.inst(L.build(), this.lamps.map(l => T(l.x, l.y - .1, l.z, 0, l.s > 0 ? Math.PI : 0, 0))); for (const l of this.lamps) this.addCol(l.x, l.z, .16, 3.6, 'lamp');
    // halos: light scattering in the falling snow
    { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const a = []; for (const l of this.lamps) a.push(l.x - l.s * .75, l.y + 3, l.z, 3.4); for (const h of H) a.push(h.x, h.y + 4, h.z, 13); a.push(-34, heightAt(-34, -4668) + 10, -4668, 17); g.setAttribute('iA', new THREE.InstancedBufferAttribute(new Float32Array(a), 4)); g.instanceCount = a.length / 4;
      const m = mat({ light: false, transparent: true, depthWrite: false, blending: THREE.CustomBlending, vert: `attribute vec4 iA; varying vec2 vQ; varying float vK; void main(){ vQ=position.xy; vec4 c=viewMatrix*vec4(iA.xyz,1.); float d=-c.z; vK=exp(-d/260.)*smoothstep(1.,6.,d)*(iA.w>6.?.35:1.); c.xy+=position.xy*iA.w; c.z+=min(iA.w,d*.3)*.6; gl_Position=projectionMatrix*c; }`, frag: `varying vec2 vQ; varying float vK; void main(){ float r=length(vQ); if(r>1.) discard; float a=(1.-r)*(1.-r)*(.10+.55*exp(-r*7.)); gl_FragColor=vec4(vec3(1.,.55,.22)*a*vK*.62*uUnder,0.); }` }); m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; const q = new THREE.Mesh(g, m); q.frustumCulled = false; q.renderOrder = 250; this.scene.add(q); }
    // string lights across the last 120 m + finish arch
    const S = new Geo(), bulb = new THREE.SphereGeometry(.075, 8, 6), cols = ['#ffb35c', '#ffc27a', '#ff9d42']; const str = (a, b, sag, n) => { let p = null; for (let i = 0; i <= n; i++) { const t = i / n, q = a.clone().lerp(b, t); q.y -= Math.sin(t * Math.PI) * sag; S.add(bulb, cols[i % 3], [.3, 11, 0, 0], T(q.x, q.y - .1, q.z)); if (p) { const m = p.clone().add(q).multiplyScalar(.5), g = new THREE.CylinderGeometry(.012, .012, p.distanceTo(q), 4); S.add(g, '#101010', [.8, 0, 0, 0], new THREE.Matrix4().compose(m, new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), q.clone().sub(p).normalize()), V(1, 1, 1))); } p = q; } };
    for (let d = 4480; d < 4720; d += 24) { const x = centerX(d), w = 24, a = V(x - w, heightAt(x - w, -d) + 6.4, -d), b = V(x + w, heightAt(x + w, -d) + 6.4, -d - 8); for (const p of [a, b]) { S.add(new THREE.CylinderGeometry(.06, .09, 6.8, 8), '#33241a', [.8, 0, 0, 0], T(p.x, p.y - 3.4, p.z)); this.addCol(p.x, p.z, .2, 6, 'lamp'); } str(a, b, 1.5, 46); }
    const fx = centerX(FINISH), fy = heightAt(fx, -FINISH); for (const s of [-1, 1]) { S.add(new THREE.CylinderGeometry(.24, .3, 7.4, 14), '#3d2817', [.8, 0, 0, 0], T(fx + s * 10, fy + 3.5, -FINISH)); S.add(new THREE.CylinderGeometry(.14, .14, 3.4, 10), '#3d2817', [.8, 0, 0, 0], T(fx + s * 8.9, fy + 6, -FINISH, 0, 0, s * .8)); this.addCol(fx + s * 10, -FINISH, .4, 7, 'lamp'); } S.add(bx(21.4, .42, .42), '#3d2817', [.8, 0, 0, 0], T(fx, fy + 7.1, -FINISH)); S.add(bx(21.6, .22, .55), '#e6ebf2', [.8, 0, 0, 0], T(fx, fy + 7.4, -FINISH));
    // tree of lights
    const tx = -34, tz = -4668, ty = heightAt(tx, tz); this.trees.push({ x: tx, z: tz, y: ty - .3, s: 24, yaw: 1, r: .3, lean: 0 }); this.addCol(tx, tz, .9, 20, 'tree'); const R = rng(8); for (let i = 0; i < 420; i++) { const t = Math.pow(R(), .8), a = i * 2.399, rr = (1 - t) * 4.9 + .15; S.add(bulb, ['#ffb35c', '#ffc27a', '#ff6a3c', '#ffdca0'][i & 3], [.3, 11, 0, 0], T(tx + Math.cos(a) * rr, ty + 2.4 + t * 21, tz + Math.sin(a) * rr, 0, 0, 0, 1.1)); }
    S.add(new THREE.OctahedronGeometry(.6), '#ffe2a8', [.3, 14, 0, 0], T(tx, ty + 24.3, tz)); this.inst(S.build(), [new THREE.Matrix4()], { frag: `if(m.y>5.) m.y*=.8+.25*sin(uTime*2.+vP.x*7.+vP.y*3.);`, noShadow: true });
    // banner
    const c = document.createElement('canvas'); c.width = 2048; c.height = 192; const g = c.getContext('2d'); g.fillStyle = '#b8330c'; g.fillRect(0, 0, 2048, 192); g.fillStyle = '#fff'; g.font = '600 118px "Avenir Next","Helvetica Neue",Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.letterSpacing = '46px'; g.fillText('LAST LIGHT · FINISH', 1040, 100); const bt = new THREE.CanvasTexture(c); bt.anisotropy = 8; bt.colorSpace = THREE.SRGBColorSpace;
    const bm = new THREE.Mesh(new THREE.PlaneGeometry(18, 1.7, 40, 1), mat({ uniforms: { tT: { value: bt } }, side: THREE.DoubleSide, vert: `varying vec3 vP; varying vec2 vU; void main(){ vU=uv; vec3 q=position; q.z+=sin(q.x*.8+uTime*1.6)*.12*(1.-uv.y); vP=(modelMatrix*vec4(q,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`, frag: OBJ_F + `uniform sampler2D tT; varying vec3 vP; varying vec2 vU; void main(){ vec3 a=texture2D(tT,gl_FrontFacing?vU:vec2(1.-vU.x,vU.y)).rgb; vec3 c=shadeObj(vP,vec3(0.,.3,.95),a,vec4(.8,0.,0.,0.),1.)+a*vec3(1.,.8,.6)*.34; gl_FragColor=vec4(applyFog(c,vP),1.); }` })); bm.position.set(fx, fy + 5.95, -FINISH + .1); this.scene.add(bm);
    // crowd
    const P = new Geo(); P.add(new THREE.CapsuleGeometry(.10, .62, 5, 12), '#1a1d24', [.9, 0, 0, 0], T(-.11, .42, 0)); P.add(new THREE.CapsuleGeometry(.10, .62, 5, 12), '#1a1d24', [.9, 0, 0, 0], T(.11, .42, 0)); P.add(new THREE.CapsuleGeometry(.215, .42, 8, 18), '#ffffff', [.8, 0, 0, 5], T(0, 1.13, 0, 0, 0, 0, 1.05, 1, .82)); P.add(new THREE.SphereGeometry(.115, 18, 14), '#b98566', [.7, 0, 0, 0], T(0, 1.62, 0)); P.add(new THREE.SphereGeometry(.128, 18, 10, 0, 6.3, 0, 1.6), '#ffffff', [.9, 0, 0, 6], T(0, 1.65, -.01)); P.add(new THREE.SphereGeometry(.05, 10, 8), '#e8e4da', [.9, 0, 0, 0], T(0, 1.80, 0)); P.add(new THREE.TorusGeometry(.105, .045, 8, 18), '#ffffff', [.9, 0, 0, 6], T(0, 1.49, 0, 1.57)); for (const s of [-1, 1]) { P.add(new THREE.CapsuleGeometry(.075, .30, 5, 10), '#ffffff', [.8, 0, 0, 5], T(s * .29, 1.45, .04, 0, 0, -s * .75)); P.add(new THREE.CapsuleGeometry(.065, .24, 5, 10), '#ffffff', [.8, 0, 0, 5], T(s * .43, 1.76, .08, 0, 0, -s * .15)); P.add(new THREE.SphereGeometry(.065, 10, 8), '#22252b', [.8, 0, 0, 0], T(s * .46, 1.95, .09)); }
    const ps = []; for (let i = 0; i < 74; i++) { const s = i & 1 ? 1 : -1, d = 4566 + R() * 96, x = centerX(d) + s * (12.5 + Math.pow(R(), 1.5) * 8); ps.push(T(x, heightAt(x, -d) - .03, -d, 0, -s * (1.1 + R() * .7) + 0, 0, .94 + R() * .14)); }
    this.inst(P.build(), ps, { vtx: `float dn=step(.45,fract(vR*31.)); if(dn>.5&&abs(q.x)>.2&&q.y>1.2){ q.y=2.62-q.y; q.x*=.86; } if(q.y<.95) q.z+=sign(q.x)*.05*(.95-q.y); float bn=abs(sin(uTime*(4.+vR*3.)+vR*40.))*(1.-dn*.8); q.y+=bn*.10; q.xz*=.93; if(q.y>1.35&&abs(q.x)>.2) q.x+=sin(uTime*7.+vR*20.)*.07;`, frag: `if(m.w>4.5){ float q=fract(vR*(m.w>5.5?13.:7.)); alb=q<.2?vec3(.24,.03,.025):q<.4?vec3(.02,.045,.11):q<.6?vec3(.25,.12,.02):q<.8?vec3(.02,.07,.05):vec3(.20,.19,.175); vec4 t=texture2D(uNoise,vec2(vO.x+vO.z+vR*9.,vO.y)*1.1); alb*=1.+t.x*.5; n=normalize(n+vec3(t.y,t.z*2.,t.y)*.06); alb*=1.-.35*smoothstep(.45,.5,abs(fract(vO.y*8.)-.5)); m.w=0.; }` });
  }
  makeCourse() {
    const P = new Geo(); P.add(new THREE.CylinderGeometry(.028, .028, 2.1, 8), '#c23410', [.4, 0, .1, 0], T(0, 1.0, 0)); P.add(new THREE.CylinderGeometry(.032, .032, .22, 8), '#f4f2ea', [.3, .15, .3, 0], T(0, 1.7, 0)); P.add(new THREE.SphereGeometry(.04, 8, 6), '#111', [.5, 0, 0, 0], T(0, 2.06, 0));
    const l = []; for (let d = 40; d < 4460; d += 34) for (const s of [-1, 1]) { const x = centerX(d) + s * (halfWidth(d) + 1); l.push(T(x, heightAt(x, -d) - .1, -d, (d * 7 % 5 - 2) * .02, 0, (d * 3 % 5 - 2) * .02)); } this.inst(P.build(), l);
    for (let c = 0; c < 2; c++) { const G = new Geo(), col = c ? '#c22c10' : '#0d47a6'; for (const s of [-1, 1]) { G.add(new THREE.CylinderGeometry(.03, .03, 2.0, 8), col, [.35, 0, .1, 0], T(s * .42, 1.0, 0)); } G.add(new THREE.BoxGeometry(.84, .62, .012, 8, 4, 1), col, [.75, .10, 0, 7], T(0, 1.45, 0)); G.add(new THREE.BoxGeometry(.84, .10, .020, 8, 1, 1), '#f1eee6', [.75, .15, 0, 7], T(0, 1.45, 0));
      const m = []; for (const g of this.gates) if (g.c === c) { g.y = heightAt(g.x, -g.d); for (const s of [-1, 1]) { const x = g.x + s * (g.hw + .42); m.push(T(x, heightAt(x, -g.d) - .1, -g.d)); } } this.inst(G.build(), m, { vtx: `if(aMat.w>6.) q.z+=sin(q.x*7.+uTime*7.+vR*30.)*.035;`, frag: `m.w=0.;` }); }
  }
  makeStart() {
    // summit cross, cairn and prayer flags
    const G = new Geo(), x = -9.5, z = -1, y = heightAt(x, z), bx = (a, b, c) => new THREE.BoxGeometry(a, b, c); G.add(bx(.26, 5.4, .26), '#4b3626', [.85, 0, 0, 3], T(x, y + 2.4, z)); G.add(bx(2.6, .24, .24), '#4b3626', [.85, 0, 0, 3], T(x, y + 3.95, z)); G.add(bx(2.7, .10, .30), '#e6ebf2', [.8, 0, 0, 0], T(x, y + 4.11, z)); G.add(bx(.32, .12, .32), '#e6ebf2', [.8, 0, 0, 0], T(x, y + 5.15, z)); const R = rng(3);
    for (let i = 0; i < 46; i++) { const t = i / 46, r = (1 - t) * 1.25, a = i * 2.4; G.add(new THREE.DodecahedronGeometry(.34 * (1 - t * .5), 0), ['#4d4640', '#5b534b', '#3e3935'][i % 3], [.9, 0, 0, 0], T(x + Math.cos(a) * r, y + t * 1.15, z + Math.sin(a) * r, R() * 3, R() * 3, 0, 1.2, .7, 1)); }
    const cols = ['#1f4e9c', '#e8e4da', '#b3261a', '#2d7a3e', '#d9a21c'], pts = [[V(x, y + 4.9, z), V(x + 5.2, heightAt(x + 5.2, z + 7) + .4, z + 7)], [V(x, y + 4.9, z), V(x - 9, heightAt(x - 9, z - 3) + .3, z - 3)]]; for (const [a, b] of pts) { const n = 20; for (let i = 1; i < n; i++) { const t = i / n, p = a.clone().lerp(b, t); p.y -= Math.sin(t * 3.14) * .55; const yaw = -Math.atan2(b.z - a.z, b.x - a.x); G.add(new THREE.PlaneGeometry(.30, .34, 4, 4), cols[i % 5], [.85, 0, 0, 7], T(p.x, p.y - .19, p.z, 0, yaw)); } for (let i = 0; i < n; i++) { const f = t => { const p = a.clone().lerp(b, t); p.y -= Math.sin(t * 3.14) * .55; return p; }, p = f(i / n), q = f((i + 1) / n); G.add(new THREE.CylinderGeometry(.008, .008, p.distanceTo(q), 4), '#222', [.8, 0, 0, 0], new THREE.Matrix4().compose(p.clone().add(q).multiplyScalar(.5), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), q.clone().sub(p).normalize()), V(1, 1, 1))); } }
    this.inst(G.build(), [new THREE.Matrix4()], { vtx: `if(aMat.w>6.){ float k=sin(uTime*9.+q.x*5.+q.z*4.)*.05; q+=normal*k*2.; q.y+=k*.3; }`, frag: `if(m.w>2.5&&m.w<4.){ vec4 t=texture2D(uNoise,vec2(vO.x+vO.z,vO.y)*vec2(1.3,.16)); alb*=1.+t.x*.8; } m.w=0.;` }); this.addCol(x, z, 1.1, 5, 'rock');
  }
}
