// Lap timer. A lap counts when you pass all the way round inside the canyon.
import { nearest, LENGTH } from './world.js';
const N = 12;
export function makeLaps() { return { running: false, time: 0, last: 0, best: 0, count: 0, next: 1, s: 0, d: 0, ok: true, wrong: 0 }; }
export function restartLap(l) { l.running = false; l.time = 0; l.next = 1; l.ok = true; }
/** Returns 'start', 'lap', 'best', 'missed' or null */
export function updateLaps(l, b, dt) {
  const was = l.s, n = nearest(b.pos.x, b.pos.z); l.s = n.s; l.d = n.d; let ev = null;
  const inside = Math.abs(n.d) < 78 && b.pos.y < 88, forward = l.s - was;
  l.wrong = forward < -.02 && forward > -20 ? l.wrong + dt : 0;
  if (l.running) l.time += dt;
  const line = was > LENGTH * .9 && l.s < LENGTH * .1;
  if (line && inside) {
    if (l.running && l.next === N) { l.last = l.time; l.count++; ev = !l.best || l.last < l.best ? 'best' : 'lap'; if (ev === 'best') l.best = l.last; }
    else if (!l.running) ev = 'start';
    l.running = true; l.time = 0; l.next = 1; l.ok = true;
  } else if (l.running && l.next < N) {
    const g = l.next * LENGTH / N;
    if (l.s >= g && l.s < g + 60 && was < g) { if (inside) l.next++; }
    else if (l.ok && l.s > g + 60 && l.s < g + LENGTH / N) { l.ok = false; ev = 'missed'; }
    if (!l.ok && l.s >= g && l.s < g + 60 && inside) { l.next++; l.ok = true; }
  }
  return ev;
}
export const clock = t => { const c = Math.floor(t * 100 + 1e-6); return `${Math.floor(c / 6000)}:${String(Math.floor(c / 100) % 60).padStart(2, '0')}.${String(c % 100).padStart(2, '0')}`; };
