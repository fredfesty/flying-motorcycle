// Full laps flown only by moving a pretend handlebar: slow reactions, shaky hands.
import assert from 'node:assert/strict';
import { makeBike, step } from '../src/physics.js';
import { autopilot } from '../src/autopilot.js';
import { makeLaps, updateLaps, clock } from '../src/laps.js';
import { makeBars, calibrate, readBars, FEEL } from '../src/bars.js';
import { tbar } from './tbar.mjs';
import { clamp } from '../src/world.js';
let bad = 0; const FPS = 72;
const invert = v => { const a = Math.min(1, Math.abs(v)); if (a < .001) return 0; const t = (-.62 + Math.sqrt(.62 * .62 + 4 * .38 * a)) / .76; return Math.sign(v) * (FEEL.dead + t * (1 - FEEL.dead)); };
function ride(name, { delay, shake, skill, cruise, speed = 9, face = 0, alt = 13, must = true }) {
  let sd = 11; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647, jitter = () => (rnd() + rnd() + rnd() - 1.5) * shake;
  const b = makeBike(), l = makeLaps(), bars = makeBars(); updateLaps(l, b, 0); assert(calibrate(bars, ...tbar({ face, jitter })));
  const q = [], h = { push: 0, lean: 0, twist: 0 }; let t = 0, hits = 0, bent = 0, top = 0;
  while (l.count < 1 && t < 500) {
    const w = autopilot(b, { skill, cruise, alt }); q.push(w); const o = q.length > delay * FPS ? q.shift() : { pitch: 0, roll: 0, twist: .5 };
    const k = 1 - Math.exp(-speed / FPS), sway = invert(o.roll) * FEEL.sway / 1.09;
    h.push += (invert(o.pitch) * FEEL.reach - h.push) * k; h.lean += (sway - h.lean) * k; h.twist += (clamp(o.twist, .02, .98) * FEEL.turn - Math.asin(clamp(h.push / .9, -.5, .5)) * .5 + Math.asin(h.push / .95) - h.twist) * k;
    const r = readBars(bars, ...tbar({ ...h, face, jitter }));
    for (let i = 0; i < 2; i++) step(b, { ...r, boost: false }, .5 / FPS); updateLaps(l, b, 1 / FPS); t += 1 / FPS; top = Math.max(top, b.speed);
    for (const e of b.events.splice(0)) { if (e.type === 'bump') hits++; if (e.type === 'bent' || e.type === 'dead') bent++; }
  }
  const ok = l.count === 1 && (!must || !bent); if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'BAD'} ${name}: ${l.count ? clock(l.last) : 'no lap'}, top ${(top * 3.6).toFixed(0)} km/h, ${hits} bumps, ${bent} damaging hits`);
}
ride('calm rider, steady hands', { delay: .1, shake: 0, skill: .55, cruise: 22 });
ride('beginner, slow reactions, shaky hands', { delay: .3, shake: 2, skill: .4, cruise: 16, speed: 6 });
ride('good rider', { delay: .15, shake: 1, skill: .85, cruise: 30 });
ride('sitting sideways in the room', { delay: .15, shake: 1, skill: .6, cruise: 24, face: 1.9 });
ride('fast rider', { delay: .15, shake: 1, skill: 1.1, cruise: 38, must: false });
ride('very slow reactions', { delay: .45, shake: 2, skill: .35, cruise: 15, speed: 5, must: false });
process.exit(bad ? 1 : 0);
