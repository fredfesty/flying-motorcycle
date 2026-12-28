// Draws the canyon. Heavy light work is baked (tools/bake.mjs), so each pixel
// stays cheap enough for a Quest 3: no live shadows and no post effects.
import * as THREE from 'three';
import { buildRelics, buildBirds } from './relics.js';
import { SUN, LENGTH, trackAt, nearest, height, clamp } from './world.js';

export const U = { // shared by every material
  uSun: { value: new THREE.Vector3(...SUN) }, uTime: { value: 0 }, uBike: { value: new THREE.Vector3() }, uBikeOn: { value: 1 },
  uRock: { value: null }, uSand: { value: null }, uWater: { value: null }, uMacro: { value: null }, uSky: { value: null }, uBands: { value: null },
};
const COMMON = /* glsl */`
uniform vec3 uSun; uniform float uTime; uniform vec3 uBike; uniform float uBikeOn;
const vec3 SUNC = vec3(3.9, 1.95, .86), SKYC = vec3(.36, .37, .60), BOUN = vec3(1.0, .44, .24);
vec3 haze(vec3 d){ float s = dot(normalize(d.xz + 1e-5), normalize(uSun.xz)) * .5 + .5; return mix(vec3(.62,.36,.46), vec3(2.05,.78,.24), pow(s, 2.2)); }
vec3 fog(vec3 c, vec3 P, vec3 cam){ vec3 v = P - cam; float d = length(v); v /= d; float m = max(dot(v, uSun), 0.);
  float f = 1. - exp(-pow(d * .00125, 1.15) * (1. + .5 * m * m) * exp(-max(P.y, 0.) * .003)); return mix(c, haze(v) * .82, f); }
float bikeShade(vec3 P){ vec3 q = uBike - P; float t = dot(q, uSun); vec3 o = q - uSun * t; float w = 1.15 + t * .012; return t > 0. ? 1. - .8 * uBikeOn * (1. - smoothstep(w * .35, w * 1.25, length(o))) : 1.; }
`;
const TAIL = `\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n`;
export const mat = (o) => new THREE.ShaderMaterial({ ...o, uniforms: { ...U, ...(o.uniforms || {}) }, fragmentShader: COMMON + o.fragmentShader.replace('#END', TAIL), vertexShader: COMMON + o.vertexShader });

// ------------------------------------------------------------------ loading
async function texture(url, { repeat = true, mip = true, aniso = 4 } = {}) {
  const t = await new THREE.TextureLoader().loadAsync(url);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = mip; t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.anisotropy = aniso; t.colorSpace = THREE.NoColorSpace; return t;
}
async function bytes(url, onPart) {
  const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status);
  const rd = r.body.getReader(), parts = []; let n = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; onPart(n); }
  const o = new Uint8Array(n); let k = 0; for (const p of parts) { o.set(p, k); k += p.length; } return o.buffer;
}
export async function loadAll(base, progress) {
  const v = '?v=' + (new URL(import.meta.url).searchParams.get('v') || ''); // same version tag as the code
  const meta = await (await fetch(base + 'canyon.json' + v)).json();
  const [bin, rock, sand, water, macro, sky] = await Promise.all([bytes(base + 'canyon.bin' + v, n => progress(n / 5.4e6)), texture(base + 'rock.webp' + v, { aniso: 4 }), texture(base + 'sand.webp' + v, { aniso: 4 }), texture(base + 'water.webp' + v), texture(base + 'macro.webp' + v), texture(base + 'sky.webp' + v, { mip: false, repeat: false })]);
  sky.wrapS = THREE.RepeatWrapping; U.uRock.value = rock; U.uSand.value = sand; U.uWater.value = water; U.uMacro.value = macro; U.uSky.value = sky; U.uBands.value = bands();
  return { meta, bin };
}
function bands() { // the coloured rock layers, bottom to top
  const N = 512, d = new Uint8Array(N * 4), S = [[0, .30, .105, .055], [.05, .40, .135, .065], [.09, .52, .20, .09], [.12, .36, .11, .055], [.17, .55, .20, .085], [.2, .66, .36, .20], [.215, .50, .17, .075], [.28, .42, .12, .055], [.33, .62, .25, .11], [.36, .74, .47, .29], [.375, .56, .20, .09], [.44, .46, .135, .06], [.5, .60, .235, .10], [.53, .36, .10, .05], [.58, .58, .22, .10], [.62, .78, .52, .34], [.645, .60, .24, .11], [.72, .50, .16, .07], [.8, .66, .33, .17], [.88, .55, .21, .10], [1, .64, .34, .19]];
  for (let i = 0; i < N; i++) { const t = i / (N - 1); let k = 0; while (k < S.length - 2 && S[k + 1][0] < t) k++; let f = clamp((t - S[k][0]) / (S[k + 1][0] - S[k][0]), 0, 1); f = f * f * (3 - 2 * f); const j = 1 + .16 * Math.sin(i * 1.9) * Math.sin(i * .37); for (let c = 0; c < 3; c++) d[i * 4 + c] = 255 * Math.sqrt(clamp((S[k][c + 1] * (1 - f) + S[k + 1][c + 1] * f) * j, 0, 1)); d[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(d, 1, N); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.wrapT = THREE.MirroredRepeatWrapping; t.needsUpdate = true; return t;
}

// ------------------------------------------------------------------ rock and sand
const rockMat = () => mat({
  vertexShader: `attribute vec3 light; varying vec3 vP, vN, vL; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; vN = normal; vL = light; gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragmentShader: /* glsl */`
uniform sampler2D uRock, uSand, uMacro, uBands; varying vec3 vP, vN, vL;
void main(){
  vec3 N = normalize(vN), V = cameraPosition - vP; float dist = length(V); V /= dist;
  vec3 w = pow(abs(N), vec3(4.)); w /= w.x + w.y + w.z;
  vec3 mac = texture2D(uMacro, vP.xz * .0045).rgb;
  float steep = 1. - smoothstep(.70, .88, N.y + (mac.b - .5) * .16);
  // walls: the same picture from two sides, blended
  vec2 uz = vec2(vP.z, vP.y) * .085, ux = vec2(vP.x, vP.y) * .085;
  float bw = smoothstep(.3, .7, w.x / (w.x + w.z + 1e-4));
  vec3 r = mix(texture2D(uRock, ux).rgb, texture2D(uRock, uz).rgb, bw);
  vec3 big = mix(texture2D(uRock, ux * .19).rgb, texture2D(uRock, uz * .19).rgb, bw);
  float near = 1. - smoothstep(30., 170., dist);
  vec2 sl = (r.rg * 2. - 1.) * (.45 + .75 * near) + (big.rg * 2. - 1.) * .8;
  vec3 T = normalize(vec3(N.z, 0., -N.x) + 1e-4); T *= mix(sign(N.z + 1e-5), -sign(N.x + 1e-5), bw);
  vec3 Nr = normalize(N + T * sl.x + vec3(0., 1., 0.) * sl.y);
  float bend = (mac.r - .5) * 13. + (big.b - .5) * 7. + (r.b - .5) * 2.2;
  vec3 rock = texture2D(uBands, vec2(.5, (vP.y + bend) / 104.)).rgb; rock *= rock;
  float streak = texture2D(uMacro, vec2((vP.x * .8 + vP.z * .6) * .02, vP.y * .0035)).g;
  rock *= mix(1., .46, smoothstep(.55, .86, streak) * .8); rock *= .50 + .95 * r.b * mix(.75, 1.2, big.b);
  // sand
  vec3 s = texture2D(uSand, vP.xz * .16).rgb; vec3 s2 = texture2D(uSand, vP.zx * .021).rgb;
  vec3 sand = mix(vec3(.50, .235, .12), vec3(.68, .39, .215), smoothstep(.25, .75, mac.r + (s2.b - .5) * .7)); sand *= .50 + .92 * s.b; sand = mix(sand, vec3(.36, .165, .095) * (.55 + s.b), smoothstep(.50, .70, s2.b * .55 + mac.b * .55) * .7);
  float wet = 1. - smoothstep(.12, 1.25, vP.y + (s2.b - .5) * .7); sand *= mix(1., .36, wet);
  vec3 Ns = normalize(N + vec3(s.r * 2. - 1., 0., s.g * 2. - 1.) * (.30 + .32 * near) + vec3(s2.r * 2. - 1., 0., s2.g * 2. - 1.) * .55);
  float k = smoothstep(.32, .68, steep + (r.b - .5) * .55);
  vec3 alb = mix(sand, rock, k), n = normalize(mix(Ns, Nr, k));
  float sun = smoothstep(.12, .88, vL.r) * max(dot(n, uSun), 0.) * bikeShade(vP);
  float cav = mix(1., .45 + .9 * r.b, k * near);
  vec3 L = SUNC * sun + (SKYC * vL.g * (.62 + .38 * n.y) * 1.15 + BOUN * vL.b * (1. - .25 * n.y) * 1.25 + vec3(.030, .024, .030)) * cav;
  vec3 c = alb * L;
  float sp = pow(max(dot(n, normalize(uSun + V)), 0.), mix(22., 90., wet)); c += SUNC * vL.r * sp * mix(.018, .35, wet * (1. - k)) ;
  c += haze(reflect(-V, n)) * wet * (1. - k) * .22 * pow(1. - max(dot(n, V), 0.), 3.) * vL.g;
  gl_FragColor = vec4(fog(c, vP, cameraPosition), 1.); #END
}` });

function buildRock(scene, meta, bin) {
  const m = rockMat(), stats = [], R = meta.rows, C = meta.cols; const thin = k => { const I = []; for (let r = 0; r < R; r += k) for (let c = 0; c < C - 1; c++) { const a = r * C + c, b = a + C * k; I.push(a, a + 1, b, a + 1, b + 1, b); } return new THREE.BufferAttribute(new Uint16Array(I), 1); }, half = thin(2), quarter = thin(5); const near = new THREE.BufferAttribute(new Uint16Array(bin, meta.nearIdx, meta.nearNi), 1);
  for (const c of meta.chunks) {
    const g = new THREE.BufferGeometry(), ib = (T, at, n, norm) => new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new T(bin, at, n * 4), 4), 3, 0, norm);
    g.setAttribute('position', ib(Int16Array, c.pos, c.n, false)); g.setAttribute('normal', ib(Int8Array, c.nor, c.n, true)); g.setAttribute('light', ib(Uint8Array, c.col, c.n, true));
    g.setIndex(c.idx !== undefined ? new THREE.BufferAttribute(new Uint16Array(bin, c.idx, c.ni), 1) : near);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), c.r * c.q);
    const o = new THREE.Mesh(g, m); o.position.set(...c.c); o.scale.setScalar(1 / c.q); o.updateMatrixWorld(); o.matrixAutoUpdate = false; o.renderOrder = c.kind === 'far' ? 3 : 1; o.userData = c.kind === 'near' ? { lod: [near, half, quarter], c: o.position } : {}; scene.add(o); stats.push(o);
  }
  return stats;
}

// ------------------------------------------------------------------ sky
function buildSky(scene) {
  const g = new THREE.SphereGeometry(1, 48, 24), m = mat({ depthWrite: false, side: THREE.BackSide,
    vertexShader: `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position * 100., 1.); gl_Position = p.xyww; }`,
    fragmentShader: `uniform sampler2D uSky; varying vec3 vD; void main(){ vec3 d = normalize(vD); float e = asin(clamp(d.y, 0., 1.)) / 1.5707963;
 vec3 c = texture2D(uSky, vec2(atan(d.x, d.z) / 6.2831853, clamp(pow(e, .7407), .003, .997))).rgb; c = c * c * 4.;
 float m = dot(d, uSun); c += vec3(9., 5.2, 2.2) * smoothstep(.99955, .99975, m) + vec3(2.2, 1.1, .4) * exp((m - 1.) * 900.) + vec3(.5, .24, .08) * exp((m - 1.) * 60.);
 c = mix(haze(d) * .82, c, smoothstep(-.01, .07, d.y));
 c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) * .006; gl_FragColor = vec4(c, 1.); #END }` });
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 5; scene.add(o); return o;
}

// ------------------------------------------------------------------ river
function buildRiver(scene, sunny) {
  const R = Math.round(LENGTH / 4), C = 11, P = [], A = [], D = [], I = [], reps = Math.round(LENGTH / 9);
  for (let r = 0; r <= R; r++) { const s = r / R * LENGTH, p = trackAt(s); for (let c = 0; c < C; c++) { const o = (c / (C - 1) * 2 - 1) * 26, x = p.x - p.dz * o, z = p.z + p.dx * o; P.push(x, 0, z); A.push(o / 9, r / R * reps, p.dx, p.dz); D.push(-height(x, z), sunny(x, z, 0)); } }
  for (let r = 0; r < R; r++) for (let c = 0; c < C - 1; c++) { const a = r * C + c, b = a + C; I.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('flow', new THREE.Float32BufferAttribute(A, 4)); g.setAttribute('info', new THREE.Float32BufferAttribute(D, 2)); g.setIndex(I);
  const m = mat({ side: THREE.DoubleSide,
    vertexShader: `attribute vec4 flow; attribute vec2 info; varying vec4 vF; varying vec2 vI; varying vec3 vP; void main(){ vF = flow; vI = info; vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`,
    fragmentShader: /* glsl */`
uniform sampler2D uWater, uSky, uBands; varying vec4 vF; varying vec2 vI; varying vec3 vP;
void main(){
  vec3 V = vP - cameraPosition; float dist = length(V); V /= dist; vec2 u = vF.xy, along = normalize(vF.zw);
  vec3 a = texture2D(uWater, u * vec2(1., .5) - vec2(0., uTime * .11)).rgb, b = texture2D(uWater, u * vec2(2.3, 1.) + vec2(.37, -uTime * .27)).rgb;
  vec2 s = ((a.rg + b.rg) - 1.) * .30 / (1. + dist * .012);
  vec3 N = normalize(vec3(-along.y * s.x - along.x * s.y, 1., along.x * s.x - along.y * s.y));
  vec3 R = reflect(V, N); R.y = abs(R.y) + .01;
  float fr = .03 + .97 * pow(1. - max(dot(-V, N), 0.), 5.);
  // mirror: does the reflected ray meet a canyon wall or the open sky?
  vec2 side = vec2(-along.y, along.x); float across = dot(R.xz, side), gap = (across > 0. ? 58. - vF.x * 9. : 58. + vF.x * 9.), hit = R.y / max(abs(across), .05) * gap;
  float e = asin(clamp(R.y, 0., 1.)) / 1.5707963; vec3 sky = texture2D(uSky, vec2(atan(R.x, R.z) / 6.2831853, clamp(pow(e, .7407), .003, .997))).rgb; sky = sky * sky * 4.;
  vec3 wall = texture2D(uBands, vec2(.5, hit / 104.)).rgb; wall *= wall; float lit = max(-dot(side, uSun.xz) * sign(across), 0.) * smoothstep(12., 50., hit);
  wall *= SUNC * lit * 1.1 + vec3(.42, .27, .30);
  vec3 refl = mix(wall, sky, smoothstep(62., 76., hit + (a.b - .5) * 10.));
  float depth = max(vI.x, 0.); vec3 bed = mix(vec3(.115, .085, .055), vec3(.012, .045, .047), 1. - exp(-depth * 1.1)) * (vec3(.5) + SUNC * vI.y * .16);
  vec3 c = mix(bed, refl, clamp(fr + .10, 0., 1.)); c += SUNC * vI.y * 5. * pow(max(dot(R, uSun), 0.), 420.) * bikeShade(vP);
  float foam = smoothstep(.62, .9, b.b * .6 + a.b * .55 + (1. - smoothstep(0., .5, depth)) * .33) * .42; c = mix(c, vec3(.62, .55, .55) * (.45 + vI.y * 1.4), foam);
  c *= mix(1., bikeShade(vP), .5);
  gl_FragColor = vec4(fog(c, vP, cameraPosition), 1.); #END
}` });
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 2; scene.add(o); return o;
}

// ------------------------------------------------------------------ plants, stones, lamps
class Shape { constructor() { this.p = []; this.n = []; this.c = []; this.i = []; }
  v(p, n, c) { this.p.push(...p); this.n.push(...n); this.c.push(...c); return this.p.length / 3 - 1; }
  tube(pts, rad, sides, col, rib = 0) { // pts: [[x,y,z]...], rad(t)
    const b = this.p.length / 3, up = new THREE.Vector3(0, 0, 1), T = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3();
    pts.forEach((q, k) => { const a = pts[Math.max(0, k - 1)], z = pts[Math.min(pts.length - 1, k + 1)]; T.set(z[0] - a[0], z[1] - a[1], z[2] - a[2]).normalize(); X.crossVectors(T, up).normalize(); Y.crossVectors(X, T); const r = rad(k / (pts.length - 1));
      for (let j = 0; j < sides; j++) { const w = j / sides * 6.28318, g = rib && j % 2 ? 1 - rib : 1, cs = Math.cos(w), sn = Math.sin(w), n = [X.x * cs + Y.x * sn, X.y * cs + Y.y * sn, X.z * cs + Y.z * sn], end = k === pts.length - 1 ? .85 : 0; this.v(q.map((e, h) => e + n[h] * r * g), n.map((e, h) => e * (1 - end) + [T.x, T.y, T.z][h] * end), col.map(e => e * (rib && j % 2 ? .52 : 1))); } });
    for (let k = 0; k < pts.length - 1; k++) for (let j = 0; j < sides; j++) { const a = b + k * sides + j, c = b + k * sides + (j + 1) % sides; this.i.push(a, a + sides, c, c, a + sides, c + sides); }
    const e = b + (pts.length - 1) * sides; for (let j = 1; j < sides - 1; j++) this.i.push(e, e + j + 1, e + j); return this; }
  box(cx, cy, cz, sx, sy, sz, col) { const g = new THREE.BoxGeometry(sx, sy, sz).translate(cx, cy, cz), b = this.p.length / 3; this.p.push(...g.attributes.position.array); this.n.push(...g.attributes.normal.array); for (let i = 0; i < 24; i++) this.c.push(...col); for (const i of g.index.array) this.i.push(b + i); return this; }
  geo(G = THREE.BufferGeometry) { const g = new G(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); return g; } }
let sd = 5; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
const dome = r => t => r * (t > .86 ? Math.sqrt(Math.max(.02, 1 - ((t - .86) / .14) ** 2)) : .86 + .14 * Math.sin(t * 2.6));
function shapes() {
  const o = {}, gr = [.125, .185, .085];
  for (const lo of [false, true]) { const s = new Shape(), sd1 = lo ? 6 : 16, sd2 = lo ? 5 : 12, rb = lo ? 0 : .22, gr = lo ? [.095, .14, .065] : [.125, .185, .085], col = h => Array.from({ length: 12 }, (_, k) => [.05 * Math.sin(k * .5), h * (k < 9 ? k / 9 * .88 : .88 + (k - 8) / 3 * .12), 0]);
    s.tube(lo ? col(5.2).filter((_, k) => k % 4 === 0 || k > 9) : col(5.2), dome(.27), sd1, gr, rb);
    const arm = (a, y, out, up) => { const p = []; for (let k = 0; k <= 5; k++) { const w = k / 5 * 1.571; p.push([Math.cos(a) * (.2 + out * Math.sin(w)), y + out * (1 - Math.cos(w)) * .8, Math.sin(a) * (.2 + out * Math.sin(w))]); } const l = p[5]; for (const f of [.4, .8, .92, 1]) p.push([l[0], l[1] + up * f, l[2]]); s.tube(p, t => .17 * (t > .85 ? Math.sqrt(Math.max(.03, 1 - ((t - .85) / .15) ** 2)) : 1), sd2, gr, rb); };
    arm(.3, 1.9, .72, 1.7); arm(3.3, 2.5, .62, 1.2); o[lo ? 'saguaroLow' : 'saguaro'] = s; }
  for (const lo of [false, true]) { const s = new Shape(); for (const [x, z, r] of [[0, 0, .38], [.5, .18, .26], [-.28, .42, .22]]) s.tube((lo ? [0, .55, 1] : [0, .25, .55, .8, .95, 1]).map(k => [x, k * r * 1.9, z]), t => r * Math.sqrt(Math.max(.02, 1 - (t * .98 - .32) ** 2 / .46)), lo ? 6 : 16, [.16, .20, .08], lo ? 0 : .2); for (let k = 0; k < (lo ? 0 : 6); k++) s.box(Math.cos(k) * .1, .73, Math.sin(k) * .1, .07, .07, .07, [.75, .12, .20]); o[lo ? 'barrelLow' : 'barrel'] = s; }
  const blade = (s, x, z, dx, dz, h, w, c, bend, y0 = 0) => { const l = Math.hypot(dx, dz) || 1, px = -dz / l * w, pz = dx / l * w, n = [dx * .5, .8, dz * .5], a = s.v([x - px, y0, z - pz], n, c.map(e => e * .45)), b = s.v([x + px, y0, z + pz], n, c.map(e => e * .45)), m = s.v([x + dx * .45 - px * .7, y0 + h * .62, z + dz * .45 - pz * .7], n, c), q = s.v([x + dx * .45 + px * .7, y0 + h * .62, z + dz * .45 + pz * .7], n, c), t = s.v([x + dx * bend, y0 + h, z + dz * bend], n, c.map(e => e * 1.35)); s.i.push(a, b, m, b, q, m, m, q, t); };
  for (const [nm, cnt, wd] of [['grass', 26, 1], ['grassLow', 8, 2.2]]) { const s = new Shape(); for (let k = 0; k < cnt; k++) { const a = rnd() * 6.283, d = .25 + rnd() * .35; blade(s, Math.cos(a) * .08, Math.sin(a) * .08, Math.cos(a) * d, Math.sin(a) * d, .45 + rnd() * .4, (.02 + rnd() * .012) * wd, [.46, .33, .13], 1.1); } o[nm] = s; }
  for (const [nm, cnt, wd] of [['shrub', 96, 1], ['shrubLow', 32, 1.75]]) { const s = new Shape(); if (nm === 'shrub') for (let k = 0; k < 7; k++) { const a = k * .9, l = .3 + rnd() * .2; s.tube([[0, 0, 0], [Math.cos(a) * l * .5, .3, Math.sin(a) * l * .5], [Math.cos(a) * l, .55, Math.sin(a) * l]], t => .022 * (1.2 - t), 3, [.16, .10, .06]); }
    for (let k = 0; k < cnt; k++) { const u = rnd() * 2 - 1, a = rnd() * 6.283, q = Math.sqrt(1 - u * u), r = .42 + rnd() * .16, n = [q * Math.cos(a), u * .75 + .15, q * Math.sin(a)], c = [n[0] * r, .5 + n[1] * r * .85, n[2] * r], w = (.085 + rnd() * .06) * wd, t = rnd() * 6.28, g = .55 + .6 * (n[1] * .5 + .5) * (0.7 + rnd() * .5), col = [.175 * g, .20 * g, .10 * g], e = [Math.cos(t), Math.sin(t)]; const X = [-Math.sin(a), 0, Math.cos(a)], Y = [-Math.cos(a) * u, q, -Math.sin(a) * u], pt = (i, j) => c.map((v, h) => v + X[h] * i * w + Y[h] * j * w + n[h] * Math.abs(j) * .02), i0 = s.v(pt(-e[0], -e[1]), n, col), i1 = s.v(pt(e[1] * .55, -e[0] * .55), n, col), i2 = s.v(pt(e[0], e[1]), n, col.map(v => v * 1.3)), i3 = s.v(pt(-e[1] * .55, e[0] * .55), n, col); s.i.push(i0, i1, i2, i0, i2, i3); } o[nm] = s; }
  const stone = (det, fl, seed) => { const g = new THREE.IcosahedronGeometry(1, det), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(p, i); let k = 1; for (const [a, b, c, d] of [[1, .2, .3, .72], [-.7, .5, .4, .7], [.1, 1, -.2, .62], [.2, -.1, -1, .74], [-.3, .4, -.8, .78], [.6, .5, .8, .76], [-.9, -.1, .4, .8]]) { const l = Math.hypot(a, b, c), q = (v.x * a + v.y * b * seed + v.z * c) / l; if (q > d) k = Math.min(k, d / q); } k *= 1 + .05 * Math.sin(v.x * 9 + seed) * Math.sin(v.z * 8 + v.y * 7); v.multiplyScalar(k); p.setXYZ(i, v.x, v.y * fl, v.z * (.8 + .1 * seed)); } g.computeVertexNormals(); const s = new Shape(); s.p = [...p.array]; s.n = [...g.attributes.normal.array]; for (let i = 0; i < p.count; i++) { const h = .75 + .3 * Math.max(0, s.n[i * 3 + 1]); s.c.push(.47 * h, .205 * h, .115 * h); s.i.push(i); } return s; };
  o.rock = stone(1, .68, 1); o.rockLow = stone(0, .68, 1); o.boulder = stone(3, .8, .8); o.boulderLow = stone(1, .8, .8);
  o.lamp = new Shape().tube([[0, -.3, 0], [0, 1.5, 0]], () => .045, 6, [.06, .06, .07]).box(0, 1.68, 0, .2, .36, .2, [9, 4.2, 1.1]).box(0, 1.88, 0, .28, .05, .28, [.05, .05, .06]);
  return o;
}
const plantMat = (inst, sway, small, cut) => mat({ side: THREE.DoubleSide,
  vertexShader: `${inst ? 'attribute vec4 iPos; attribute vec4 iLit;' : 'uniform vec3 uLit;'} attribute vec3 color; varying vec3 vP, vN, vC, vL;
void main(){ vec3 p = position, n = normal; vC = color;
${inst ? `float c = cos(iPos.w), s = sin(iPos.w), k = iLit.x; float d = distance(iPos.xyz, cameraPosition); k *= 1. - smoothstep(${sway ? '150., 210.' : small ? '200., 250.' : '620., 700.'}, d); ${cut ? `k *= ${cut > 0 ? `step(d, ${cut.toFixed(1)})` : `step(${(-cut).toFixed(1)}, d)`};` : ''}
 p = vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z) * k; n = vec3(c * n.x + s * n.z, n.y, -s * n.x + c * n.z); p += iPos.xyz; vL = iLit.yzw;
 ${sway ? `float h = position.y; vec3 q = iPos.xyz - uBike; float wash = exp(-dot(q, q) * .012) * uBikeOn; p.xz += (sin(uTime * 2.1 + iPos.x * .4 + iPos.z * .3) * .05 + wash * sin(uTime * 31. + iPos.x * 5.) * .07) * h * h; p.xz += normalize(q.xz + .01) * wash * .45 * h;` : ''}` : 'p = (modelMatrix * vec4(p, 1.)).xyz; n = mat3(modelMatrix) * n; vL = uLit;'}
 vP = p; vN = n; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
  fragmentShader: `varying vec3 vP, vN, vC, vL; void main(){ vec3 N = normalize(vN), V = normalize(cameraPosition - vP); float wrap = clamp(dot(N, uSun) * .8 + .2, 0., 1.);
 vec3 L = SUNC * vL.r * bikeShade(vP) * (wrap + ${sway ? '.55' : '.0'} * pow(max(dot(-V, uSun), 0.), 3.)) + SKYC * vL.g * (.65 + .35 * N.y) * 1.15 + BOUN * vL.b * 1.1 + .03;
 vec3 c = max(vC.r, max(vC.g, vC.b)) > 1.6 ? vC * .7 : vC * L; c += SUNC * vL.r * .05 * pow(1. - abs(dot(N, V)), 4.); gl_FragColor = vec4(fog(c, vP, cameraPosition), 1.); #END }` });

function buildPlants(scene, meta, bin) {
  const S = shapes(), list = [], close = [], seg = LENGTH / meta.nCanyon;
  for (const [k, info] of Object.entries(meta.scatter)) {
    const base = S[k].geo(), low = S[k + 'Low']?.geo(), d = new Float32Array(bin, info.at, info.n * 9), sway = k === 'shrub' || k === 'grass', small = k === 'rock' || k === 'barrel', R = low ? { saguaro: 75, boulder: 70, shrub: 38, grass: 30, rock: 34, barrel: 38 }[k] : 0;
    const m = plantMat(true, sway, small, -R), far = sway ? 210 : small ? 250 : 700; let a = 0;
    const make = (src, iP, iL, n) => { const g = new THREE.InstancedBufferGeometry(); g.index = src.index; for (const t of ['position', 'normal', 'color']) g.setAttribute(t, src.attributes[t]); g.setAttribute('iPos', iP); g.setAttribute('iLit', iL); g.instanceCount = n; return g; }, mine = [];
    while (a < info.n) {
      const b0 = Math.floor(d[a * 9 + 8] / seg); let b = a; while (b < info.n && Math.floor(d[b * 9 + 8] / seg) === b0) b++;
      const n = b - a, P = new Float32Array(n * 4), L = new Float32Array(n * 4), box = new THREE.Box3(), v = new THREE.Vector3();
      for (let i = 0; i < n; i++) { const q = (a + i) * 9; P.set([d[q], d[q + 1], d[q + 2], d[q + 3]], i * 4); L.set([d[q + 4], d[q + 5] / 255, d[q + 6] / 255, d[q + 7] / 255], i * 4); box.expandByPoint(v.set(d[q], d[q + 1], d[q + 2])); }
      const g = make(low || base, new THREE.InstancedBufferAttribute(P, 4), new THREE.InstancedBufferAttribute(L, 4), n); g.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); g.boundingSphere.radius += 6;
      const o = new THREE.Mesh(g, m); o.matrixAutoUpdate = false; o.renderOrder = 0; o.userData = { seg: Math.min(b0, meta.nCanyon - 1), far, c: g.boundingSphere.center, r: g.boundingSphere.radius, P, L, n }; scene.add(o); list.push(o); mine.push(o); a = b;
    }
    if (low) { // the detailed copies: only those near the rider, refreshed as you move
      const N = 500, iP = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4), iL = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); iP.setUsage(THREE.DynamicDrawUsage); iL.setUsage(THREE.DynamicDrawUsage);
      const g = make(base, iP, iL, 0), o = new THREE.Mesh(g, plantMat(true, sway, small, R)); o.frustumCulled = false; o.matrixAutoUpdate = false; o.renderOrder = 0; scene.add(o); close.push({ g, iP, iL, mine, R: R + 7, N, o });
    }
  }
  return { list, close };
}
function refreshClose(close, eye, fx, fz) { // fx,fz: where the rider looks. Things well behind are skipped
  for (const q of close) { let n = 0; for (const o of q.mine) { const u = o.userData; if (Math.hypot(u.c.x - eye.x, u.c.z - eye.z) - u.r > q.R) continue;
      for (let i = 0; i < u.n && n < q.N; i++) { const k = i * 4, x = u.P[k] - eye.x, y = u.P[k + 1] - eye.y, z = u.P[k + 2] - eye.z; if (x * x + y * y + z * z > q.R * q.R || x * fx + z * fz < -9) continue; for (let c = 0; c < 4; c++) { q.iP.array[n * 4 + c] = u.P[k + c]; q.iL.array[n * 4 + c] = u.L[k + c]; } n++; } }
    q.g.instanceCount = n; q.o.visible = n > 0; for (const a of [q.iP, q.iL]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; } }
}
/** Start gate and take-off pad. */
export function buildGate(scene, sunny, PAD) {
  const p = trackAt(0), s = new Shape(), dark = [.07, .07, .085], W = 27, H = 27;
  for (const g of [-1, 1]) { for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) s.tube([[g * W + x, -6, z], [g * W + x * .7, H, z * .7]], () => .13, 6, dark);
    for (let y = -2; y < H; y += 3) { for (const z of [-1, 1]) s.tube([[g * W - 1, y, z * .9], [g * W + 1, y + 3, z * .9]], () => .06, 4, dark); s.box(g * W, y, 0, 1.9, .08, 1.9, dark); }
    s.box(g * (W - 1.1), 9, 0, .12, 13, .3, [7, 2.6, .5]); }
  for (const y of [H, H - 4.2]) s.box(0, y, 0, W * 2 + 2, .3, 1.6, dark);
  const sq = 1.3, n = Math.floor(W * 2 / sq); for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) s.box((i - n / 2 + .5) * sq, H - 3.4 + j * sq, 0, sq, sq, .5, (i + j) % 2 ? [.02, .02, .025] : [.85, .82, .78]);
  s.box(0, H - 4.45, 0, W * 2, .12, .5, [8, 3.2, .6]);
  const m = plantMat(false, false); m.uniforms = { ...m.uniforms, uLit: { value: new THREE.Vector3(sunny(p.x, p.z, H), .9, .35) } };
  const o = new THREE.Mesh(s.geo(), m); o.position.set(p.x, 0, p.z); o.rotation.y = Math.atan2(-p.dx, -p.dz); scene.add(o);
  const q = new Shape(), R = PAD.r, conc = [.30, .25, .23];
  { const b = 40, ring = (r, y, c, ny = 1) => { const a = q.p.length / 3; for (let i = 0; i < b; i++) { const t = i / b * 6.28318; q.v([Math.cos(t) * r, y, Math.sin(t) * r], ny ? [0, 1, 0] : [Math.cos(t), 0, Math.sin(t)], c); } return a; }, join = (a, c) => { for (let i = 0; i < b; i++) { const j = (i + 1) % b; q.i.push(a + i, c + i, a + j, a + j, c + i, c + j); } };
    const rs = [[.01, conc], [1.9, conc], [1.9, [.8, .72, .6]], [2.2, [.8, .72, .6]], [2.2, conc], [R - .9, conc], [R - .9, [.85, .33, .06]], [R - .55, [.85, .33, .06]], [R - .55, conc], [R, conc]]; let pr = -1; for (const [r, c] of rs) { const k = ring(r, 0, c); if (pr >= 0) join(pr, k); pr = k; }
    join(ring(R, 0, dark, 0), ring(R, -.6, dark, 0)); for (let i = 0; i < 12; i++) { const t = i / 12 * 6.283; q.box(Math.cos(t) * (R - .25), .06, Math.sin(t) * (R - .25), .16, .12, .16, [8, 3.4, .8]); if (i % 3 === 0) q.tube([[Math.cos(t) * 4.5, -9, Math.sin(t) * 4.5], [Math.cos(t) * 4.5, -.3, Math.sin(t) * 4.5]], () => .3, 8, dark); } }
  const m2 = plantMat(false, false); m2.uniforms = { ...m2.uniforms, uLit: { value: new THREE.Vector3(sunny(PAD.x, PAD.z, PAD.y), .75, .35) } };
  const o2 = new THREE.Mesh(q.geo(), m2); o2.position.set(PAD.x, PAD.y, PAD.z); o2.rotation.y = PAD.yaw; scene.add(o2);
}
// ------------------------------------------------------------------ dust in the air: gives a feel of speed
function buildDust(scene) {
  const N = 420, g = new THREE.InstancedBufferGeometry(), a = new Float32Array(N * 4); for (let i = 0; i < a.length; i++) a[i] = rnd();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 2, 1, 3]); g.setAttribute('iR', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = N;
  const uniforms = { uEye: { value: new THREE.Vector3() }, uVel: { value: new THREE.Vector3() }, uLitUp: { value: 1 } };
  const m = mat({ uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `attribute vec4 iR; uniform vec3 uEye, uVel; varying vec2 vU; varying float vA; void main(){ vec3 B = vec3(44., 26., 44.); vec3 w = iR.xyz * B + vec3(uTime * .7, sin(uTime * .5 + iR.w * 20.) * .5, uTime * .4); vec3 p = uEye + mod(w - uEye, B) - B * .5;
 float sp = length(uVel); vec3 along = uVel / max(sp, .01) * (.018 + sp * .011); vec3 view = normalize(p - uEye), side = normalize(cross(along + vec3(0., .0001, 0.), view)); float d = distance(p, uEye);
 vec3 q = p + along * (position.y - .5) + side * position.x * (.007 + .008 * iR.w); vU = position.xy; vA = smoothstep(1.2, 4., d) * (1. - smoothstep(13., 21., d)) * (.3 + .7 * iR.w); gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.); }`,
    fragmentShader: `uniform float uLitUp; varying vec2 vU; varying float vA; void main(){ float a = (1. - abs(vU.x)) * sin(vU.y * 3.1416) * vA; gl_FragColor = vec4(mix(vec3(.30, .25, .30), vec3(1.5, .8, .4), uLitUp) * a * .5, 1.); #END }` });
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 8; scene.add(o); return uniforms;
}
export function buildWorld(scene, { meta, bin }, PAD) {
  const sh = meta.shade, map = new Uint8Array(bin, sh.at, sh.n * sh.m);
  /** 0 = in shadow, 1 = in sunshine */
  const sunny = (x, z, y) => { const u = clamp((x - sh.x) / sh.st, 0, sh.n - 1.01), v = clamp((z - sh.z) / sh.st, 0, sh.m - 1.01), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, o = j * sh.n + i, h = (map[o] * (1 - f) + map[o + 1] * f) * (1 - g) + (map[o + sh.n] * (1 - f) + map[o + sh.n + 1] * f) * g; return clamp((y - h) / 5 + .5, 0, 1); };
  const rock = buildRock(scene, meta, bin), sky = buildSky(scene); buildRiver(scene, sunny); const { list: plants, close } = buildPlants(scene, meta, bin), last = { x: 1e9, y: 0, z: 0, fx: 0, fz: 0 }, dust = buildDust(scene); buildGate(scene, sunny, PAD); const relics = buildRelics(scene, sunny), flock = buildBirds(scene, sunny);
  return { sunny, dust, sky, rock, plants, relics, flock, detail: 1,
    update(t, eye, fx, fz) { U.uTime.value = t; const at = nearest(eye.x, eye.z), see = eye.y < 60 && Math.abs(at.d) < 60 ? meta.vis[Math.floor(at.s / LENGTH * meta.nCanyon) % meta.nCanyon] : null;
      rock.forEach((o, i) => { const l = o.userData.lod; if (!l) return; o.visible = !see || see[i] === '1'; const d = o.position.distanceTo(eye) - 75; o.geometry.index = l[d < 170 ? 0 : d < 420 ? 1 : 2]; });
      for (const p of plants) { const c = p.userData, d = Math.hypot(c.c.x - eye.x, c.c.z - eye.z) - c.r; p.visible = d < c.far * this.detail && (!see || see[c.seg] === '1'); }
      for (const o of relics) { const u = o.userData; o.visible = Math.hypot(o.position.x - eye.x, o.position.z - eye.z) < u.r && (!see || see[Math.floor(u.s / LENGTH * meta.nCanyon) % meta.nCanyon] === '1'); }
      if (Math.hypot(eye.x - last.x, eye.y - last.y, eye.z - last.z) > 5 || fx * last.fx + fz * last.fz < .96) { Object.assign(last, { x: eye.x, y: eye.y, z: eye.z, fx, fz }); refreshClose(close, eye, fx, fz); } } };
}
