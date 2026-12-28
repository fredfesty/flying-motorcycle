// The shape of the world. Pure maths, no graphics, so the game, the baking
// tool and the tests all use exactly the same canyon.
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

function hash(x, y) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
// Smooth noise, -1..1
export function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  return lerp(lerp(hash(xi, yi), hash(xi + 1, yi), u), lerp(hash(xi, yi + 1), hash(xi + 1, yi + 1), u), v) * 2 - 1;
}
export function fbm(x, y, oct = 4) {
  let a = 0.5, s = 0;
  for (let i = 0; i < oct; i++) { s += a * noise(x, y); const t = x * 1.6 - y * 1.2; y = x * 1.2 + y * 1.6; x = t + 17.3; a *= 0.5; }
  return s;
}

// ---- The circuit: a closed loop, mostly wide and smooth, a few tight bends ----
const CP = [[-480, 330], [-200, 372], [100, 330], [350, 390], [600, 310], [672, 80], [540, -130], [610, -350],
  [400, -520], [150, -420], [-30, -210], [-260, -230], [-420, -440], [-660, -390], [-740, -90], [-690, 190]];

function buildTrack() {
  const n = CP.length, raw = [];
  for (let i = 0; i < n; i++) {
    const p = [0, 1, 2, 3].map(k => CP[(i + k - 1 + n) % n]);
    for (let j = 0; j < 100; j++) {
      const t = j / 100, t2 = t * t, t3 = t2 * t;
      raw.push([0, 1].map(k => 0.5 * (2 * p[1][k] + (p[2][k] - p[0][k]) * t + (2 * p[0][k] - 5 * p[1][k] + 4 * p[2][k] - p[3][k]) * t2 + (3 * p[1][k] - p[0][k] - 3 * p[2][k] + p[3][k]) * t3)));
    }
  }
  const acc = [0];
  for (let i = 0; i < raw.length; i++) { const a = raw[i], b = raw[(i + 1) % raw.length]; acc.push(acc[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const L = acc[raw.length], N = 2048, X = new Float64Array(N), Z = new Float64Array(N);
  for (let i = 0, j = 0; i < N; i++) {
    const s = i / N * L; while (acc[j + 1] < s) j++;
    const f = (s - acc[j]) / (acc[j + 1] - acc[j]), a = raw[j], b = raw[(j + 1) % raw.length];
    X[i] = lerp(a[0], b[0], f); Z[i] = lerp(a[1], b[1], f);
  }
  return { L, N, X, Z };
}
const T = buildTrack();
export const LENGTH = T.L;
const mod = (a, n) => ((a % n) + n) % n;

/** Point on the centre line. dx,dz = direction of travel. */
export function trackAt(s) {
  const f = mod(s / T.L, 1) * T.N, i = Math.floor(f) % T.N, j = (i + 1) % T.N, t = f - Math.floor(f);
  const h = (i - 1 + T.N) % T.N, k = (j + 1) % T.N;
  let dx = lerp(T.X[j] - T.X[h], T.X[k] - T.X[i], t), dz = lerp(T.Z[j] - T.Z[h], T.Z[k] - T.Z[i], t);
  const l = Math.hypot(dx, dz);
  return { x: lerp(T.X[i], T.X[j], t), z: lerp(T.Z[i], T.Z[j], t), dx: dx / l, dz: dz / l };
}
// Look-up grid so "where am I on the track?" is quick
const G = 16, GX0 = -1000, GZ0 = -800, GW = 126, GH = 96, grid = new Int16Array(GW * GH);
function brute(x, z, step = 8) { let b = 1e18, bi = 0; for (let i = 0; i < T.N; i += step) { const a = T.X[i] - x, c = T.Z[i] - z, d = a * a + c * c; if (d < b) { b = d; bi = i; } } return bi; }
for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) grid[j * GW + i] = brute(GX0 + (i + .5) * G, GZ0 + (j + .5) * G);
const NR = { s: 0, d: 0 };
/** Nearest place on the track: s = metres along, d = metres to the right (+) or left (-). Reuses one object. */
export function nearest(x, z) {
  const gi = Math.floor((x - GX0) / G), gj = Math.floor((z - GZ0) / G);
  const c = gi >= 0 && gj >= 0 && gi < GW && gj < GH ? grid[gj * GW + gi] : brute(x, z);
  let b = 1e18, bi = 0;
  for (let k = -14; k <= 14; k++) { const i = (c + k + T.N) % T.N, a = T.X[i] - x, e = T.Z[i] - z, d = a * a + e * e; if (d < b) { b = d; bi = i; } }
  let best = 1e18;
  for (let k = -1; k <= 0; k++) {
    const i = (bi + k + T.N) % T.N, j = (i + 1) % T.N, ex = T.X[j] - T.X[i], ez = T.Z[j] - T.Z[i], px = x - T.X[i], pz = z - T.Z[i];
    const t = clamp((px * ex + pz * ez) / (ex * ex + ez * ez), 0, 1), qx = px - ex * t, qz = pz - ez * t, d = Math.hypot(qx, qz);
    if (d < best) { best = d; NR.s = (i + t) * T.L / T.N; NR.d = (qz * ex - qx * ez) > 0 ? d : -d; }
  }
  return NR;
}
/** How sharply the track bends (1/radius) near s. */
export function curvature(s, span = 12) {
  const a = trackAt(s - span), b = trackAt(s + span);
  return Math.asin(clamp(a.dx * b.dz - a.dz * b.dx, -1, 1)) / (2 * span);
}
const TAU = Math.PI * 2;
export const riverOffset = s => 9 * Math.sin(s / T.L * TAU * 13) * Math.sin(s / T.L * TAU * 5 + 1);
export const RIVER_HALF = 8.5;

// Rock needles standing in the wide parts: [fraction of lap, metres right, radius, height]
export const SPIRES = [[.115, 19, 6, 44], [.142, -20, 5, 34], [.315, -17, 6, 48], [.565, 18, 5.5, 38], [.80, -19, 6.5, 52], [.835, 18, 5, 36]]
  .map(([f, o, r, h]) => { const p = trackAt(f * T.L); return { x: p.x - p.dz * o, z: p.z + p.dx * o, r, h }; });

export const PAD = (() => { const p = trackAt(T.L - 26); return { x: p.x, z: p.z, r: 6.5, y: 3.2, yaw: Math.atan2(-p.dx, -p.dz) }; })();

const LAYERS = 5;
/** Height of the rock at x,z. Water is at 0. */
export function height(x, z) {
  const { s, d } = nearest(x, z), ad = Math.abs(d);
  const cut = 1 - Math.abs(noise(x * .021 + 5, z * .021));
  const warp = fbm(x * .011, z * .011, 3) * 17 + cut * cut * 7 - 3 + fbm(x * .09, z * .09, 3) * 2.6;
  const w = 41 + 9 * noise(x * .0042 + 9, z * .0042), e = ad + warp - w;
  const H = 66 + 20 * noise(x * .0031, z * .0031 + 40);
  const rd = Math.abs(d - riverOffset(s)) + noise(x * .07, z * .07) * 1.8;
  let y = lerp(-2.4, 1.1, smooth(4.5, 11, rd)) + smooth(9, 36, rd) * 3 + fbm(x * .06, z * .06, 3) * 1.3 * smooth(7, 14, rd);
  y += 8 * Math.exp(Math.min(e, 0) / 7);
  if (e > 0) {
    const t = clamp(e / 31, 0, 1) * LAYERS, k = Math.min(Math.floor(t), LAYERS - 1), f = t - k;
    const edge = .34 + .16 * noise(x * .03 + k * 31, z * .03);
    const c = (k + f * .16 + .84 * smooth(edge - .2, edge + .2, f)) / LAYERS;
    y += H * c;
    const top = smooth(26, 60, e);
    if (top > 0) y += top * (fbm(x * .012 + 70, z * .012, 4) * 13);
    if (ad > 210) {
      const m = noise(x * .0034 + 3, z * .0034 + 8) + fbm(x * .02, z * .02, 3) * .22;
      y += smooth(210, 300, ad) * (smooth(.2, .27, m) * 46 + smooth(.42, .47, m) * 34);
    }
  }
  if (ad < 60) for (const p of SPIRES) {
    const q = Math.hypot(x - p.x, z - p.z) + noise(x * .22, z * .22) * 1.6;
    if (q < p.r * 2.6) y = Math.max(y, y + p.h * (.86 * smooth(p.r * 1.25, p.r * .72, q) + .14 * smooth(p.r * 2.6, p.r, q)));
  }
  return y;
}

// ---- Natural arches: a thick bent rock tube from wall to wall ----
export const ARCHES = [.215, .47, .70].map((f, i) => {
  const p = trackAt(f * T.L), half = 52, top = [46, 40, 50][i], pts = [];
  for (let k = 0; k <= 40; k++) {
    const a = Math.PI * k / 40, o = -Math.cos(a) * half;
    pts.push({ x: p.x - p.dz * o + p.dx * 5 * Math.sin(a * 2), y: -4 + Math.pow(Math.sin(a), .62) * top, z: p.z + p.dx * o + p.dz * 5 * Math.sin(a * 2), r: 6.2 + 4.5 * Math.abs(Math.cos(a)) + 1.4 * noise(k * .45, i * 9) });
  }
  return { s: f * T.L, x: p.x, z: p.z, dx: p.dx, dz: p.dz, pts };
});

const E = .35;
/** Distance to the nearest solid thing, and which way is out. Reuses one object. */
const HIT = { dist: 0, nx: 0, ny: 1, nz: 0, water: false };
export function solid(x, y, z) {
  let h = height(x, z);
  const gx = (height(x + E, z) - height(x - E, z)) / (2 * E), gz = (height(x, z + E) - height(x, z - E)) / (2 * E);
  const l = 1 / Math.sqrt(1 + gx * gx + gz * gz);
  HIT.dist = (y - h) * l; HIT.nx = -gx * l; HIT.ny = l; HIT.nz = -gz * l; HIT.water = false;
  if (y < HIT.dist) { HIT.dist = y; HIT.nx = HIT.nz = 0; HIT.ny = 1; HIT.water = true; }
  if (Math.hypot(x - PAD.x, z - PAD.z) < PAD.r && y - PAD.y < HIT.dist && y > PAD.y - 1.5) { HIT.dist = y - PAD.y; HIT.nx = HIT.nz = 0; HIT.ny = 1; HIT.water = false; }
  for (const a of ARCHES) {
    if ((x - a.x) ** 2 + (z - a.z) ** 2 > 5000) continue;
    for (const p of a.pts) {
      const ax = x - p.x, ay = y - p.y, az = z - p.z, q = Math.hypot(ax, ay, az), v = q - p.r;
      if (v < HIT.dist) { HIT.dist = v; HIT.nx = ax / q; HIT.ny = ay / q; HIT.nz = az / q; HIT.water = false; }
    }
  }
  return HIT;
}
const az = 2.62, el = 21 * Math.PI / 180;
export const SUN = [Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)];
