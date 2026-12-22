import { THREE, U, rng, clamp, lerp, damp, sstep } from './lib.js';
import * as W from './world.js'; import { Sky } from './sky.js'; import { Post } from './post.js'; import { Skier } from './skier.js'; import { Shadows } from './shadow.js'; import { Props } from './props.js'; import { Powder, Flakes, Tracks, Avalanche } from './fx.js'; import { Sound } from './audio.js';
const { heightAt, normalAt, centerX, halfWidth, FINISH, DROP, JUMPS } = W; const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), $ = s => document.querySelector(s), R = Math.random, G = 9.81;
const Q = new URLSearchParams(location.search), UP = V(0, 1, 0);
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

let r, scene, cam, sky, ter, back, post, skier, shadows, props, powder, flakes, tracks, ava; const snd = new Sound();
const store = (() => { try { return JSON.parse(localStorage.getItem('lastlight') || '{}'); } catch { return {}; } })(), save = () => { try { localStorage.setItem('lastlight', JSON.stringify(store)); } catch { } };

// ---------------- game state ----------------
const S = { mode: 'load', t: 0, time: 0, score: 0, top: 0, ts: 1, cam: 0, chain: 0, best: 0, airT: 0, gates: 0, fade: 1, fadeT: 1, exp: 1, shake: 0, sect: -1, flash: 0, frost: 0, cine: 0, under: 0 };
const P = { p: V(), v: V(), yaw: 0, lean: 0, steer: 0, ground: true, air: 0, spin: 0, flip: 0, spinV: 0, flipV: 0, grab: 0, grabT: 0, load: 0, comp: 0, brake: 0, tuck: 0, n: V(0, 1, 0), crash: 0, tumble: V(), slip: 0, edge: 0, plant: 0, plantS: 1, vis: 0, q: new THREE.Quaternion(), d: 0, lx: 0, warm: 0, nextGate: 0, quiet: 0, vyLand: 0 };
const SECT = [[0, 'I', 'The Summit', '3,412 m · last sun'], [430, 'II', 'The Shoulder', 'Let it run'], [800, 'III', 'The Drop', 'Commit'], [1440, 'IV', 'Avalanche Face', 'Don’t look back'], [2470, 'V', 'The Tree Line', 'Into the cloud'], [3130, 'VI', 'Lantern Forest', 'Follow the lights'], [4400, 'VII', 'Home', '']];

function reset(d = 6, first = true) {
  const x = centerX(d); P.p.set(x, heightAt(x, -d), -d); P.v.set(0, 0, 0); if (!first) P.v.set(0, 0, -9); Object.assign(P, { yaw: 0, lean: 0, steer: 0, ground: true, air: 0, spin: 0, flip: 0, spinV: 0, flipV: 0, grab: 0, grabT: 0, load: 0, comp: 0, brake: 0, tuck: 0, crash: 0, vis: 0, slip: 0, d }); P.nextGate = props.gates.findIndex(g => g.d > d + 4); if (P.nextGate < 0) P.nextGate = 1e9; P.quiet = 1.2; normalAt(P.p.x, P.p.z, P.n);
  tracks.clearAll(); powder.clear(); camS.init = false;
  if (first) { Object.assign(S, { time: 0, score: 0, top: 0, chain: 0, best: 0, airT: 0, gates: 0, sect: -1, avaDone: false, avaSeen: false, dropSeen: false, tricks: 0, avaTry: 0, avaRun: false, slow: 0, cine: 0 }); for (const g of props.gates) g.done = 0; ava.stop(); }
}

// ---------------- input ----------------
const K = {}, pad = { x: 0, y: 0, a: 0, b: 0 }, touch = { x: 0, y: 0, a: 0, on: false, brake: 0 };
addEventListener('keydown', e => { if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault(); if (e.repeat) return; K[e.code] = 1;
  if (e.code === 'Enter' || e.code === 'Space') { if (S.mode === 'title') start(); else if (S.mode === 'done' && S.doneT > 2.2 && e.code === 'Enter') again(); }
  if (e.code === 'Escape') { if (S.mode === 'photo') photo(false); else togglePause(); } if (e.code === 'KeyR' && ['run', 'pause', 'done'].includes(S.mode)) again(); if (e.code === 'KeyC') { S.cam = (S.cam + 1) % 3; toast(['Chase camera', 'Low camera', 'First person'][S.cam]); } if (e.code === 'KeyM') { snd.mute(!snd.muted); toast(snd.muted ? 'Sound off' : 'Sound on'); } if (e.code === 'KeyF' && ['run', 'pause', 'photo'].includes(S.mode)) photo(S.mode !== 'photo'); if (e.code === 'KeyP' && S.mode === 'photo') snap = true; });
addEventListener('keyup', e => { K[e.code] = 0; }); addEventListener('blur', () => { for (const k in K) K[k] = 0; if (S.mode === 'run' && !Q.has('test')) togglePause(); });
function input() {
  const gp = navigator.getGamepads ? [...navigator.getGamepads()].find(g => g && g.connected) : null; const o = { x: (K.ArrowRight || K.KeyD ? 1 : 0) - (K.ArrowLeft || K.KeyA ? 1 : 0), y: (K.ArrowUp || K.KeyW ? 1 : 0) - (K.ArrowDown || K.KeyS ? 1 : 0), jump: !!K.Space, grab: !!(K.ShiftLeft || K.ShiftRight || K.KeyE), back: !!K.KeyQ };
  if (gp) { const dz = v => Math.abs(v) < .14 ? 0 : v; if (dz(gp.axes[0])) o.x = gp.axes[0]; if (dz(gp.axes[1])) o.y = -gp.axes[1]; if (gp.buttons[7]?.pressed) o.y = 1; if (gp.buttons[6]?.pressed) o.y = -1; o.jump ||= gp.buttons[0]?.pressed; o.grab ||= gp.buttons[2]?.pressed || gp.buttons[5]?.pressed; o.back ||= gp.buttons[3]?.pressed; if (gp.buttons[0]?.pressed && S.mode === 'title') start(); if (gp.buttons[9]?.pressed && !pad.s) S.mode === 'done' ? again() : togglePause(); pad.s = gp.buttons[9]?.pressed; }
  if (touch.on) { if (touch.x) o.x = touch.x; if (touch.y) o.y = touch.y; o.jump ||= !!touch.a; o.grab ||= !!touch.g; } if (window.__bot) Object.assign(o, window.__bot(P, S)); return o;
}

// ---------------- physics ----------------
const t1 = V(), t2 = V(), t3 = V(), nn = V();
function burst(n, sp, up, size, al, side = 0) { for (let i = 0; i < n; i++) { const a = R() * 6.28, k = R() * sp; powder.emit(P.p.x + Math.cos(a) * .4, P.p.y + .1 + R() * .3, P.p.z + Math.sin(a) * .4, P.v.x * .55 + Math.cos(a) * k + side, up * (.3 + R()), P.v.z * .55 + Math.sin(a) * k, .5 + R() * 1.1, size * .35, size * (1 + R() * 1.6), al, 1.9, 3.2, 0); if (i % 2) powder.emit(P.p.x, P.p.y + .1, P.p.z, P.v.x * .7 + Math.cos(a) * k * 1.4, up * (.5 + R() * 1.3), P.v.z * .7 + Math.sin(a) * k * 1.4, .5 + R() * .8, .012 + R() * .03, .01, 1, .3, 9.8, 1); } }
function crash(why) { if (P.crash > 0 || S.mode !== 'run') return; P.crash = .001; P.ground = false; P.tumble.set((R() - .3) * 9 - 5, (R() - .5) * 8, (R() - .5) * 9); P.v.multiplyScalar(why === 'Buried' ? .8 : .45); P.v.y = Math.max(P.v.y, 0) + 3; S.chain = 0; S.shake = 1; S.flash = why === 'Buried' ? .7 : .25; burst(70, 6, 5, .6, .4); snd.crash(); msg(why, 'Back on your feet', 'bad'); air0(); }
function air0() { P.air = 0; P.spin = P.flip = P.spinV = P.flipV = P.grab = P.grabT = 0; $('#air').classList.remove('on'); }
function land(vn) {
  const fe = Math.abs(wrap(P.flip)), se = Math.abs(wrap(P.spin)); const at = P.air; P.ground = true; const hard = clamp(vn / 12, 0, 1);
  if (at > .35 && (fe > 1.15 || se > 1.7)) { crash('Wipeout'); return; } if (vn > 21) { crash('Too hard'); return; }
  P.comp = Math.min(1, P.comp + .25 + hard * .9); S.shake = Math.max(S.shake, hard * .55); if (at > .18) { burst(14 + hard * 60 | 0, 2 + hard * 5, 1 + hard * 4, .5 + hard * .6, .22 + hard * .25); snd.land(hard); }
  if (at > .55) {
    const sp = Math.round(Math.abs(P.spin) / Math.PI) * 180, fl = Math.round(Math.abs(P.flip) / (2 * Math.PI)); const n = []; if (fl) n.push((fl > 1 ? ['', '', 'Double ', 'Triple '][Math.min(fl, 3)] : '') + (P.flip > 0 ? 'Backflip' : 'Frontflip')); if (sp >= 180) n.push(sp + '°'); if (P.grabT > .25) n.push('Mute Grab');
    let pts = Math.round(at * 100) + sp * 1.2 + fl * 550 + Math.round(P.grabT * 260); if (n.length > 1) pts *= 1.5; const clean = fe < .4 && se < .5; if (clean && n.length) { pts *= 1.25; const f = P.v.length(); if (f > 1) P.v.multiplyScalar((f + 2) / f); } pts = Math.round(pts / 10) * 10; if (n.length) S.tricks++; S.score += pts; S.airT = Math.max(S.airT, at); if (n.length || at > 1.2) msg(n.length ? n.join(' · ') : 'Big air', `${clean && n.length ? 'Clean landing · ' : ''}${at.toFixed(1)} s · +${pts.toLocaleString('en-US')}`);
  }
  // landing skis settle back to the travel direction
  P.vis = wrap(P.spin); air0();
}
function step(dt, inp) {
  const spd = P.v.length(); S.time += S.mode === 'run' ? dt : 0; S.top = Math.max(S.top, spd); P.d = -P.p.z; P.lx = P.p.x - centerX(P.d); const hw = halfWidth(P.d); P.quiet = Math.max(0, P.quiet - dt);
  if (P.crash > 0) { P.crash += dt; P.v.y -= G * dt; P.v.multiplyScalar(Math.exp(-1.1 * dt)); P.p.addScaledVector(P.v, dt); const h = heightAt(P.p.x, P.p.z) + .28; if (P.p.y < h) { P.p.y = h; if (P.v.y < -1.5) burst(18, 3, 3, .7, .35); P.v.y = Math.abs(P.v.y) * .3; P.tumble.multiplyScalar(.90); } const w = P.tumble.length(); if (w > .01) P.q.premultiply(new THREE.Quaternion().setFromAxisAngle(P.tumble.clone().divideScalar(w), w * dt)); if (P.crash > 1.5) S.fadeT = 0; if (P.crash > 2.1) { const b = S.avaRun; let d = Math.max(6, P.d - 12); if (b) { d = 1452; } const o = JUMPS.find(j => d > j[0] - 40 && d < j[0] + 40); if (o) d = o[0] - 46; if (d > DROP - 60 && d < 900) d = DROP - 70; for (const g of props.gates) if (g.d > d - 9 && g.d < d + 12) d = g.d - 14; reset(d, false); S.fadeT = 1; if (b) { S.avaTry = Math.min(3, S.avaTry + 1); ava.start(d - 62); } } return; }
  let sx = S.mode === 'run' ? inp.x : 0, sy = S.mode === 'run' ? inp.y : 0;
  if (S.cine > 0) { sx = clamp(-P.lx * .03 - P.steer * .2, -.5, .5); sy = 0; }
  P.steer = damp(P.steer, sx, sx ? 7 : 9, dt);
  if (P.ground) {
    normalAt(P.p.x, P.p.z, nn, .8); P.n.lerp(nn, 1 - Math.exp(-22 * dt)).normalize(); const n = nn;
    const want = P.steer * lerp(1.75, .88, clamp(spd / 34, 0, 1)); P.yaw += want * dt; // yaw: 0 = downhill, + = right
    const vyaw = Math.atan2(P.v.x, -P.v.z); if (!sx && spd > 3) { const cx = (centerX(P.d + 30) - centerX(P.d)) / 30, tgt = Math.atan(cx) * .8 + clamp(-Math.sign(P.lx) * Math.max(Math.abs(P.lx) - hw * .8, 0) * .02, -.6, .6); P.yaw = damp(P.yaw, tgt, .55, dt); } P.yaw = clamp(P.yaw, -1.75, 1.75);
    const f = t1.set(Math.sin(P.yaw), 0, -Math.cos(P.yaw)); f.addScaledVector(n, -f.dot(n)).normalize(); const s = t2.crossVectors(f, n);
    const sep = P.v.dot(n) - G * n.y * dt; P.lift = Math.max(0, (P.lift || 0) * Math.exp(-3.2 * dt) + sep); P.v.addScaledVector(n, -P.v.dot(n)); P.v.x += G * n.y * n.x * dt; P.v.y += G * (n.y * n.y - 1) * dt; P.v.z += G * n.y * n.z * dt;
    let vf = P.v.dot(f), vs = P.v.dot(s); const v0 = Math.hypot(vf, vs); P.tuck = damp(P.tuck, sy > 0 && Math.abs(P.steer) < .75 ? 1 : 0, 6, dt); P.brake = damp(P.brake, sy < 0 ? 1 : 0, 8, dt);
    const gr = lerp(4.4, 2.6, P.brake), nvs = vs * Math.exp(-gr * dt); const lost = Math.sqrt(Math.max(v0 * v0 - nvs * nvs, 0)); vf = lerp(vf, Math.sign(vf || 1) * lost, .82); vs = nvs; P.slip = damp(P.slip, vs, 12, dt);
    const deep = Math.max(Math.abs(P.lx) - hw - 6, 0); const drag = (.045 * G + (lerp(.0044, .0023, P.tuck) + Math.abs(P.steer) * .0011) * v0 * v0 + P.brake * 8.5 + Math.min(deep, 30) * .16) * dt; const k = Math.max(v0 - drag, 0) / Math.max(v0, .001); vf *= k; vs *= k; if (v0 < 5 && S.mode === 'run' && sy >= 0) vf += 3.2 * dt; if (S.mode === 'done') { const b = Math.exp(-1.15 * dt); vf *= b; vs *= b; }
    P.v.copy(f).multiplyScalar(vf).addScaledVector(s, vs);
    const lat = v0 * Math.abs(want); P.edge = damp(P.edge, clamp(lat / 16 + Math.abs(vs) * .16 + P.brake * clamp(v0 / 12, 0, 1), 0, 1.4), 10, dt); P.lean = damp(P.lean, clamp(Math.atan(v0 * want / G) * .82, -1.0, 1.0), 6.5, dt);
    // jump: hold to load, release to pop
    if (inp.jump && S.mode === 'run' && S.cine <= 0) P.load = Math.min(1, P.load + dt * 1.9); let pop = 0; if (!inp.jump && P.load > 0) { pop = 2.7 + P.load * 2.9; P.load = 0; }
    P.p.addScaledVector(P.v, dt); const h = heightAt(P.p.x, P.p.z), gap = P.p.y - G * dt * dt * .5 - h;
    if (pop) { P.v.addScaledVector(n, pop); P.v.y += pop * .15; P.ground = false; P.air = 0; P.p.y = Math.max(P.p.y, h) + .03; snd.whoosh(); }
    else if ((P.lift > 1.5 && v0 > 6) || gap > .12) { P.v.addScaledVector(n, Math.min(P.lift, 5) * .55); P.lift = 0; P.ground = false; P.air = 0; P.p.y = Math.max(P.p.y, h) + .01; } else P.p.y = h;
    // spray
    const sp = Math.hypot(P.v.x, P.v.z); if (sp > 4) { const e = P.edge, sd = Math.sign(P.lean || P.slip) || 1, rate = (sp * .8 + e * e * 520) * dt; for (let i = rate + R() | 0; i > 0; i--) { const u = R(), ft = R() < .7 === sd > 0 ? skier.footL : skier.footR; const b = -.8 + u * 1.3, o = -sd * (1.2 + R() * 5.5) * e; powder.emit(ft.x + f.x * b, P.p.y + .04 + R() * .08, ft.z + f.z * b, P.v.x * .42 + s.x * o + (R() - .5), .35 + e * (1.2 + R() * 3.7), P.v.z * .42 + s.z * o + (R() - .5), .35 + R() * (.45 + e * .75), .05 + e * .06, .22 + R() * .4 + e * .55, .16 + e * .24, 2.3, 3.6, 0); for (let g2 = 0; g2 < 2; g2++) if (R() < e) powder.emit(ft.x, P.p.y + .06, ft.z, P.v.x * .55 + s.x * o * 1.5, 1 + R() * 4.2 * e, P.v.z * .55 + s.z * o * 1.5, .4 + R() * .55, .006 + R() * R() * .030, .006, 1, .4, 9.8, 1); } }
  } else {
    P.air += dt; P.v.y -= G * dt; P.v.multiplyScalar(1 - .0016 * spd * dt); P.p.addScaledVector(P.v, dt); P.edge = damp(P.edge, 0, 8, dt); P.lean = damp(P.lean, 0, 4, dt); P.brake = damp(P.brake, 0, 8, dt); P.load = 0;
    const h = heightAt(P.p.x, P.p.z), alt = P.p.y - h; let tl = 9; { const x = P.p.clone(), v = P.v.clone(); for (let i = 0; i < 40; i++) { v.y -= G * .08; x.addScaledVector(v, .08); if (x.y < heightAt(x.x, x.z)) { tl = i * .08; break; } } } P.tl = tl;
    if (P.air > .12) { const c = P.air > .16 && (alt > .8 || tl > .4); const as = tl < .55; const near = (a, st) => Math.round(a / st) * st; P.spinV = damp(P.spinV, c && !as ? sx * 6.1 : 0, c && sx ? 6 : 3.5, dt); P.flipV = damp(P.flipV, c && !as && !inp.grab ? -sy * 5.4 : 0, c && sy ? 5 : 3.5, dt); P.spin += P.spinV * dt; P.flip += P.flipV * dt;
      if (as || (!sx && !sy)) { const k = as ? 7 : 1.2; if (Math.abs(P.spinV) < 4 || as) P.spin = damp(P.spin, near(P.spin + P.spinV * .1, 2 * Math.PI), k, dt); if (Math.abs(P.flipV) < 4 || as) P.flip = damp(P.flip, near(P.flip + P.flipV * .12, 2 * Math.PI), k, dt); } P.grab = damp(P.grab, inp.grab && P.air > .2 && !as ? 1 : 0, 9, dt); if (P.grab > .6) P.grabT += dt; }
    if (!sx) P.yaw = damp(P.yaw, Math.atan2(P.v.x, -P.v.z), 2, dt); if (P.air > .7) { $('#air').classList.add('on'); $('#air b').textContent = P.air.toFixed(1); }
    if (P.p.y <= h) { P.p.y = h; normalAt(P.p.x, P.p.z, nn, .8); const vn = -P.v.dot(nn); P.v.addScaledVector(nn, vn); P.n.copy(nn); P.lift = 0; land(vn); }
  }
  P.comp = damp(P.comp, 0, 3.6, dt); P.vis = damp(P.vis, 0, 5, dt); if (S.mode !== 'run') return;
  // world interactions
  props.near(P.p.x, P.p.z, c => { const q = Math.hypot(P.p.x - c.x, P.p.z - c.z), dy = P.p.y - heightAt(c.x, c.z); if (q < c.r + .30 && dy < c.h * .85) crash(c.kind === 'tree' ? 'Tree' : c.kind === 'rock' ? 'Rock' : 'Impact'); else if (q < c.r + 1.6 && dy < c.h && spd > 14 && P.ground && !(c.hit > S.t - 5)) { c.hit = S.t; if (c.kind === 'tree' || c.kind === 'rock') P.cc = c; } });
  if (P.cc && P.crash <= 0 && -P.p.z > -P.cc.z + 1.2) { P.cc = null; S.score += 50; msg('Close call', '+50'); snd.whoosh(); } if (P.crash > 0) P.cc = null;
  const g = props.gates[P.nextGate]; if (g && P.d >= g.d) { P.nextGate++; if (g.done) { } else if (Math.abs(P.p.x - g.x) < g.hw + .3) { g.done = 1; S.chain++; S.gates++; S.best = Math.max(S.best, S.chain); const pts = 100 * Math.min(S.chain, 10); S.score += pts; snd.chime(S.chain - 1); chip(`Gate ×${S.chain}`, '+' + pts); } else { if (S.chain > 2) chip('Line broken', ''); S.chain = 0; } }
  if (Math.abs(P.lx) > hw + (P.lx < 0 ? 72 : 95) && P.quiet <= 0) { S.fadeT = 0; P.quiet = 5; msg('Off course', 'Stay with the poles', 'bad'); setTimeout(() => { if (S.mode === 'run') { reset(P.d, false); S.fadeT = 1; } }, 500); }
  if (!S.dropSeen && P.d > DROP + 1 && !P.ground) { S.dropSeen = true; S.slow = 1.25; snd.whoosh(); }
  if (!S.avaDone && !ava.on && P.d > 1452) { ava.start(P.d - (S.avaSeen ? 58 : 80)); S.avaRun = true; if (!S.avaSeen) { S.avaSeen = true; S.cine = 2.6; snd.boom(1); S.shake = 1; } }
  S.avaGap = ava.on ? P.d - ava.f : 999; if (ava.on) { if (S.avaRun && P.d > 2385) { S.avaRun = false; S.avaDone = true; S.score += 1000; msg('Outrun', 'Avalanche survived · +1,000'); } if (S.avaRun && S.avaGap < 3 && P.crash <= 0) crash('Buried'); }
  if (P.d > FINISH && S.mode === 'run') finish();
}
function avaStep(dt) { if (!ava.on) return; const gap = P.d - ava.f, v = Math.max(0, -P.v.z); let s = S.avaRun ? (S.cine > 0 ? 27 : gap > 38 + 13 * Math.sin(S.t * .5) ? v + 8 : gap > 24 ? Math.max(20, v * .98) : Math.max(16 - S.avaTry * 1.5, v * (.93 - S.avaTry * .03))) : Math.max(0, ava.v * (1 - dt * .55) - dt * 2); if (P.crash > 0 && S.avaRun) s = 24; ava.update(dt, P.d, P.lx, s); if (!S.avaRun && s < 1.5) ava.stop(); }

// ---------------- pose ----------------
const root = new THREE.Matrix4(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(); let brth = 0;
function poseSkier(dt, inp) {
  brth += dt; const idle = S.mode === 'title', done = S.mode === 'done' && P.v.length() < 3; const slipYaw = P.brake * .95 * (P.steer >= 0 ? 1 : -1) * clamp(P.v.length() / 7, 0, 1) + clamp(P.slip * -.03, -.35, .35);
  const f = t1.set(Math.sin(P.yaw), 0, -Math.cos(P.yaw)); f.addScaledVector(P.n, -f.dot(P.n)).normalize(); t2.crossVectors(f, P.n); t3.copy(f).negate(); const m = new THREE.Matrix4().makeBasis(t2, P.n, t3); qa.setFromRotationMatrix(m);
  if (P.crash > 0) { root.compose(P.p.clone().add(V(0, -.8, 0).applyQuaternion(P.q)), P.q, V(1, 1, 1)); skier.update(root, { crouch: .7, arms: .9, lean: 0, tuck: 0, split: 1.3, twist: .4, brake: 0, plantL: 0, plantR: 0, grab: 0, plow: .5, pitch: 0, breathe: 0, wave: 0 }, dt, 6); return; }
  if (P.ground || P.air < .05) P.q.copy(qa); else { P.q.slerp(qa, 1 - Math.exp(-3 * dt)); }
  qb.setFromAxisAngle(UP, -(P.ground ? P.vis + slipYaw : P.spin)); const q = P.q.clone().multiply(qb); if (!P.ground) q.multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), P.flip)); const pv = P.ground ? 0 : .85; const pos = P.p.clone().addScaledVector(V(0, 1, 0).applyQuaternion(P.q), pv).add(V(0, -pv, 0).applyQuaternion(q)); if (P.ground) pos.addScaledVector(P.n, .012); root.compose(pos, q, V(1, 1, 1));
  P.plant = Math.max(0, P.plant - dt * 3.2); if (P.ground && Math.sign(P.lean) !== P.plantS && Math.abs(P.lean) > .16) { P.plantS = Math.sign(P.lean); P.plant = 1; }
  const airb = !P.ground && P.air > .1, tl = P.tl || 0, bump = Math.sin(P.d * .55) * .03 * clamp(P.v.length() / 20, 0, 1), rot = Math.abs(P.flipV) + Math.abs(P.spinV) * .7;
  skier.update(root, { crouch: idle || done ? .06 : airb ? clamp(.36 + rot * .09 + P.grab * .4, 0, .95) * (tl < .35 ? .45 : 1) : clamp(.30 + P.tuck * .5 + P.load * .38 + P.comp * .55 + Math.abs(P.lean) * .22 + bump, 0, 1), lean: airb ? 0 : P.lean, twist: airb ? clamp(P.spinV * .05, -.3, .3) : clamp(slipYaw * .75 + P.lean * .32, -.8, .8), tuck: airb ? 0 : P.tuck, arms: airb ? clamp(P.air * 1.6, 0, .85) * (1 - P.grab) : P.comp * .4 + P.brake * .25, grab: airb ? P.grab : 0, brake: P.brake, split: .3 + Math.sin(brth * .8) * .1, pitch: 0, plantL: P.plantS < 0 ? Math.sin(P.plant * 3.14) : 0, plantR: P.plantS > 0 ? Math.sin(P.plant * 3.14) : 0, wave: done ? 1 : 0, breathe: Math.sin(brth * 1.7), plow: idle ? 0 : P.brake * .1 }, dt, 11);
}

// ---------------- camera ----------------
const camS = { pos: V(), look: V(), fov: 62, roll: 0, init: false, orb: { a: .6, e: .12, d: 4.6 } }, shk = V();
function camera(dt, inp) {
  const sp = P.v.length(), k = clamp(sp / 36, 0, 1.15); const tgt = V(), look = V(); let fov = 58 + k * 23, kp = 9, roll = 0; const T = S.t;
  const gnd = (v, m) => { const h = heightAt(v.x, v.z) + m; if (v.y < h) v.y = h; };
  if (S.mode === 'title') { const a = .52 + Math.sin(T * .07) * .30, d = 5.4 + Math.sin(T * .05) * .7; tgt.set(P.p.x + Math.sin(a) * d, P.p.y + 1.25 + Math.sin(T * .09) * .25, P.p.z + Math.cos(a) * d); look.set(P.p.x - 1.35, P.p.y + 1.38, P.p.z - 4); fov = 46; gnd(tgt, .5); kp = 30; }
  else if (S.mode === 'photo') { const o = camS.orb; tgt.set(P.p.x + Math.sin(o.a) * Math.cos(o.e) * o.d, P.p.y + .9 + Math.sin(o.e) * o.d, P.p.z + Math.cos(o.a) * Math.cos(o.e) * o.d); look.set(P.p.x, P.p.y + .95, P.p.z); gnd(tgt, .25); fov = 48; kp = 99; }
  else if (S.mode === 'done') { const a = 2.5 + S.doneT * .10, d = 6.5 + Math.min(S.doneT, 6) * .25; tgt.set(P.p.x + Math.sin(a) * d, P.p.y + 1.7, P.p.z + Math.cos(a) * d); look.set(P.p.x, P.p.y + 1.6, P.p.z); gnd(tgt, .6); fov = 52; kp = 1.6; }
  else {
    const vh = Math.hypot(P.v.x, P.v.z), dx = vh > 1.5 ? P.v.x / vh : Math.sin(P.yaw), dz = vh > 1.5 ? P.v.z / vh : -Math.cos(P.yaw); camS.dx = camS.init ? damp(camS.dx, dx, 5, dt) : dx; camS.dz = camS.init ? damp(camS.dz, dz, 5, dt) : dz; const L = Math.hypot(camS.dx, camS.dz), ux = camS.dx / L, uz = camS.dz / L; const slope = clamp(P.v.y / Math.max(sp, 4), -.75, .4); const low = S.cam === 1; let D = (low ? 3.7 : 4.9) + k * 1.0, H = low ? .95 : 1.85; if (!P.ground) { const a = clamp(P.air, 0, 1.4); D += a * 1.3; H += a * .25; fov += a * 3; }
    if (S.cine > 0 || inp.back) { const c = S.cine > 0 ? sstep(0, .35, 2.6 - S.cine) * sstep(0, .55, S.cine) : 1; if (c > .5 || inp.back) { tgt.set(P.p.x + ux * 6.8 - uz * 1.9, P.p.y + 1.15, P.p.z + uz * 6.8 + ux * 1.9); look.set(P.p.x - ux * 14, P.p.y + 5.2, P.p.z - uz * 14); fov = 66; gnd(tgt, .6); if (!camS.rev) { camS.rev = true; camS.pos.copy(tgt); camS.look.copy(look); } kp = 16; } }
    if (!(S.cine > .3 || inp.back)) { if (camS.rev) { camS.rev = false; camS.init = false; }
      if (S.cam === 2 && P.crash <= 0) { tgt.copy(skier.headWorld).add(V(ux * .16, .04, uz * .16)); look.copy(tgt).add(V(ux * 10, slope * 9 - .6, uz * 10)); fov += 8; roll = -P.lean * .32; kp = 60; }
      else { tgt.set(P.p.x - ux * D, P.p.y + H - slope * D * .72, P.p.z - uz * D); look.set(P.p.x + ux * 5.5, P.p.y + 1.15 + slope * 4.2, P.p.z + uz * 5.5); roll = -P.lean * .13; gnd(tgt, .75); } }
  }
  if (!camS.init) { camS.pos.copy(tgt); camS.look.copy(look); camS.init = true; camS.fov = fov; } else { const v = S.mode === 'run' && P.crash <= 0 ? P.v : null; if (v) { camS.pos.addScaledVector(v, dt); camS.look.addScaledVector(v, dt); } camS.pos.lerp(tgt, 1 - Math.exp(-kp * dt)); camS.look.lerp(look, 1 - Math.exp(-(kp + 3) * dt)); }
  gnd(camS.pos, .35); camS.fov = damp(camS.fov, fov, 4, dt); camS.roll = damp(camS.roll, roll, 6, dt); S.shake = damp(S.shake, 0, 3, dt); const ru = ava.on ? clamp(1 - (S.avaGap - 8) / 70, 0, 1) * .5 : 0; const sh = S.mode === 'run' ? S.shake * .16 + k * k * .012 + ru * .045 : 0; shk.set(Math.sin(T * 47) + Math.sin(T * 31), Math.sin(T * 53) + Math.sin(T * 37 + 2), 0).multiplyScalar(sh * .5);
  cam.position.copy(camS.pos).add(shk); cam.up.set(0, 1, 0); cam.lookAt(camS.look.x + shk.y, camS.look.y + shk.x, camS.look.z); cam.rotateZ(camS.roll + shk.x * .12); cam.fov = cam.aspect < 1 ? Math.min(camS.fov * 1.35, 100) : camS.fov; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); if (S.cam === 2 && S.mode === 'run' && P.crash <= 0 && !camS.rev) for (const i of [0, 1, 2]) skier.mats[i].makeScale(0, 0, 0);
}

// ---------------- UI ----------------
let mT, cT; function msg(a, b, c = '') { const e = $('#msg'); e.className = 'l ' + c; e.innerHTML = `<b>${a}</b><i>${b}</i>`; void e.offsetWidth; e.classList.add('on'); clearTimeout(mT); mT = setTimeout(() => e.classList.remove('on'), 1700); }
function chip(a, b) { const e = $('#chip'); e.innerHTML = `${a}<em>${b}</em>`; e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); clearTimeout(cT); cT = setTimeout(() => e.classList.remove('on'), 1100); } const toast = t => chip(t, '');
const fmt = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`; const txt = (s, v) => { const e = $(s); if (e._v !== v) { e._v = v; e.textContent = v; } };
let sT; function section(s) { const e = $('#sect'); e.innerHTML = `<small>${s[1]}</small><b>${s[2]}</b><i>${s[3]}</i>`; e.classList.add('on'); clearTimeout(sT); sT = setTimeout(() => e.classList.remove('on'), 3200); }
function hud() { txt('#spd', String(Math.round(P.v.length() * 3.6))); txt('#time', fmt(S.time)); txt('#score', S.score.toLocaleString('en-US')); txt('#alt', Math.round(1190 + P.p.y * (3412 - 1190) / heightAt(0, 0)).toLocaleString('en-US') + ' m'); $('#prog i').style.height = clamp(P.d / FINISH, 0, 1) * 100 + '%'; let i = 0; SECT.forEach((s, k) => { if (P.d >= s[0]) i = k; }); if (i > S.sect && S.mode === 'run') { S.sect = i; section(SECT[i]); } $('#dang').style.opacity = ava.on && S.avaRun ? clamp(1.15 - S.avaGap / 60, 0, 1) : 0; txt('#gap', ava.on && S.avaRun ? Math.max(0, Math.round(S.avaGap)) + ' m' : ''); $('#load i').style.width = P.load * 100 + '%'; $('#load').style.opacity = P.load > .02 ? 1 : 0; }
function start() { snd.init(); reset(6, true); S.mode = 'run'; document.body.className = 'run'; P.v.set(0, 0, -5); camS.dx = 0; camS.dz = -1; hint(true); }
function hint(on) { const h = $('#hint'); h.classList.toggle('on', on); if (on) setTimeout(() => h.classList.remove('on'), 9000); }
function again() { S.fade = 0; S.fadeT = 1; snd.init(); reset(6, true); S.mode = 'run'; document.body.className = 'run'; P.v.set(0, 0, -5); }
function togglePause() { if (S.mode === 'run') { S.mode = 'pause'; document.body.className = 'pause'; if (snd.on) snd.c.suspend(); } else if (S.mode === 'pause') { S.mode = 'run'; document.body.className = 'run'; if (snd.on) snd.c.resume(); } }
let pFrom = 'run'; function photo(on) { if (on) { pFrom = S.mode; S.mode = 'photo'; document.body.className = 'photo'; camS.orb = { a: .7, e: .10, d: 4.4 }; if (snd.on) snd.c.suspend(); } else { S.mode = 'pause'; document.body.className = 'pause'; camS.init = false; } } let snap = false;
function finish() {
  S.mode = 'done'; S.doneT = 0; document.body.className = 'done'; const bonus = Math.max(0, Math.round((215 - S.time) * 40)); S.score += bonus; const pb = !store.score || S.score > store.score, tb = !store.time || S.time < store.time; if (pb) store.score = S.score; if (tb) store.time = S.time; save(); const rk = S.score > 32000 ? ['Legend', 'S'] : S.score > 22000 ? ['Alpine Guide', 'A'] : S.score > 14000 ? ['Freerider', 'B'] : S.score > 7000 ? ['Local', 'C'] : ['Made it home', 'D'];
  $('#rank').textContent = rk[1]; $('#rname').textContent = rk[0]; $('#fin').textContent = S.score.toLocaleString('en-US'); $('#stats').innerHTML = [['Time', fmt(S.time) + (tb ? ' ★' : '')], ['Top speed', Math.round(S.top * 3.6) + ' km/h'], ['Gates', `${S.gates} / ${props.gates.length}`], ['Best line', '×' + S.best], ['Longest air', S.airT.toFixed(1) + ' s'], ['Tricks', S.tricks]].map(a => `<div><span>${a[0]}</span><b>${a[1]}</b></div>`).join(''); $('#pb').textContent = pb ? 'New personal best' : `Best ${store.score.toLocaleString('en-US')}`; [0, 2, 4, 5, 7].forEach((n, i) => setTimeout(() => snd.chime(n), i * 160)); S.fw = 0;
}

// ---------------- ambience ----------------
let amb = 0, smk = 0;
function ambience(dt) {
  const u = U.uUnder.value; amb += dt * (1 - u) * 9; while (amb > 1) { amb--; const d = P.d - 6 + R() * 75, x = P.p.x + (R() - .5) * 70, z = -d; powder.emit(x, heightAt(x, z) + .15, z, 5 + R() * 5, .25, -3 + R() * 2, 1.6 + R() * 1.8, .5, 1.8 + R() * 2.4, .055, .05, 0, 0); }
  if (P.d > 4050) { smk += dt * 14; while (smk > 1) { smk--; const c = props.chim[R() * props.chim.length | 0]; powder.emit(c.x, c.y, c.z, .5, 1.5, .2, 6.5, .4, 2.6 + R() * 1.4, .13, .1, 0, 0); } }
  if (S.mode === 'done' && S.doneT < 14) { S.fw -= dt; if (S.fw <= 0) { S.fw = .38; const sd = R() < .5 ? -1 : 1, x = centerX(FINISH) + sd * 10; for (let i = 0; i < 14; i++) powder.emit(x, heightAt(x, -FINISH) + 7, -FINISH, (R() - .5) * 5 - sd * 1, 3 + R() * 5, (R() - .5) * 5, 2 + R(), .02 + R() * .03, .02, 1, .8, 2.4, 1); } }
}

// ---------------- frame ----------------
let last = 0, q = 1, ema = 16, tick = 0, cv = V(), cp = V();
function resize() { const w = innerWidth, h = innerHeight, d = Math.min(devicePixelRatio || 1, 2); r.setSize(w, h, false); const mx = Math.min(1, Math.sqrt(3.2e6 / (w * d * h * d))), sc = d * mx * q; const W2 = Math.max(320, Math.round(w * sc / 2) * 2), H2 = Math.max(200, Math.round(h * sc / 2) * 2); r.setSize(W2, H2, false); r.domElement.style.width = w + 'px'; r.domElement.style.height = h + 'px'; post.size(W2, H2); cam.aspect = w / h; }
function sim(dt) {
  const inp = input(); let ts = 1; if (S.slow > 0) { S.slow -= dt; ts = .42; } if (S.cine > 0) { S.cine -= dt; ts = .55; } if (P.crash > 0) ts = .7; S.ts = damp(S.ts, ts, 7, dt); const frozen = S.mode === 'pause' || S.mode === 'photo'; const sdt = frozen ? 0 : dt * S.ts; S.t += dt; if (!frozen) U.uTime.value += sdt;
  if (S.mode === 'run' || S.mode === 'done') { if (S.mode === 'done') S.doneT += dt; const n = Math.max(1, Math.ceil(sdt / (1 / 120))); for (let i = 0; i < n; i++) step(sdt / n, inp); avaStep(sdt); }
  if (!frozen) { poseSkier(sdt, inp); ambience(sdt); }
  // tracks
  if (P.ground && P.crash <= 0 && !frozen) { const w = .062 + Math.abs(P.slip) * .012 + P.brake * .28, dp = .62 + P.edge * .35; tracks.mark(0, skier.footL.x, skier.footL.z, w * 2, dp); tracks.mark(1, skier.footR.x, skier.footR.z, w * 2, dp); if (P.plant > .35 && P.plant < .5) { const pl = P.plantS < 0 ? skier.poleL : skier.poleR; tracks.seg(pl.x, pl.z, pl.x + .05, pl.z + .05, .08, .8); } } else { tracks.lift(0); tracks.lift(1); }
  camera(frozen && S.mode === 'pause' ? 0 : dt, inp); if (dt > 0) { cv.copy(cam.position).sub(cp).divideScalar(dt); if (cv.length() > 90) cv.set(0, 0, 0); } cp.copy(cam.position);
  const c = U.uCloud.value, un = 1 - clamp((cam.position.y - c.x - 8) / (c.y - 13 - c.x), 0, 1); U.uUnder.value = un; U.uCam.value.copy(cam.position); sky.update(); powder.update(sdt, cam.position); if (!frozen) flakes.update(sdt, cv.clone().multiplyScalar(S.mode === 'title' ? 0 : 1)); else flakes.vel.value.multiplyScalar(0);
  const inC = clamp(1 - Math.abs(cam.position.y - (c.x + c.y) / 2) / 48, 0, 1); S.frost = damp(S.frost, Math.max(inC * .75, P.crash > 0 ? .9 : 0), 2.4, dt);
  U.uHead.value = sstep(.25, .9, un); U.uHeadPos.value.copy(skier.headWorld); const vh = P.v.length(); U.uHeadDir.value.set(vh > 2 ? P.v.x / vh : Math.sin(P.yaw), (vh > 2 ? P.v.y / vh : 0) - .10, vh > 2 ? P.v.z / vh : -Math.cos(P.yaw)).normalize(); if (S.mode === 'done' && vh < 4) U.uHead.value *= .15;
  S.fade = damp(S.fade, S.fadeT, S.fadeT ? 3.5 : 7, dt); S.flash = damp(S.flash, 0, 4, dt); S.exp = damp(S.exp, lerp(.86, 2.35, sstep(0, 1, un)), 2.2, dt); const pu = post.u; pu.uExp.value = S.exp; pu.uFade.value = S.fade; pu.uFlash.value = S.flash; pu.uFrost.value = S.frost; pu.uBlur.value = frozen ? .0 : clamp(.42 / Math.max(dt * 60, .5), .15, .6); pu.uDes.value = P.crash > 0 ? .4 : un * .34;
  const ru = ava.on ? clamp(1 - (P.d - ava.f - 5) / 110, 0, 1) : 0; snd.frame({ speed: P.v.length() * (S.mode === 'title' ? 0 : 1), air: !P.ground, edge: P.edge, rumble: ru, under: un, mood: ava.on && S.avaRun ? 1 : un > .6 ? 2 : 0 }); hud();
}
function draw() { ter.update(cam.position.x, cam.position.z); back.visible = U.uUnder.value < .995; props.update(cam.position, cam.getWorldDirection(t1)); tracks.update(P.p.x, P.p.z); shadows.update(V(P.p.x, P.p.y + 1, P.p.z)); post.render(scene, cam); if (snap) { snap = false; r.domElement.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'last-light.png'; a.click(); }); } }
function loop(now) { requestAnimationFrame(loop); const raw = now - last; last = now; if (raw > 400) return; const dt = clamp(raw / 1000, .001, .05); sim(dt); draw(); ema = lerp(ema, raw, .04); if (++tick > 90) { if (ema > 20.5 && q > .5) { q = Math.max(.5, q * .88); tick = 0; resize(); } else if (ema < 17.3 && q < 1 && tick > 600) { q = Math.min(1, q * 1.08); tick = 0; resize(); } } }

async function boot() {
  const bar = (p, t) => { $('#bar i').style.width = p + '%'; $('#ltxt').textContent = t; return new Promise(f => setTimeout(f, 16)); };
  r = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', alpha: false }); r.outputColorSpace = THREE.LinearSRGBColorSpace; r.debug.checkShaderErrors = Q.has('test'); r.domElement.id = 'gl'; document.body.prepend(r.domElement); scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, .35, 45000); scene.matrixWorldAutoUpdate = true;
  await bar(12, 'Raising the mountain'); const tbl = W.buildTables(); W.bakeNoise(r); W.bakeTerrain(r, tbl); await bar(34, 'Setting the sun'); sky = new Sky(r, scene); ter = W.makeTerrain(scene); back = W.makeBackdrop(r, scene); await bar(52, 'Planting the forest'); props = new Props(r, scene); await bar(70, 'Waxing the skis'); skier = new Skier(scene); powder = new Powder(scene); flakes = new Flakes(scene); tracks = new Tracks(r); ava = new Avalanche(powder); shadows = new Shadows(r, scene); post = new Post(r); resize(); addEventListener('resize', resize);
  await bar(86, 'Waiting for the light'); reset(6, true); S.mode = 'title'; for (let i = 0; i < 3; i++) sim(.016); draw(); await bar(100, ''); document.body.className = 'title'; if (store.score) $('#tbest').textContent = `Best ${store.score.toLocaleString('en-US')}  ·  ${fmt(store.time)}`;
  $('#go').onclick = start; $('#res').onclick = togglePause; $('#rs').onclick = again; $('#ag').onclick = again; $('#ph').onclick = () => photo(true);
  let drag = null; addEventListener('pointerdown', e => { if (S.mode === 'photo') drag = [e.clientX, e.clientY]; }); addEventListener('pointermove', e => { if (drag && S.mode === 'photo') { camS.orb.a -= (e.clientX - drag[0]) * .006; camS.orb.e = clamp(camS.orb.e + (e.clientY - drag[1]) * .004, -.1, 1.3); drag = [e.clientX, e.clientY]; } }); addEventListener('pointerup', () => drag = null); addEventListener('wheel', e => { if (S.mode === 'photo') camS.orb.d = clamp(camS.orb.d * Math.exp(e.deltaY * .001), 1.6, 40); }, { passive: true });
  if (matchMedia('(pointer:coarse)').matches) { touch.on = true; document.documentElement.classList.add('touch'); const st = $('#stick'); let o = null; st.addEventListener('pointerdown', e => { o = [e.clientX, e.clientY]; st.setPointerCapture(e.pointerId); }); st.addEventListener('pointermove', e => { if (o) { touch.x = clamp((e.clientX - o[0]) / 55, -1, 1); const y = -(e.clientY - o[1]) / 60; touch.y = Math.abs(y) > .5 ? Math.sign(y) : 0; } }); const up = () => { o = null; touch.x = touch.y = 0; }; st.addEventListener('pointerup', up); st.addEventListener('pointercancel', up); for (const [i, k] of [['#tj', 'a'], ['#tg', 'g']]) { $(i).addEventListener('pointerdown', () => touch[k] = 1); $(i).addEventListener('pointerup', () => touch[k] = 0); $(i).addEventListener('pointercancel', () => touch[k] = 0); } }
  window.game = { S, P, props, ava, sim, draw, reset, start, camS, U, W, post, powder, cam, tele(d) { ava.stop(); S.avaRun = false; S.fade = S.fadeT = 1; S.cine = S.slow = 0; reset(d, false); S.mode = 'run'; document.body.className = 'run'; P.v.set(0, 0, -20); S.dropSeen = true; if (d > 1500) S.avaDone = true; }, photo, get q() { return q; }, get ema() { return ema; } }; window.ready = true; if (!Q.has('manual')) requestAnimationFrame(t => { last = t; loop(t); });
}
boot().catch(e => { console.error(e); $('#ltxt').textContent = 'This browser could not start WebGL 2 — try Chrome on a desktop.'; });
