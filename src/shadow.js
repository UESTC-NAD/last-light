import { THREE, U } from './lib.js';
const BIAS = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1);
export class Shadows {
  constructor(r, scene) {
    this.r = r; this.scene = scene; this.c = [[7, 2048, U.uSh0, U.uShM0], [110, 2048, U.uSh1, U.uShM1]].map(([s, n, u, m], i) => {
      const dt = new THREE.DepthTexture(n, n, THREE.UnsignedIntType); dt.minFilter = dt.magFilter = THREE.NearestFilter; const t = new THREE.WebGLRenderTarget(n, n, { depthBuffer: true, depthTexture: dt, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
      const cam = new THREE.OrthographicCamera(-s, s, s, -s, 1, 700); u.value = dt; return { t, cam, m, s, n, i };
    });
  }
  update(focus) {
    if (U.uUnder.value > .98) return; const { r } = this, L = U.uSunDir.value;
    // hide everything that has no depth material, swap the rest
    const act = []; this.scene.traverse(o => { if (!o.isMesh && !o.isPoints && !o.isLine) return; if (o.userData.depth && o.visible) act.push([o, o.material]); else if (o.visible) { act.push([o, null]); o.visible = false; } });
    for (const c of this.c) {
      for (const [o, m] of act) if (m) { o.material = o.userData.depth; if (c.i === 0 && o.userData.far) o.visible = false; }
      const { cam } = c; cam.position.copy(focus); if (c.i) cam.position.add(new THREE.Vector3(0, 0, -55)); const tx = 2 * c.s / c.n;
      cam.position.addScaledVector(L, 350); cam.up.set(0, 1, 0); cam.lookAt(cam.position.clone().sub(L)); cam.updateMatrixWorld();
      const q = cam.position.clone().applyQuaternion(cam.quaternion.clone().invert()); q.x = Math.round(q.x / tx) * tx; q.y = Math.round(q.y / tx) * tx; cam.position.copy(q.applyQuaternion(cam.quaternion)); cam.updateMatrixWorld();
      r.setRenderTarget(c.t); r.clear(); r.render(this.scene, cam); c.m.value.multiplyMatrices(BIAS, cam.projectionMatrix).multiply(cam.matrixWorldInverse);
      for (const [o, m] of act) if (m) o.visible = true;
    }
    for (const [o, m] of act) { if (m) o.material = m; o.visible = true; }
  }
}
