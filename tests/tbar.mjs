// A pretend T-shaped handlebar on a floor pivot, with a controller in each tube.
export const LEN = .95, HALF = .3;
const mul = (a, b) => ({ w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z, x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y, y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x, z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w });
const ax = (x, y, z, t) => { const s = Math.sin(t / 2); return { x: x * s, y: y * s, z: z * s, w: Math.cos(t / 2) }; };
const rot = (q, v) => { const r = mul(mul(q, { ...v, w: 0 }), { x: -q.x, y: -q.y, z: -q.z, w: q.w }); return { x: r.x, y: r.y, z: r.z }; };
/** push/lean in metres at the bar, twist in radians, face = which way the rider sits in the room.
 *  mount = how the controllers happen to sit inside the tubes. */
export function tbar({ push = 0, lean = 0, twist = 0, face = 0, mount = ax(.6, .64, .48, 1.1), jitter = () => 0 }) {
  const yaw = ax(0, 1, 0, face), q = mul(yaw, mul(ax(1, 0, 0, -Math.asin(push / LEN)), ax(0, 0, 1, -Math.asin(lean / LEN))));
  return [-1, 1].map(g => { const p = rot(q, { x: g * HALF, y: LEN, z: 0 }); return { position: { x: p.x + jitter() * .004, y: p.y + jitter() * .004, z: p.z - .4 + jitter() * .004 }, quaternion: mul(mul(q, ax(1, 0, 0, (g > 0 ? twist : 0) + jitter() * .02)), mount) }; });
}
