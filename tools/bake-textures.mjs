// Paints the rock, sand, water and sunset-sky pictures from maths (no photos, no
// licences to worry about). Needs "sharp":  npm i sharp && node tools/bake-textures.mjs
import { createRequire } from 'node:module';
import { SUN } from '../src/world.js';
const require = createRequire(process.env.SHARP_FROM || import.meta.url), sharp = require('sharp');
const only = process.argv[2]; // e.g. rock.webp, to repaint just one
const out = new URL('../assets/', import.meta.url).pathname;
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); }, lerp = (a, b, t) => a + (b - a) * t, mod = (a, n) => ((a % n) + n) % n;
const hash = (x, y, s) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 974711); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
function pn(x, y, px, py, s) { const xi = Math.floor(x), yi = Math.floor(y), f = x - xi, g = y - yi, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), h = (a, b) => hash(mod(a, px), mod(b, py), s); return lerp(lerp(h(xi, yi), h(xi + 1, yi), u), lerp(h(xi, yi + 1), h(xi + 1, yi + 1), u), v) * 2 - 1; }
const pf = (u, v, fx, fy, o, s) => { let a = .5, r = 0; for (let i = 0; i < o; i++) { r += a * pn(u * fx, v * fy, fx, fy, s + i); fx *= 2; fy *= 2; a *= .5; } return r; };
function worley(u, v, n, s) { const x = u * n, y = v * n, xi = Math.floor(x), yi = Math.floor(y); let a = 9, b = 9; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const cx = mod(xi + i, n), cy = mod(yi + j, n), d = Math.hypot(xi + i + hash(cx, cy, s) - x, yi + j + hash(cx, cy, s + 1) - y); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return b - a; }
async function normalMap(name, N, fn, strength, alb) { // RG = slope, B = brightness
  if (only && only !== name) return;
  const H = new Float32Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) H[j * N + i] = fn(i / N, j / N);
  const o = Buffer.alloc(N * N * 3), at = (i, j) => H[mod(j, N) * N + mod(i, N)]; let lo = 1e9, hi = -1e9; for (const h of H) { lo = Math.min(lo, h); hi = Math.max(hi, h); }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const dx = (at(i + 1, j) - at(i - 1, j)) * strength * N / 1024, dy = (at(i, j + 1) - at(i, j - 1)) * strength * N / 1024, l = 1 / Math.hypot(dx, dy, 1), k = (j * N + i) * 3;
    o[k] = 127.5 - dx * l * 127; o[k + 1] = 127.5 - dy * l * 127; o[k + 2] = 255 * Math.min(1, Math.max(0, alb ? alb(i / N, j / N, (at(i, j) - lo) / (hi - lo)) : (at(i, j) - lo) / (hi - lo)));
  }
  await sharp(o, { raw: { width: N, height: N, channels: 3 } }).webp({ quality: 88, smartSubsample: true }).toFile(out + name); console.log(name);
}
// v = up. Thin beds, blocky cracks, grain.
await normalMap('rock.webp', 1024, (u, v) => {
  const w = pf(u, v, 3, 3, 4, 1) * .07, beds = pf(u, v + w, 2, 13, 5, 11), ledge = Math.abs(pf(u, v + w * .7, 2, 10, 4, 31));
  const joint = Math.abs(pf(u + pf(u, v, 5, 5, 3, 5) * .05, v, 9, 3, 4, 77)), lump = pf(u, v, 6, 9, 5, 91), fine = pf(u, v, 28, 44, 4, 51);
  return beds * 1.0 + smooth(0, .06, ledge) * .32 + smooth(0, .05, joint) * .22 * smooth(-.1, .2, lump) + lump * .9 + fine * .42;
}, 9, (u, v, h) => .12 + h * .85);
await normalMap('sand.webp', 1024, (u, v) => {
  const w = pf(u, v, 4, 4, 4, 2), a = Math.sin((v * 22 + w * 1.7 + Math.sin(u * 6.283) * .4) * 6.283), patch = smooth(-.25, .3, pf(u, v, 3, 3, 3, 91));
  const peb = Math.max(0, .16 - worley(u, v, 40, 7) * -.0) * 0 + smooth(.55, .8, 1 - worley(u, v, 46, 71)) * 0;
  return (a * .5 + .5) ** 1.4 * .3 * patch + pf(u, v, 50, 50, 4, 21) * .5 + pf(u, v, 6, 6, 4, 61) * .8 + peb;
}, 6);
await normalMap('water.webp', 512, (u, v) => {
  const wx = pf(u, v, 3, 3, 3, 1) * .09, wy = pf(u, v, 3, 3, 3, 7) * .09; let h = 0;
  for (const [f, a, s] of [[5, .5, 2], [9, .32, 3], [17, .18, 4], [31, .08, 5]]) h += a * (1 - Math.abs(pn((u + wx) * f, (v + wy) * f, f, f, s))) ** 2;
  return h;
}, 10);
// large soft colour variation + streaks
if (!only || only === 'macro.webp') { const N = 512, o = Buffer.alloc(N * N * 3); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const u = i / N, v = j / N, k = (j * N + i) * 3; o[k] = Math.min(255, Math.max(0, 127 + 200 * pf(u, v, 4, 4, 6, 3))); o[k + 1] = Math.min(255, Math.max(0, 127 + 190 * pf(u + pf(u, v, 4, 4, 2, 8) * .02, v, 40, 3, 4, 13))); o[k + 2] = Math.min(255, Math.max(0, 127 + 200 * pf(u, v, 11, 11, 5, 23))); } await sharp(o, { raw: { width: N, height: N, channels: 3 } }).webp({ quality: 85 }).toFile(out + 'macro.webp'); }

// ---- Sunset sky, upper half of a wrap-around picture. Stored as sqrt(colour/4).
if (!only || only === 'sky.webp') {
  const W = 4096, H = 1024, o = Buffer.alloc(W * H * 3);
  const nz = (x, y, s) => pn(x, y, 1 << 20, 1 << 20, s), f = (x, y, n, s) => { let a = .5, r = 0; for (let i = 0; i < n; i++) { r += a * nz(x + 5e4, y + 5e4, s + i); const t = x * 1.6 - y * 1.2; y = x * 1.2 + y * 1.6; x = t; a *= .52; } return r; };
  const cum = (x, y) => { const wx = f(x * .6, y * .6, 3, 71), wy = f(x * .6 + 9, y * .6, 3, 75); const b = f(x * .42 + 3.1, y * .42, 3, 40); return smooth(.02, .52, f(x * 1.1 + wx * .9, y * 1.9 + wy * .9, 8, 60) + b * .9 + .02); };
  const cir = (x, y) => { const w = f(x * .3, y * .3, 3, 5); return smooth(-.12, .55, f(x * .35 + w * 1.6, y * 1.7 + w * 2.2, 7, 20)); };
  const mix3 = (a, b, t) => a.map((v, i) => lerp(v, b[i], t)), sh = Math.hypot(SUN[0], SUN[2]), sx = SUN[0] / sh, sz = SUN[2] / sh;
  for (let j = 0; j < H; j++) {
    const e = ((1 - (j + .5) / H) ** 1.35) * Math.PI / 2, y = Math.sin(e), ce = Math.cos(e); // more rows near the horizon
    for (let i = 0; i < W; i++) {
      const a = (i + .5) / W * 2 * Math.PI, dx = ce * Math.sin(a), dz = ce * Math.cos(a), mu = dx * SUN[0] + y * SUN[1] + dz * SUN[2], side = (dx * sx + dz * sz) / Math.max(ce, 1e-4) * .5 + .5;
      const hor = mix3([.62, .36, .46], [2.05, .78, .24], side ** 2.2), mid = mix3([.27, .25, .46], [1.05, .52, .36], side ** 2.6), zen = [.075, .125, .30];
      let c = mix3(hor, mid, smooth(0, .30, y)); c = mix3(c, zen, smooth(.1, .92, y));
      const glow = Math.exp((mu - 1) * 9) * .75 + Math.exp((mu - 1) * 70) * 1.5; c = c.map((v, k) => v + glow * [1.35, .72, .27][k]);
      const vis = smooth(.015, .10, y);
      // high thin cloud
      { const p = 1.6 / (y + .10), x = dx * p, z = dz * p, u = x * sx + z * sz, v = x * -sz + z * sx, d = cir(v * .9, u * .9) * .72 * vis; const lit = mix3([.62, .38, .46], [2.7, 1.25, .62], smooth(.1, 1, side) * .8 + Math.exp((mu - 1) * 6) * .4); c = mix3(c, lit, d); }
      // low lumpy cloud, lit underneath and along the edge that faces the sun
      { const p = .95 / (y + .13), x = dx * p, z = dz * p, d = cum(x * 1.3, z * 1.3); if (d > 0) { const d2 = cum((x + sx * .13) * 1.3, (z + sz * .13) * 1.3), d3 = cum((x + sx * .3) * 1.3, (z + sz * .3) * 1.3), t = Math.exp(-(d2 * 1.5 + d3 * 1.1)), thin = 1 - smooth(.25, 1, d); const warm = mix3([.95, .42, .40], [3.3, 1.35, .48], side ** 1.4), dark = mix3([.24, .19, .33], [.62, .30, .30], side); c = mix3(c, mix3(dark, warm, Math.min(1, t * .95 + thin * .35)), smooth(0, .55, d) * .94 * vis); } }
      const k = (j * W + i) * 3; for (let q = 0; q < 3; q++) o[k + q] = Math.min(255, 255 * Math.sqrt(c[q] / 4) + Math.random() - .5);
    }
  }
  await sharp(o, { raw: { width: W, height: H, channels: 3 } }).webp({ quality: 90 }).toFile(out + 'sky.webp'); console.log('sky');
}
