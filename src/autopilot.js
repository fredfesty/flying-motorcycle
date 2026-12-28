// A robot rider. It uses exactly the same three controls as a person. It flies the
// bike behind the title screen, and does the test laps.
import { nearest, trackAt, curvature, SPIRES, clamp, LENGTH } from './world.js';
export function autopilot(b, o = {}) {
  const { skill = 1, alt = 11, cruise = 34 } = o, inp = { pitch: 0, roll: 0, twist: .5, boost: false };
  const { s } = nearest(b.pos.x, b.pos.z), sy = Math.sin(b.yaw), cy = Math.cos(b.yaw), v = Math.max(0, -b.vel.x * sy - b.vel.z * cy);
  const look = 14 + v * .85, a = trackAt(s + look); let off = 0;
  for (const p of SPIRES) { const n = nearest(p.x, p.z), d = ((n.s - s + LENGTH * 1.5) % LENGTH) - LENGTH / 2, side = n.d; if (d > -15 && d < 150) off = -Math.sign(side) * 11; }
  const tx = a.x - a.dz * off - b.pos.x, tz = a.z + a.dx * off - b.pos.z;
  let e = Math.atan2(-tx, -tz) - b.yaw; e = Math.atan2(Math.sin(e), Math.cos(e));
  let k = 0; for (let q = 0; q < 110; q += 10) k = Math.max(k, Math.abs(curvature(s + q)));
  const want = Math.min(cruise, Math.sqrt(5.6 * skill / Math.max(k, .0015)));
  const turn = 2 * v * Math.sin(e) / look, lean = Math.atan(clamp(turn, -1.1, 1.1) * Math.max(9, v) / 9.81);
  inp.roll = clamp(-lean / .8, -1, 1); inp.pitch = clamp((want - v) * .13 + want * .014, -1, 1);
  const h = alt + (o.wave ? 5 * Math.sin(s * .011) : 0); inp.twist = clamp(.5 + (h - b.pos.y) * .06 - b.vel.y * .07, 0, 1);
  return inp;
}
