// Works out the canyon mesh and its sunset light ahead of time, so the headset
// does not have to. Run: node tools/bake.mjs   (only after changing src/world.js)
import fs from 'node:fs';
import * as W from '../src/world.js';
const out = new URL('../assets/', import.meta.url).pathname;
let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

// fast height grid
const GX = -1040, GZ = -840, CS = 2, NX = 1010, NZ = 800, HG = new Float32Array(NX * NZ);
for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) HG[j * NX + i] = W.height(GX + i * CS, GZ + j * CS);
const hg = (x, z) => {
  const u = (x - GX) / CS, v = (z - GZ) / CS, i = Math.floor(u), j = Math.floor(v);
  if (i < 0 || j < 0 || i >= NX - 1 || j >= NZ - 1) return 78;
  const f = u - i, g = v - j, o = j * NX + i;
  return (HG[o] * (1 - f) + HG[o + 1] * f) * (1 - g) + (HG[o + NX] * (1 - f) + HG[o + NX + 1] * f) * g;
};
console.log('grid ready');
const S = W.SUN, hs = Math.hypot(S[0], S[2]);
function inArch(x, y, z) { for (const a of W.ARCHES) if ((x - a.x) ** 2 + (z - a.z) ** 2 < 4500) for (const p of a.pts) if ((x - p.x) ** 2 + (y - p.y) ** 2 + (z - p.z) ** 2 < p.r * p.r * .85) return true; return false; }
function march(x, y, z, dx, dy, dz, max, arch) { // returns hit distance or -1
  let t = 1.2;
  while (t < max) {
    const px = x + dx * t, py = y + dy * t, pz = z + dz * t;
    if (dy > 0 && py > 175) return -1;
    const h = hg(px, pz); if (py < h) return t;
    if (arch && (inArch(px, py, pz) || py < 14 && W.inProp(px, py, pz))) return t;
    t += Math.max(1.2, Math.min((py - h) * .35, 12));
    if (arch) t = Math.min(t, t + 0);
  }
  return -1;
}
const J = []; for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283, r = .018 * Math.sqrt((i + .5) / 6); J.push([S[0] + Math.cos(a) * r, S[1] + Math.sin(a) * r, S[2] + Math.sin(a * 1.7) * r]); }
const sunVis = (x, y, z, arch = true) => { let v = 0; for (const d of J) if (march(x, y, z, ...d, 700, arch) < 0) v++; return v / J.length; };
// sun map for bounce light
const SG = new Uint8Array(NX * NZ);
for (let j = 0; j < NZ; j += 1) for (let i = 0; i < NX; i++) {
  if ((i ^ j) & 1) continue; const x = GX + i * CS, z = GZ + j * CS;
  const nx = (HG[j * NX + Math.max(i - 1, 0)] - HG[j * NX + Math.min(i + 1, NX - 1)]) / (2 * CS), nz = (HG[Math.max(j - 1, 0) * NX + i] - HG[Math.min(j + 1, NZ - 1) * NX + i]) / (2 * CS);
  const nl = Math.max(0, (nx * S[0] + S[1] + nz * S[2]) / Math.hypot(nx, 1, nz));
  SG[j * NX + i] = nl > 0 && march(x + nx * .6, HG[j * NX + i] + .6, z + nz * .6, ...S, 700, false) < 0 ? nl * 255 : 0;
}
for (let j = 0; j < NZ; j++) for (let i = 1; i < NX; i++) if ((i ^ j) & 1) SG[j * NX + i] = SG[j * NX + i - 1];
console.log('sun map ready');
const DIRS = []; for (let i = 0; i < 40; i++) { const u = (i + .5) / 40, a = i * 2.39996, r = Math.sqrt(1 - u * u); DIRS.push([Math.cos(a) * r, u, Math.sin(a) * r]); }
/** [sun, sky, bounce] 0..255 */
function light(x, y, z, nx, ny, nz, arch = true) {
  const ox = x + nx * .8, oy = y + ny * .8, oz = z + nz * .8;
  let sky = 0, bo = 0, w = 0;
  for (let [dx, dy, dz] of DIRS) for (const sg of [1, -1]) { // whole sphere, keep the side we face
    const vy = dy * sg, c = dx * nx + vy * ny + dz * nz; if (c <= 0.02) continue; w += c;
    const t = march(ox, oy, oz, dx, vy, dz, 200, false);
    if (t < 0) sky += c; else {
      const i = Math.round((ox + dx * t - GX) / CS), j = Math.round((oz + dz * t - GZ) / CS);
      if (i >= 0 && j >= 0 && i < NX && j < NZ) bo += c * SG[j * NX + i] / 255;
    }
  }
  return [sunVis(ox, oy, oz, arch) * 255, 255 * sky / w, Math.min(255, 255 * 2 * bo / w)].map(Math.round);
}
const gradN = (x, z, e = .7) => { const a = (W.height(x + e, z) - W.height(x - e, z)) / (2 * e), b = (W.height(x, z + e) - W.height(x, z - e)) / (2 * e), l = 1 / Math.hypot(a, 1, b); return [-a * l, l, -b * l]; };

const bufs = []; let off = 0;
const put = ta => { const b = Buffer.from(ta.buffer, ta.byteOffset, ta.byteLength), pad = (4 - b.length % 4) % 4; bufs.push(b, Buffer.alloc(pad)); const o = off; off += b.length + pad; return o; };
const meta = { chunks: [], scatter: {} };
function addMesh(kind, P, N, C, I, extra = {}) {
  const n = P.length / 3; let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], P[i * 3 + k]); hi[k] = Math.max(hi[k], P[i * 3 + k]); }
  const c = [0, 1, 2].map(k => Math.round((lo[k] + hi[k]) / 2)), q = 64 / (kind === 'far' ? 4 : 1);
  const p = new Int16Array(n * 4), nn = new Int8Array(n * 4), cc = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { p[i * 4 + k] = Math.round(P[i * 3 + k] * q) - c[k] * q; nn[i * 4 + k] = Math.round(N[i * 3 + k] * 127); cc[i * 4 + k] = C[i * 3 + k]; }
  const r = Math.hypot(...[0, 1, 2].map(k => Math.max(hi[k] - c[k], c[k] - lo[k])));
  meta.chunks.push({ kind, c, r: Math.ceil(r), q, n, pos: put(p), nor: put(nn), col: put(cc), ...(I ? { idx: put(new Uint16Array(I)), ni: I.length } : {}), ...extra });
}

// --- canyon ribbon: rows across the track, columns packed where it is steep
const L = W.LENGTH, RPC = 40, CH = Math.round(L / 2.4 / RPC), ROWS = CH * RPC, COLS = 105, OFF = 142, SS = 1;
const M = OFF * 2 / SS + 1, dens = [];
for (let r = 0; r < ROWS; r++) {
  const p = W.trackAt(r / ROWS * L), a = new Float32Array(M); let ph = 0;
  for (let i = 0; i < M; i++) { const o = -OFF + i * SS, h = hg(p.x - p.dz * o, p.z + p.dx * o); if (i) a[i] = Math.hypot(SS, (h - ph) * 1.5) * (Math.abs(o) > 100 ? .45 : 1); ph = h; }
  dens.push(a);
}
const rowsOff = [];
for (let r = 0; r < ROWS; r++) {
  const c = new Float32Array(M); let acc = 0;
  for (let i = 1; i < M; i++) { let v = 0; for (let k = -4; k <= 4; k++) v += dens[(r + k + ROWS) % ROWS][i] * (5 - Math.abs(k)); acc += v / 25; c[i] = acc; }
  const o = []; let j = 0;
  for (let q = 0; q < COLS; q++) { const t = acc * q / (COLS - 1); while (j < M - 2 && c[j + 1] < t) j++; o.push(-OFF + (j + Math.min(1, (t - c[j]) / (c[j + 1] - c[j] || 1))) * SS); }
  rowsOff.push(o);
}
const V = [];
for (let r = 0; r < ROWS; r++) { const p = W.trackAt(r / ROWS * L); V.push(rowsOff[r].map(o => { const x = p.x - p.dz * o, z = p.z + p.dx * o, y = W.height(x, z), n = gradN(x, z); return [x, y, z, ...n, ...light(x, y, z, ...n)]; })); }
for (let c = 0; c < CH; c++) {
  const P = [], N = [], C = [];
  for (let r = 0; r <= RPC; r++) for (const v of V[(c * RPC + r) % ROWS]) { P.push(v[0], v[1], v[2]); N.push(v[3], v[4], v[5]); C.push(v[6], v[7], v[8]); }
  addMesh('near', P, N, C, null);
}
{ const I = []; for (let r = 0; r < RPC; r++) for (let c = 0; c < COLS - 1; c++) { const a = r * COLS + c, b = a + COLS; I.push(a, a + 1, b, a + 1, b + 1, b); } meta.nearIdx = put(new Uint16Array(I)); meta.nearNi = I.length; }
console.log('canyon ready', CH, 'chunks', ROWS * COLS, 'points');

// --- arches
for (const a of W.ARCHES) {
  const P = [], N = [], C = [], I = [], K = a.pts.length * 2 - 1, R = 28, side = [a.dx, 0, a.dz];
  for (let k = 0; k < K; k++) {
    const f = k / 2, i = Math.floor(f), j = Math.min(i + 1, a.pts.length - 1), t = f - i, A = a.pts[i], B = a.pts[j];
    const c = ['x', 'y', 'z', 'r'].map(q => W.lerp(A[q], B[q], t)), g = a.pts[Math.max(0, i - 1)], h = a.pts[Math.min(a.pts.length - 1, j + 1)];
    let tx = h.x - g.x, ty = h.y - g.y, tz = h.z - g.z, tl = Math.hypot(tx, ty, tz); tx /= tl; ty /= tl; tz /= tl;
    const dt = side[0] * tx + side[2] * tz; let sx = side[0] - tx * dt, sy = -ty * dt, sz = side[2] - tz * dt; const sl = Math.hypot(sx, sy, sz); sx /= sl; sy /= sl; sz /= sl;
    const ux = ty * sz - tz * sy, uy = tz * sx - tx * sz, uz = tx * sy - ty * sx;
    for (let m = 0; m < R; m++) {
      const q = m / R * 6.28318, cs = Math.cos(q), sn = Math.sin(q), nx = sx * cs + ux * sn, ny = sy * cs + uy * sn, nz = sz * cs + uz * sn;
      const yy = c[1] + ny * c[3], bed = Math.sin(yy * 1.1 + W.noise(c[0] * .1, c[2] * .1) * 2) * .35;
      const rr = c[3] * (1 + .16 * W.noise(nx * 2 + c[0] * .11 + 40, ny * 2 + c[2] * .11 + c[1] * .13) + .06 * W.noise(nx * 6 + c[0] * .4, nz * 6 + c[1] * .4)) + bed;
      P.push(c[0] + nx * rr, c[1] + ny * rr, c[2] + nz * rr); N.push(0, 0, 0);
    }
  }
  for (let k = 0; k < K - 1; k++) for (let m = 0; m < R; m++) { const p = k * R + m, q = k * R + (m + 1) % R; I.push(p, q, p + R, q, q + R, p + R); }
  for (let i = 0; i < I.length; i += 3) { const [p, q, r] = [I[i] * 3, I[i + 1] * 3, I[i + 2] * 3], e = [0, 1, 2].map(k => P[q + k] - P[p + k]), f = [0, 1, 2].map(k => P[r + k] - P[p + k]), n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; for (const v of [p, q, r]) for (let k = 0; k < 3; k++) N[v + k] += n[k]; }
  let sgn = 0; for (let k = 0; k < K; k++) { const i = k * R * 3, j = (k * R + R / 2) * 3; sgn += [0, 1, 2].reduce((s, q) => s + N[i + q] * (P[i + q] - P[j + q]), 0); }
  if (sgn < 0) { for (let i = 0; i < N.length; i++) N[i] = -N[i]; for (let i = 0; i < I.length; i += 3) [I[i], I[i + 1]] = [I[i + 1], I[i]]; }
  for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l;
    const cl = light(P[i], P[i + 1], P[i + 2], N[i], N[i + 1], N[i + 2], false);
    // the arch shades its own far side
    C.push(...cl); }
  addMesh('arch', P, N, C, I);
}
// --- mesa tops and far country
const FS = 20, B = 25, F0 = -2200, FN = 220 / B * B;
for (let bj = 0; bj < 220; bj += 55) for (let bi = 0; bi < 220; bi += 55) {
  const P = [], N = [], C = [], I = [], ad = [];
  for (let j = 0; j <= 55; j++) for (let i = 0; i <= 55; i++) {
    const x = F0 + (bi + i) * FS, z = F0 + (bj + j) * FS, d = Math.abs(W.nearest(x, z).d), y = W.height(x, z), n = gradN(x, z, 6);
    ad.push(d); P.push(x, y - 4 * (1 - W.smooth(140, 190, d)), z); N.push(...n);
    const sun = d < 114 ? 0 : (march(x + n[0] * 2, y + 2, z + n[2] * 2, ...S, 700, false) < 0 ? 255 : 0);
    C.push(sun, 225, 60);
  }
  for (let j = 0; j < 55; j++) for (let i = 0; i < 55; i++) { const a = j * 56 + i, b = a + 56; if (Math.max(ad[a], ad[a + 1], ad[b], ad[b + 1]) < 122) continue; I.push(a, b, a + 1, a + 1, b, b + 1); }
  if (I.length) addMesh('far', P, N, C, I);
}
console.log('far country ready');

// --- plants and rocks. Each: x,y,z,turn,size,sun,sky,bounce
const kinds = ['saguaro', 'barrel', 'shrub', 'grass', 'rock', 'boulder', 'lamp'], items = kinds.map(() => []);
const add = (k, x, z, size, sink = 0) => { if (W.PROPS.some(p => Math.hypot(x - p.x, z - p.z) < p.r + (k === 'grass' ? -1.2 : k === 'saguaro' ? 1.5 : 0))) return; const y = W.height(x, z), n = gradN(x, z), l = light(x, y, z, 0, 1, 0); items[kinds.indexOf(k)].push([x, y - sink * size, z, rnd() * 6.283, size, ...l, W.nearest(x, z).s]); };
const area = Math.round(L);
for (let i = 0; i < area * 15; i++) {
  const s = rnd() * L, o = (rnd() * 2 - 1) * 56, p = W.trackAt(s), x = p.x - p.dz * o, z = p.z + p.dx * o, y = W.height(x, z);
  if (y < .35 || Math.hypot(x - W.PAD.x, z - W.PAD.z) < 9) continue;
  const n = gradN(x, z)[1], clump = W.noise(x * .035, z * .035), q = rnd();
  if (n > .86) {
    if (y < 2.4) { if (q < .62) add('grass', x, z, .8 + rnd() * .8); else if (q < .72) add('rock', x, z, .2 + rnd() * .6, .3); }
    else if (q < .055) add('saguaro', x, z, .75 + rnd() * .65, .05);
    else if (q < .095) add('barrel', x, z, .6 + rnd() * .7, .1);
    else if (q < .42 && clump > -.3) add('shrub', x, z, .6 + rnd() * 1.1);
    else if (q < .62 && clump > -.1) add('grass', x, z, .5 + rnd() * .6);
    else if (q < .80) add('rock', x, z, .16 + rnd() ** 3 * 1.7, .25);
  } else if (n > .5 && q < .055) add('boulder', x, z, 1 + rnd() * 2.2, .3);
  else if (n > .7 && q < .2) add('shrub', x, z, .5 + rnd() * .8);
}
for (let s = 30; s < L; s += L / 72) for (const g of [-1, 1]) { const p = W.trackAt(s), o = g * 24; add('lamp', p.x - p.dz * o, p.z + p.dx * o, 1); }
kinds.forEach((k, i) => { const a = items[i].sort((p, q) => p[8] - q[8]); meta.scatter[k] = { n: a.length, at: put(new Float32Array(a.flat())) }; });
console.log(Object.fromEntries(kinds.map((k, i) => [k, items[i].length])));
// coarse sun map so the bike goes dark when it flies into shade: visible-from height
{ const n = 260, m = 210, a = new Uint8Array(n * m), st = 8; for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const x = GX + i * st, z = GZ + j * st; let lo = 0, hi = 160; for (let k = 0; k < 7; k++) { const y = (lo + hi) / 2; if (y > hg(x, z) && march(x, y, z, ...S, 700, false) < 0) hi = y; else lo = y; } a[j * n + i] = hi; } meta.shade = { n, m, st, x: GX, z: GZ, at: put(a) }; }
// what can be seen from each stretch of canyon (when flying below the rim)
{ const tg = Array.from({ length: CH }, (_, i) => { const o = []; for (let r = 2; r < RPC; r += 5) for (let k = 4; k < COLS; k += 6) o.push(V[(i * RPC + r) % ROWS][k]); return o; });
  const see = (a, b) => { const dx = b[0] - a[0], dy = b[1] + 1.5 - a[1], dz = b[2] - a[2], l = Math.hypot(dx, dy, dz); for (let t = 3; t < l - 5;) { const y = a[1] + dy * t / l, h = hg(a[0] + dx * t / l, a[2] + dz * t / l); if (y < h - 1) return false; t += Math.max(2, Math.min((y - h) * .4, 14)); } return true; };
  meta.vis = []; for (let i = 0; i < CH; i++) { const eyes = []; for (const f of [0, .33, .66, 1]) { const p = W.trackAt((i + f) * L / CH); for (const o of [-34, -17, 0, 17, 34]) for (const y of [8, 30, 62]) { const x = p.x - p.dz * o, z = p.z + p.dx * o; if (y > hg(x, z) + 1) eyes.push([x, y, z]); } }
    let s = ''; for (let j = 0; j < CH; j++) { const d = Math.min((i - j + CH) % CH, (j - i + CH) % CH); s += d < 3 || eyes.some(e => tg[j].some(t => see(e, t))) ? '1' : '0'; } meta.vis.push(s); }
  console.log('seen from each stretch: ' + (meta.vis.join('').split('1').length / CH).toFixed(1) + ' of ' + CH); }
meta.nCanyon = CH; meta.cols = COLS; meta.rows = RPC;
fs.writeFileSync(out + 'canyon.bin', Buffer.concat(bufs)); fs.writeFileSync(out + 'canyon.json', JSON.stringify(meta));
console.log('done', (off / 1e6).toFixed(1), 'MB');
