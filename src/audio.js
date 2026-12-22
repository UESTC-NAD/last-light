import { clamp, lerp } from './lib.js';
// Everything is synthesised: wind, edges on snow, avalanche rumble, score.
export class Sound {
  constructor() { this.on = false; this.muted = false; }
  init() {
    if (this.on) { this.c.resume(); return; } const c = this.c = new (window.AudioContext || window.webkitAudioContext)(); this.on = true;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : .9; this.master.connect(comp); comp.connect(c.destination);
    const n = c.sampleRate * 4, b = c.createBuffer(2, n, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let l = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; l = l * .98 + w * .02; d[i] = w * .55 + l * 3; } } this.nb = b;
    const ir = c.createBuffer(2, c.sampleRate * 4.5, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2.6); } this.rev = c.createConvolver(); this.rev.buffer = ir; const rg = c.createGain(); rg.gain.value = .34; this.rev.connect(rg); rg.connect(this.master);
    const loop = (type, f, q, rate = 1) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = rate; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(this.master); s.start(0, Math.random() * 3); return { fl, g, s }; };
    this.wind = loop('bandpass', 500, .7); this.wind2 = loop('bandpass', 1500, 4, .8); this.edge = loop('bandpass', 3200, .8); this.glide = loop('lowpass', 700, .4, .9); this.rum = loop('lowpass', 85, .9, .5); this.rum2 = loop('bandpass', 240, .5, .6);
    this.mus = c.createGain(); this.mus.gain.value = .55; this.mus.connect(this.master); this.mus.connect(this.rev); this.next = c.currentTime + .2; this.step = 0; this.mood = 0;
  }
  mute(m) { this.muted = m; if (this.on) this.master.gain.setTargetAtTime(m ? 0 : .9, this.c.currentTime, .05); }
  set(p, v, t = .08) { p.setTargetAtTime(v, this.c.currentTime, t); }
  frame(o) {
    if (!this.on || this.c.state !== 'running') return; const s = clamp(o.speed / 40, 0, 1.2);
    this.set(this.wind.g.gain, (.018 + s * s * .30) * (o.air ? 1.25 : 1) * lerp(1, .7, o.under)); this.set(this.wind.fl.frequency, 320 + s * 900 + (o.air ? 250 : 0)); this.set(this.wind2.g.gain, s * s * .05); this.set(this.wind2.fl.frequency, 900 + s * 1500 + Math.sin(this.c.currentTime * .7) * 260);
    this.set(this.edge.g.gain, o.air ? 0 : clamp(o.edge, 0, 1.3) * .17 * clamp(o.speed / 12, 0, 1), .04); this.set(this.edge.fl.frequency, 2300 + o.edge * 1600); this.set(this.glide.g.gain, o.air ? 0 : clamp(s * .26, 0, .22), .04);
    this.set(this.rum.g.gain, o.rumble * 1.5, .2); this.set(this.rum2.g.gain, o.rumble * .20, .2); this.mood = o.mood; this.score();
  }
  tone(f, t, dur, vol, type = 'sine', at = .01, cut = 3000, det = 0) { const c = this.c, o = c.createOscillator(), g = c.createGain(), l = c.createBiquadFilter(); o.type = type; o.frequency.value = f; o.detune.value = det; l.type = 'lowpass'; l.frequency.value = cut; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + at); g.gain.exponentialRampToValueAtTime(.0001, t + dur); o.connect(l); l.connect(g); g.connect(this.mus); o.start(t); o.stop(t + dur + .05); }
  score() {
    const c = this.c; while (this.next < c.currentTime + .35) {
      const t = this.next, m = this.mood, i = this.step++, H = n => 440 * Math.pow(2, (n - 69) / 12);
      // moods: 0 dusk / 1 avalanche / 2 lantern forest
      const CH = m === 1 ? [[38, 45, 50, 53], [36, 43, 48, 51], [34, 41, 46, 53], [33, 40, 45, 49]] : m === 2 ? [[41, 48, 57, 64], [36, 48, 55, 64], [38, 50, 57, 65], [34, 46, 53, 62]] : [[38, 50, 57, 64], [34, 46, 57, 62], [41, 48, 57, 64], [36, 48, 55, 62]];
      const spb = m === 1 ? .23 : .42, ch = CH[(i >> 4) & 3], pos = i & 15; this.next += spb;
      if (pos === 0) for (const n of ch) for (const d of [-7, 6]) this.tone(H(n), t, spb * 19, .034, 'sawtooth', spb * 4, m === 1 ? 900 : 620, d);
      if (m === 1) { if (pos % 4 === 0) { const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(115, t); o.frequency.exponentialRampToValueAtTime(38, t + .16); g.gain.setValueAtTime(.5, t); g.gain.exponentialRampToValueAtTime(.001, t + .34); o.connect(g); g.connect(this.mus); o.start(t); o.stop(t + .4); } this.tone(H(ch[[0, 2, 1, 3][i & 3]] + 12), t, .22, .045, 'sawtooth', .005, 1300 + 500 * Math.sin(i * .2)); }
      else { const pat = [0, -1, 2, -1, 3, -1, 1, 2, -1, 3, -1, 2, -1, 1, -1, -1][pos]; if (pat >= 0) { const f = H(ch[pat] + 12 + (pos === 9 || (i % 48) === 6 ? 12 : 0)); this.tone(f, t, 2.6, .085, 'triangle', .006, 2400); this.tone(f * 2, t, 1.4, .022, 'sine', .004, 5000); if (m === 2) this.tone(f * 3.01, t, .9, .012, 'sine', .002, 8000); } }
    }
  }
  burst(f, vol, dur, type = 'lowpass') { if (!this.on) return; const c = this.c, s = c.createBufferSource(), l = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime; s.buffer = this.nb; l.type = type; l.frequency.setValueAtTime(f, t); l.frequency.exponentialRampToValueAtTime(f * .3, t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); s.connect(l); l.connect(g); g.connect(this.master); s.start(t, Math.random() * 3, dur + .1); }
  land(k) { this.burst(420, .25 + k * .7, .35); this.burst(2600, .08 + k * .15, .28, 'highpass'); }
  crash() { this.burst(300, 1.2, .8); this.burst(1800, .4, .5); }
  chime(n = 0) { if (!this.on) return; const t = this.c.currentTime, H = [587.3, 659.3, 740, 880, 987.8, 1174.7, 1318.5, 1480, 1760]; const f = H[Math.min(n, 8)]; this.tone(f, t, 1.3, .16, 'sine', .004, 9000); this.tone(f * 1.5, t + .06, 1.3, .09, 'sine', .004, 9000); }
  boom(v = 1) { this.burst(150, 1.3 * v, 2.6); this.burst(700, .22 * v, 1.1); }
  whoosh() { this.burst(900, .22, .5, 'bandpass'); }
}
