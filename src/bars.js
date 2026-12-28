// Turns the two hand controllers into motorcycle controls. Pure maths, testable.
//   push / pull the bars  -> tilt      lean them left / right -> lean
//   roll the right grip back -> power
import { clamp } from './world.js';
export const FEEL = {
  reach: .14,    // metres of push for full tilt
  sway: .15,     // metres of sideways lean for full lean
  slope: .42,    // or: this much slope between the hands (radians) for full lean
  turn: 1.05,    // radians of grip twist from closed to full (60 degrees)
  dead: .05,
};
const curve = v => { const a = Math.abs(v); if (a < FEEL.dead) return 0; const t = Math.min(1, (a - FEEL.dead) / (1 - FEEL.dead)); return Math.sign(v) * (.62 * t + .38 * t * t); };
/** Turn of q about axis a, compared with the turn at rest q0. */
export function twistAngle(q, q0, a) { // q * inverse(q0)
  const x = -q0.x, y = -q0.y, z = -q0.z, w = q0.w;
  const rx = q.w * x + q.x * w + q.y * z - q.z * y, ry = q.w * y - q.x * z + q.y * w + q.z * x, rz = q.w * z + q.x * y - q.y * x + q.z * w, rw = q.w * w - q.x * x - q.y * y - q.z * z;
  const t = 2 * Math.atan2(rx * a.x + ry * a.y + rz * a.z, rw); return Math.atan2(Math.sin(t), Math.cos(t));
}
export function makeBars() { return { ready: false, base: 0, prev: 0, turned: 0, out: { pitch: 0, roll: 0, twist: 0 } }; }
/** Remember "hands at rest". L, R = { position, quaternion } */
export function calibrate(bars, L, R) {
  const ax = R.position.x - L.position.x, az = R.position.z - L.position.z, l = Math.hypot(ax, az); if (l < .12) return false;
  bars.right = { x: ax / l, y: 0, z: az / l }; bars.fwd = { x: az / l, y: 0, z: -ax / l };
  bars.mid = { x: (L.position.x + R.position.x) / 2, y: (L.position.y + R.position.y) / 2, z: (L.position.z + R.position.z) / 2 };
  bars.slope0 = Math.atan2(R.position.y - L.position.y, l); bars.qR = { x: R.quaternion.x, y: R.quaternion.y, z: R.quaternion.z, w: R.quaternion.w };
  bars.turned = 0; bars.prev = 0; bars.base = 0; bars.ready = true; return true;
}
export function readBars(bars, L, R) {
  const o = bars.out; if (!bars.ready) return o;
  const mx = (L.position.x + R.position.x) / 2 - bars.mid.x, mz = (L.position.z + R.position.z) / 2 - bars.mid.z;
  const f = mx * bars.fwd.x + mz * bars.fwd.z, r = mx * bars.right.x + mz * bars.right.z;
  const ax = R.position.x - L.position.x, az = R.position.z - L.position.z, sl = -(Math.atan2(R.position.y - L.position.y, Math.hypot(ax, az)) - bars.slope0);
  // a tilting T-bar gives sway and slope together, loose hands may give only one: trust the bigger
  const a = r / FEEL.sway, c = sl / FEEL.slope, lean = Math.abs(a) > Math.abs(c) ? a + c * .25 : c + a * .25;
  o.pitch = curve(clamp(f / FEEL.reach, -1, 1)); o.roll = curve(clamp(lean, -1, 1));
  // follow the grip continuously. Past either stop the zero point slides along, so it can never get stuck
  const now = twistAngle(R.quaternion, bars.qR, bars.right); let d = now - bars.prev; d = Math.atan2(Math.sin(d), Math.cos(d)); bars.prev = now; bars.turned += d;
  const g = bars.turned + Math.asin(clamp(f / .9, -.5, .5)) * .5;
  if (g < bars.base) bars.base = g; if (g > bars.base + FEEL.turn) bars.base = g - FEEL.turn;
  o.twist = (g - bars.base) / FEEL.turn; return o;
}
