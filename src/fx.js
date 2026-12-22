import { THREE, U, mat, clamp, lerp, TRK_SIZE, rt } from './lib.js';
import { heightAt, centerX, halfWidth } from './world.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
const keepA = m => { m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; m.transparent = true; m.depthWrite = false; return m; };

// ---------- lit powder particles ----------
export class Powder {
  constructor(scene, N = 5200) {
    this.N = N; this.i = 0; this.p = new Float32Array(N * 3); this.v = new Float32Array(N * 3); this.q = new Float32Array(N * 8); // life, max, s0, s1, alpha, drag, grav, kind
    const g = quad(); this.a = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4).setUsage(THREE.DynamicDrawUsage); this.b = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('iA', this.a); g.setAttribute('iB', this.b); this.g = g; this.ord = [];
    const m = keepA(mat({
      vert: `attribute vec4 iA,iB; varying vec2 vQ; varying vec4 vB; varying vec3 vP; varying float vS; void main(){ vec3 X=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),Y=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]); float c=cos(iB.y),s=sin(iB.y); vec2 q=mat2(c,s,-s,c)*position.xy; vQ=position.xy; vB=iB; vS=iA.w; float ds=length(iA.xyz-uCam); vP=iA.xyz+(X*q.x+Y*q.y)*(iB.w>1.5?iA.w*smoothstep(iA.w*.55,iA.w*1.5,ds):iA.w); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
      frag: `varying vec2 vQ; varying vec4 vB; varying vec3 vP; varying float vS; void main(){ float r=length(vQ); if(r>1.) discard; vec3 V=vP-uCam; float D=length(V); V/=D; float a; vec3 X=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),Y=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
        vec4 n=texture2D(uNoise,vQ*.17+vB.z*7.3),n2=texture2D(uNoise,vQ*.44+vB.z*3.1+uTime*.02); float ns=n.x+n2.x*.6; 
        float den; if(vB.w>1.5){ den=smoothstep(1.,.12,r+ns*.55); den=den*den*(3.-2.*den); } else if(vB.w>.5) den=smoothstep(1.,.55,r+ns*.12); else { float gr=texture2D(uNoise,vQ*1.35+vB.z*5.7).x*.55+texture2D(uNoise,vQ*3.7+vB.z*9.1).x*.45; den=pow(max(1.-r,0.),1.1)*clamp(.42+ns*1.0+gr*1.7,0.,1.6); }
        a=clamp(den*vB.x,0.,1.)*(vB.w<.5?smoothstep(1.2+vS*.5,4.2+vS,D):smoothstep(.25*vS+.25,1.1*vS+1.4,D)); if(a<.003) discard; 
        float c=cos(vB.y),s=sin(vB.y); vec2 q=mat2(c,s,-s,c)*(vQ+n.yz*.085+n2.yz*.040); vec3 N=normalize(X*q.x+Y*q.y-V*sqrt(max(1.-dot(q,q),.05))*(vB.w>1.5?.9:.5)); float mu=dot(V,uSunDir); float sun=sunVisC(vP);
        float ph=.40+.8*pow(max(mu,0.),4.)+2.6*pow(max(mu,0.),24.); float nl=dot(N,uSunDir); float w=vB.w>1.5?clamp(nl*.75+.38,0.,1.2):.62; vec3 col=mix(uSunCol,vec3(dot(uSunCol,vec3(.33))),.30)*sun*(ph*w*(vB.w>1.5?.62:.80)+(vB.w>1.5?max(nl,0.)*.34:.10)); 
        float hv; col+=skyL(normalize(N+vec3(0.,.7,0.)),6.)*(vB.w>1.5?mix(.55,1.1,N.y*.5+.5):1.)+localLights(vP,vec3(0.,1.,0.),hv)*.55; gl_FragColor=vec4(applyFog(col*.94,vP)*a,a); }`,
    })); this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 300; scene.add(this.mesh);
  }
  emit(x, y, z, vx, vy, vz, life, s0, s1, alpha, drag = 1.5, grav = 3, kind = 0) { const i = this.i; this.i = (i + 1) % this.N; this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z; this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz; this.q.set([life, life, s0, s1, alpha, drag, grav, kind], i * 8); }
  clear() { for (let i = 0; i < this.N; i++) this.q[i * 8] = 0; }
  update(dt, cam) {
    const { p, v, q } = this, o = this.ord; o.length = 0;
    for (let i = 0; i < this.N; i++) { const k = i * 8; if (q[k] <= 0) continue; q[k] -= dt; if (q[k] <= 0) continue; const j = i * 3, d = Math.exp(-q[k + 5] * dt); v[j] = (v[j] - 1.2) * d + 1.2; v[j + 1] = v[j + 1] * d - q[k + 6] * dt; v[j + 2] = v[j + 2] * d; p[j] += v[j] * dt; p[j + 1] += v[j + 1] * dt; p[j + 2] += v[j + 2] * dt; if (q[k + 7] === 1) { const h = heightAt(p[j], p[j + 2]); if (p[j + 1] < h) { p[j + 1] = h; v[j + 1] = Math.abs(v[j + 1]) * .3; v[j] *= .7; v[j + 2] *= .7; } } const dx = p[j] - cam.x, dy = p[j + 1] - cam.y, dz = p[j + 2] - cam.z; o.push([dx * dx + dy * dy + dz * dz, i]); }
    o.sort((a, b) => b[0] - a[0]); const A = this.a.array, B = this.b.array; o.forEach(([, i], n) => { const k = i * 8, t = 1 - q[k] / q[k + 1], j = n * 4; A[j] = p[i * 3]; A[j + 1] = p[i * 3 + 1]; A[j + 2] = p[i * 3 + 2]; A[j + 3] = lerp(q[k + 2], q[k + 3], Math.sqrt(t)); B[j] = q[k + 4] * Math.min(1, t * 14) * Math.pow(1 - t, q[k + 7] === 1 ? .3 : 1.25); B[j + 1] = i * 2.4 + t * (i % 2 ? 1 : -1) * .9; B[j + 2] = (i * .137) % 1; B[j + 3] = q[k + 7]; });
    for (const a of [this.a, this.b]) { a.clearUpdateRanges(); a.addUpdateRange(0, o.length * 4); a.needsUpdate = true; } this.g.instanceCount = o.length; this.mesh.visible = o.length > 0;
  }
}
// ---------- airborne crystals / falling snow, streaked by relative velocity ----------
export class Flakes {
  constructor(scene, N = 9000) {
    const g = quad(), a = new Float32Array(N * 4); for (let i = 0; i < N * 4; i++) a[i] = Math.random(); g.setAttribute('iA', new THREE.InstancedBufferAttribute(a, 4)); this.N = N; this.g = g; this.vel = { value: V() }; this.off = { value: V() }; this.amt = { value: 1 };
    const m = keepA(mat({ uniforms: { uVel: this.vel, uOff: this.off, uAmt: this.amt }, vert: `attribute vec4 iA; uniform vec3 uVel,uOff; varying vec2 vQ; varying float vA; varying vec3 vP; void main(){ vec3 B=vec3(34.,18.,34.); vec3 p=iA.xyz*B+uOff*mix(.8,1.25,iA.w)+vec3(sin(uTime*.9+iA.w*40.),0.,cos(uTime*.7+iA.w*60.))*.35; p=mod(p-uCam+B*.5,B)-B*.5; vec3 rv=uVel; vec4 c0=viewMatrix*vec4(uCam+p,1.),c1=viewMatrix*vec4(uCam+p-rv*.0135,1.); vec2 d=c1.xy-c0.xy; float L=length(d); vec2 t=L>1e-4?d/L:vec2(0.,1.); float s=mix(.007,.020,iA.w*iA.w); s=max(s,-c0.z*.00072); vec4 q=c0; q.xyz=mix(c0.xyz,c1.xyz,position.y*.5+.5); q.xy+=vec2(-t.y,t.x)*position.x*s+t*position.y*s; vQ=position.xy; vP=uCam+p; float D=length(p); vA=smoothstep(.6,2.2,D)*smoothstep(17.,9.,D)*(s/(s+L*.32)); gl_Position=projectionMatrix*q; }`,
      frag: `uniform float uAmt; varying vec2 vQ; varying float vA; varying vec3 vP; void main(){ float a=smoothstep(1.,.1,length(vec2(vQ.x,max(abs(vQ.y)-.2,0.)*1.25)))*vA*uAmt; if(a<.004) discard; vec3 V=normalize(vP-uCam); float mu=max(dot(V,uSunDir),0.); float h; vec3 c=skyL(vec3(0.,1.,0.),6.)*1.5+uSunCol*(1.-uUnder)*(.20+1.8*pow(mu,10.))*sunVisC(vP)+localLights(vP,vec3(0.,1.,0.),h)*1.1; c+=vec3(1.,.95,.85)*h*3.; gl_FragColor=vec4(c*a,a); }` }));
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 310; scene.add(this.mesh);
  }
  update(dt, camVel) { const u = U.uUnder.value; this.g.instanceCount = lerp(1500, this.N, u) | 0; this.amt.value = lerp(.55, .95, u); const f = V(lerp(2.6, .7, u), lerp(-.35, -1.35, u), lerp(-.8, .3, u)); this.off.value.addScaledVector(f, dt); this.vel.value.copy(f).sub(camVel); }
}
// ---------- persistent ski tracks ----------
export class Tracks {
  constructor(r) {
    this.r = r; this.t = new THREE.WebGLRenderTarget(4096, 4096, { depthBuffer: false, format: THREE.RGFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping }); U.uTrk.value = this.t.texture; this.c = null; const n = 9 * 2 * 8; this.pos = new Float32Array(n * 4 * 3); const g = this.g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); const uv = new Float32Array(n * 4 * 2), ix = []; for (let i = 0; i < n; i++) { uv.set([-1, 0, 1, 0, 1, 1, -1, 1], i * 8); ix.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(ix);
    const m = new THREE.ShaderMaterial({ vertexShader: `varying vec2 vU; varying float vD; void main(){ vU=uv; vD=position.z; gl_Position=vec4(position.xy,0.,1.); }`, fragmentShader: `varying vec2 vU; varying float vD; void main(){ float a=abs(vU.x); gl_FragColor=vec4(smoothstep(.55,.32,a)*vD, smoothstep(.40,.62,a)*smoothstep(1.,.66,a)*vD,0.,1.); }`, depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    this.s = new THREE.Scene(); const q = new THREE.Mesh(g, m); q.frustumCulled = false; this.s.add(q); this.cam = new THREE.Camera(); this.n = 0; this.last = {}; this.clearAll();
  }
  clearAll() { this.r.setRenderTarget(this.t); this.r.setClearColor(0, 0); this.r.clear(); this.last = {}; this.c = null; this.n = 0; }
  seg(ax, az, bx, bz, w, d) {
    const S = TRK_SIZE, L = Math.hypot(bx - ax, bz - az); if (L < .004 || L > 4) return; const nx = -(bz - az) / L * w, nz = (bx - ax) / L * w, ox = Math.floor(ax / S), oz = Math.floor(az / S), ex = (bx - ax) / L * .03, ez = (bz - az) / L * .03;
    const u = (ax / S - ox), v = (az / S - oz), e = .02; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { if ((i === 1 && u < 1 - e) || (i === -1 && u > e) || (j === 1 && v < 1 - e) || (j === -1 && v > e)) continue; if (this.n * 12 >= this.pos.length) return; const f = (x, z) => [((x / S - ox - i) * 2 - 1), ((z / S - oz - j) * 2 - 1), d]; this.pos.set([...f(ax - nx - ex, az - nz - ez), ...f(ax + nx - ex, az + nz - ez), ...f(bx + nx, bz + nz), ...f(bx - nx, bz - nz)], this.n * 12); this.n++; }
  }
  mark(id, x, z, w, d) { const l = this.last[id]; if (l && d > .02) this.seg(l[0], l[1], x, z, w, d); this.last[id] = [x, z]; }
  lift(id) { delete this.last[id]; }
  update(x, z) {
    const S = TRK_SIZE, px = 4096 / S, r = this.r, q = v => Math.round(v * px); r.setRenderTarget(this.t);
    if (this.c) { const cl = (ax, a, b) => { if (b <= a) return; let n = b - a; if (n >= 4096) { r.clear(); return; } let s = ((a % 4096) + 4096) % 4096; r.setClearColor(0, 0); while (n > 0) { const k = Math.min(n, 4096 - s); if (ax) this.t.scissor.set(0, s, 4096, k); else this.t.scissor.set(s, 0, k, 4096); this.t.scissorTest = true; r.setRenderTarget(this.t); r.clear(); n -= k; s = 0; } this.t.scissorTest = false; this.t.scissor.set(0, 0, 4096, 4096); r.setRenderTarget(this.t); };
      const H = q(50); const f = (ax, o, n) => { if (n > o) cl(ax, o + H, n + H); else cl(ax, n - H, o - H); }; f(0, this.c[0], q(x)); f(1, this.c[1], q(z)); }
    this.c = [q(x), q(z)]; U.uTrkC.value.set(x, z);
    if (this.n) { this.g.attributes.position.needsUpdate = true; this.g.setDrawRange(0, this.n * 6); r.autoClear = false; r.render(this.s, this.cam); r.autoClear = true; this.n = 0; }
  }
}
// ---------- avalanche ----------
export class Avalanche {
  constructor(pw) { this.pw = pw; this.on = false; this.f = 0; this.acc = 0; this.k = 0; }
  start(d) { this.on = true; this.f = d; this.k = 0; this.t = 0; }
  // front is U shaped: the flanks run ahead of the centre so they stay in sight
  front(lx) { const a = Math.abs(lx - (this.px || 0)); return this.f + Math.min(92, Math.pow(Math.max(a - 26, 0) / 28, 1.15) * 66); }
  update(dt, pd, px, speed) {
    if (!this.on) return; this.px = lerp(this.px || 0, clamp(px, -55, 55), 1 - Math.exp(-1.6 * dt)); this.t += dt; this.k = Math.min(1, this.k + dt * .5); this.v = speed; this.f += speed * dt; this.acc += dt * 200; const R = Math.random;
    while (this.acc > 1) { this.acc--; const w = 98, lx = (R() + R() - 1) * w * (R() < .5 ? 1 : .8), fd = this.front(lx), back = R() * R() * 34, d = fd - back, x = centerX(d) + lx, z = -d, h = heightAt(x, z), sz = (3.4 + R() * R() * 10) * lerp(.4, 1, this.k); this.pw.emit(x, h + (R() * R() * 9 + back * .42) * this.k + .6, z, (R() - .5) * 9, 2.5 + R() * 7, -speed * (.72 + R() * .5), 2.2 + R() * 2.0, sz * .60, sz * 1.8, 1.25, .42, .4, 2);
      if (R() < .85) { const lx2 = (R() - .5) * 2 * w, d2 = this.front(lx2) + R() * 5, x2 = centerX(d2) + lx2; this.pw.emit(x2, heightAt(x2, -d2) + R() * 2, -d2, (R() - .5) * 8, 3 + R() * 9, -speed * (1 + R() * .5), 1.1 + R(), .08 + R() * .30, .08 + R() * .2, 1, .15, 9.8, 1); } }
  }
  stop() { this.on = false; }
}
