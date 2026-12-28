// Four rotors, each heard from where it really is. All made from tones and noise.
import { ROTORS } from './physics.js';
export function makeAudio() {
  let ac, out, rot = [], noiseBuf, on = false;
  const noise = () => { const s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true; return s; };
  function start() {
    if (on) { ac.resume(); return; } const C = window.AudioContext || window.webkitAudioContext; if (!C) return; ac = new C(); on = true; ac.resume();
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const comp = ac.createDynamicsCompressor(); out = ac.createGain(); out.gain.value = .75; out.connect(comp); comp.connect(ac.destination);
    rot = ROTORS.map(([x, y, z], i) => { const g = ac.createGain(), lp = ac.createBiquadFilter(), pan = ac.createPanner(); g.gain.value = 0; lp.type = 'lowpass'; lp.frequency.value = 500; pan.panningModel = 'HRTF'; pan.refDistance = 1.3; pan.rolloffFactor = .8; pan.positionX.value = x; pan.positionY.value = y - 1; pan.positionZ.value = z;
      const osc = [['sawtooth', 1, .30], ['square', .5, .16], ['sawtooth', 2.01, .10], ['triangle', 3.02, .10]].map(([type, m, v]) => { const o = ac.createOscillator(), a = ac.createGain(); o.type = type; o.frequency.value = 40 * m; a.gain.value = v; o.connect(a); a.connect(lp); o.start(ac.currentTime + i * .013); return { o, m }; });
      const n = noise(), bp = ac.createBiquadFilter(), ng = ac.createGain(), chop = ac.createOscillator(), cg = ac.createGain(); bp.type = 'bandpass'; bp.Q.value = .8; ng.gain.value = .35; cg.gain.value = .22; chop.frequency.value = 40; chop.connect(cg); cg.connect(ng.gain); n.connect(bp); bp.connect(ng); ng.connect(g); n.start(); chop.start();
      lp.connect(g); g.connect(pan); pan.connect(out); return { g, lp, osc, bp, chop }; });
  }
  const hush = v => { if (on) out.gain.setTargetAtTime(v ? 0 : .75, ac.currentTime, .06); };
  function update(b, t) { if (!on) return; const now = ac.currentTime; rot.forEach((r, i) => { const s = b.spin[i], bad = 1 - b.health[i], f = (26 + 92 * s) * (1 + i * .011) * (1 + (bad > 0 && bad < 1 ? .05 * Math.sin(t * 21 + i) : 0)); for (const { o, m } of r.osc) o.frequency.setTargetAtTime(f * m, now, .04); r.chop.frequency.setTargetAtTime(f, now, .04); r.bp.frequency.setTargetAtTime(300 + 1500 * s, now, .05); r.lp.frequency.setTargetAtTime(170 + 1250 * s * s + (b.boost ? 700 : 0), now, .06); r.g.gain.setTargetAtTime(s < .02 ? 0 : (.05 + .26 * s * s) * (1 + (bad > 0 && bad < 1 ? .5 * Math.sin(t * 29) : 0)), now, .04); }); }
  function hit(v) { if (!on) return; const now = ac.currentTime, k = Math.min(1, v / 16), n = noise(), f = ac.createBiquadFilter(), g = ac.createGain(); f.type = 'lowpass'; f.frequency.setValueAtTime(500 + 3200 * k, now); f.frequency.exponentialRampToValueAtTime(90, now + .4); g.gain.setValueAtTime(.12 + .9 * k, now); g.gain.exponentialRampToValueAtTime(.001, now + .16 + .5 * k); n.connect(f); f.connect(g); g.connect(out); n.start(now, Math.random()); n.stop(now + .8);
    if (v > 6) for (const q of [417, 733, 1190, 1873]) { const o = ac.createOscillator(), a = ac.createGain(); o.type = 'triangle'; o.frequency.value = q * (.9 + Math.random() * .2); a.gain.setValueAtTime(.09 * k, now); a.gain.exponentialRampToValueAtTime(.0008, now + .5 + Math.random() * .5); o.connect(a); a.connect(out); o.start(); o.stop(now + 1.2); } }
  function chime(notes) { if (!on) return; notes.forEach((q, i) => { const t = ac.currentTime + i * .11, o = ac.createOscillator(), a = ac.createGain(); o.type = 'triangle'; o.frequency.value = q; a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(.22, t + .01); a.gain.exponentialRampToValueAtTime(.001, t + .5); o.connect(a); a.connect(out); o.start(t); o.stop(t + .6); }); }
  return { start, update, hit, chime, hush };
}
