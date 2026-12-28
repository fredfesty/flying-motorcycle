// Things left in the canyon: wooden cabins, rusted cars, fences, and the birds.
import * as THREE from 'three';
import { PROPS, LENGTH, trackAt, height, noise, clamp } from './world.js';
import { mat } from './scenery.js';
import { hull } from './bike.js';

let sd = 77; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647, WOOD = 0, RUST = 1, PLAIN = 2;
/** Collects parts into one shape. Each point has a colour and a kind (wood, rusty metal, plain). */
class Kit {
  constructor() { this.p = []; this.n = []; this.c = []; this.i = []; this.m = new THREE.Matrix4(); }
  add(g, col, kind, m) { g = g.clone(); if (m) g.applyMatrix4(m); const b = this.p.length / 3, P = g.attributes.position, N = g.attributes.normal; for (let k = 0; k < P.count; k++) { this.p.push(P.getX(k), P.getY(k), P.getZ(k)); this.n.push(N.getX(k), N.getY(k), N.getZ(k)); this.c.push(...col, kind); } if (g.index) for (const k of g.index.array) this.i.push(b + k); else for (let k = 0; k < P.count; k++) this.i.push(b + k); return this; }
  box(x, y, z, sx, sy, sz, col, kind = WOOD, rx = 0, ry = 0, rz = 0) { if (kind === WOOD && sy > sx * 1.5 && sy > sz * 1.5) kind = .3; /* upright: grain runs up */ return this.add(new THREE.BoxGeometry(sx, sy, sz), col, kind, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1))); }
  geo(bend) { if (bend) for (let i = 0; i < this.p.length; i += 3) bend(this.p, i); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('paint', new THREE.Float32BufferAttribute(this.c, 4)); g.setIndex(this.i); g.computeBoundingSphere(); return g; }
}
const plank = () => { const v = .75 + rnd() * .5, w = rnd() * .03; return [(.235 + w) * v, .165 * v, .115 * v]; };

function cabin(look) {
  sd = 101 + look * 57; const k = new Kit(), W = 5.6, D = 4.4, H = 2.45, gone = [.05, .10, .19][look], dark = [.012, .010, .010], B = .205, rise = 1.45;
  k.box(0, -.95, 0, W - .1, 1.95, D - .1, [.20, .13, .10], PLAIN); k.box(0, .06, 0, W + .1, .1, D + .1, [.13, .09, .065]); // stone footing, floor
  k.box(0, 1.3, 0, W - .5, 2.3, D - .5, dark, PLAIN); // darkness inside
  for (const x of [-1, 1]) for (const z of [-1, 1]) k.box(x * W / 2, H / 2, z * D / 2, .17, H + .1, .17, plank());
  const wall = (len, holes, place) => { for (let y = .15; y < H; y += B) { let cuts = [[-len / 2, len / 2]]; for (const [a, b, lo, hi] of holes) if (y > lo && y < hi) cuts = cuts.flatMap(([u, v]) => b <= u || a >= v ? [[u, v]] : [[u, a], [b, v]].filter(q => q[1] - q[0] > .08)); for (const [u, v] of cuts) { if (rnd() < gone) continue; const short = rnd() < .13 ? rnd() * .5 : 0; place((u + v) / 2 - short / 2, y + B / 2, v - u - short, (rnd() - .5) * .012 + (rnd() < .07 ? (rnd() - .5) * .16 : 0)); } } };
  const door = [-.55, .5, 0, 2.05], w1 = [1.15, 2.05, 1, 1.85], w2 = [-2.15, -1.3, 1, 1.85];
  wall(W, [door, w1, w2], (x, y, l, t) => k.box(x, y, D / 2 + rnd() * .02, l, B - .018, .035, plank(), WOOD, 0, 0, t)); wall(W, [[.3, 1.4, 1, 1.85]], (x, y, l, t) => k.box(x, y, -D / 2 - rnd() * .02, l, B - .018, .035, plank(), WOOD, 0, 0, t));
  for (const g of [-1, 1]) wall(D, g > 0 ? [[-.5, .5, 1, 1.85]] : [], (z, y, l, t) => k.box(g * (W / 2 + rnd() * .02), y, z, .035, B - .018, l, plank(), WOOD, t));
  for (const [a, b, lo, hi] of [door, w1, w2]) { for (const x of [a, b]) k.box(x, (lo + hi) / 2 + .06, D / 2 + .04, .09, hi - lo + .1, .06, plank()); k.box((a + b) / 2, hi + .1, D / 2 + .04, b - a + .2, .1, .06, plank()); if (lo) { k.box((a + b) / 2, lo, D / 2 + .06, b - a + .24, .06, .14, plank()); k.box((a + b) / 2, 1.42, D / 2 + .05, b - a + .1, .13, .03, plank(), WOOD, 0, 0, .3 + rnd() * .3); } }
  k.box(-.62, 1.0, D / 2 + .42, .86, 1.9, .05, [.20, .135, .09], WOOD, .05, 1.05, -.05); // door hanging open
  for (const g of [-1, 1]) for (let y = 0; y < rise; y += B) { const l = D * (1 - y / rise) - .05; if (l > .25 && rnd() > gone) k.box(g * (W / 2 + .01), H + y + B / 2, 0, .035, B - .018, l, plank()); }
  const sl = Math.hypot(D / 2, rise), an = Math.atan2(rise, D / 2); // roof: beams, then sheets, some gone
  for (let x = -W / 2; x <= W / 2 + .01; x += W / 6) for (const g of [-1, 1]) k.box(x, H + rise / 2, g * D / 4, .08, .11, sl, [.13, .09, .065], WOOD, g * an);
  for (const g of [-1, 1]) for (let i = 0; i < 9; i++) for (let j = 0; j < 2; j++) { if (rnd() < gone * 1.7) continue; const f = (j + .5) / 2, x = (i + .5) / 9 * (W + .8) - W / 2 - .4, over = .32, L = (sl + over) / 2, t = f * (sl + over), tin = look !== 1 || i > 5; k.box(x, H + rise - t * Math.sin(an) + .10 + rnd() * .02, g * t * Math.cos(an), (W + .8) / 9 - .02, .028, L + .1, tin ? [.27, .12, .07] : plank(), tin ? RUST : WOOD, g * an + (rnd() < .1 ? .09 : 0), 0, (rnd() - .5) * .05); }
  k.box(0, H + rise + .13, 0, W + .7, .05, .26, [.2, .1, .06], RUST);
  for (let y = -.6; y < H + rise + .7; y += .27) for (const [x, z] of [[-.2, -.2], [.2, -.2], [-.2, .2], [.2, .2]]) k.box(-W / 2 - .42 + x + (rnd() - .5) * .05, y, -.7 + z + (rnd() - .5) * .05, .43, .26, .43, [.24 + rnd() * .1, .145 + rnd() * .05, .11 + rnd() * .03], PLAIN, 0, rnd() * .2); // chimney
  const po = 1.5; for (let i = 0; i < 26; i++) if (rnd() > gone) k.box(-W / 2 + (i + .5) * W / 26, .02, D / 2 + po / 2, W / 26 - .015, .06, po, plank()); k.box(0, -.95, D / 2 + po / 2 - .35, W - .5, 1.7, po - .75, [.025, .019, .017], PLAIN); for (let i = 0; i < 6; i++) k.box((i / 5 - .5) * (W - .15), -.95, D / 2 + po - .12, .14, 1.9, .14, plank()); k.box(0, -.12, D / 2 + po - .06, W, .17, .05, plank()); k.box(0, -.75, D / 2 + po - .06, W, .1, .04, plank(), WOOD, 0, 0, .05);
  [-1, -.33, .33, 1].forEach((u, i) => k.box(u * (W / 2 - .1), 1.05, D / 2 + po - .1, .11, 2.15, .11, plank(), WOOD, 0, 0, i === 1 && look ? .14 : 0)); k.box(0, 2.14, D / 2 + po - .1, W + .1, .11, .11, plank());
  for (let i = 0; i < 11; i++) if (rnd() > gone * 2) k.box((i + .5) / 11 * W - W / 2, 2.34, D / 2 + po / 2, W / 11 - .03, .03, po + .35, look === 1 ? plank() : [.27, .12, .07], look === 1 ? WOOD : RUST, .17);
  k.add(new THREE.CylinderGeometry(.29, .26, .85, 14), [.17, .11, .075], WOOD, new THREE.Matrix4().makeTranslation(2.2, .47, D / 2 + .5)); for (const y of [.2, .72]) k.add(new THREE.TorusGeometry(.295, .018, 5, 16).rotateX(Math.PI / 2), [.2, .09, .05], RUST, new THREE.Matrix4().makeTranslation(2.2, y, D / 2 + .5));
  const lean = [.012, -.05, .085][look]; return k.geo((p, i) => { const y = Math.max(0, p[i + 1]); p[i] += y * lean; p[i + 2] += y * y * lean * .12; });
}
function wheel(k, x, y, z, flat, off) { if (off) { k.add(new THREE.CylinderGeometry(.12, .12, .1, 12).rotateZ(Math.PI / 2), [.16, .07, .04], RUST, new THREE.Matrix4().makeTranslation(x, y, z)); return; } const m = new THREE.Matrix4().makeScale(1, flat ? .86 : 1, 1).setPosition(x, y - (flat ? .05 : 0), z); k.add(new THREE.TorusGeometry(.27, .095, 10, 22).rotateY(Math.PI / 2), [.035, .032, .032], PLAIN, m); k.add(new THREE.CylinderGeometry(.21, .21, .1, 18).rotateZ(Math.PI / 2), [.26, .12, .07], RUST, m); k.add(new THREE.SphereGeometry(.1, 10, 6).scale(.7, 1, 1), [.34, .3, .27], RUST, new THREE.Matrix4().makeTranslation(x + Math.sign(x) * .05, y, z)); }
function car(type, look) { // 1940s shapes: round nose, big mudguards. Front is -z
  sd = 303 + look * 91 + type.length; const k = new Kit(), pick = type === 'pickup', col = pick ? [[.10, .20, .19], [.33, .24, .13]][look] : [[.14, .19, .27], [.34, .30, .23]][look], rust = [.24, .10, .05], dark = [.010, .008, .008], H = (r, c, kind = RUST, x = 0) => k.add(hull(r, null, 24, 4).geometry, c, kind, new THREE.Matrix4().makeTranslation(x, 0, 0));
  H([[-2.12, .72, .20, .24, 3], [-2.02, .74, .33, .34, 3], [-1.7, .77, .42, .36, 3], [-1.1, .80, .56, .37, 3.4], [-.68, .82, .72, .38, 4]], col); // bonnet
  H([[-.8, .66, .74, .33, 5], [-.4, .68, .80, .40, 6], [pick ? .55 : 1.0, .68, .80, .40, 6], ...(pick ? [[.66, .66, .77, .36, 6]] : [[1.6, .70, .72, .37, 4], [2.05, .62, .55, .24, 3], [2.2, .56, .30, .10, 2.4]])], col); // body
  const z0 = -.62, z1 = pick ? .56 : 1.12; H([[z0 - .04, 1.12, .60, .16, 5], [z0 + .2, 1.25, .66, .29, 5], [z1 - .25, 1.25, .66, .29, 5], [z1, 1.1, .58, .16, 5]], dark, PLAIN); // dark windows
  H([[z0 + .10, 1.50, .50, .02, 4], [z0 + .22, 1.555, .635, .07, 5], [(z0 + z1) / 2, 1.575, .67, .085, 5], [z1 - .28, 1.55, .64, .075, 5], [z1 - .02, 1.40, .52, .03, 4]], look ? rust : col); // roof
  for (const g of [-1, 1]) { for (const [z, t] of [[z0 + .05, -.38], [(z0 + z1) / 2, 0], [z1 - .13, .3]]) k.box(g * .655, 1.29, z, .055, .58, .075, col, RUST, t, 0, g * .06);
    H([[-2.0, .52, .05, .06, 2.4], [-1.86, .60, .15, .17, 2.6], [-1.5, .68, .19, .21, 2.6], [-1.1, .60, .17, .19, 2.6], [-.75, .40, .13, .10, 2.6], [-.5, .33, .10, .04, 2.6]], look && g > 0 ? rust : col, RUST, g * .70); k.box(g * .80, .30, .1, .24, .045, 1.5, rust, RUST);
    H([[.72, .42, .07, .08, 2.4], [.98, .58, .15, .20, 2.6], [1.34, .64, .175, .23, 2.6], [1.7, .55, .14, .17, 2.6], [1.95, .42, .05, .06, 2.4]], g < 0 ? rust : col, RUST, g * .79);
    k.add(new THREE.SphereGeometry(.125, 14, 10), [.30, .20, .14], RUST, new THREE.Matrix4().makeTranslation(g * .60, .86, -1.86)); k.add(new THREE.CircleGeometry(.095, 14).rotateY(Math.PI), look ? dark : [.35, .33, .28], PLAIN, new THREE.Matrix4().makeTranslation(g * .60, .86, -1.99));
    wheel(k, g * .74, .34, -1.47, true, look === 1 && g > 0); wheel(k, g * .78, .34, 1.36, rnd() > .4, false); k.box(g * .815, .78, .08, .02, .03, .13, [.4, .33, .27], RUST); }
  for (let i = 0; i < 7; i++) k.box(0, .52 + i * .062, -2.115 + Math.abs(i - 3) * .006, .30 + (3 - Math.abs(i - 3)) * .03, .022, .05, [.33, .25, .2], RUST); k.box(0, .38, -2.24, 1.5, .11, .06, [.36, .25, .18], RUST, 0, 0, look ? .09 : .015);
  if (pick) { for (let i = 0; i < 8; i++) if (rnd() > .25) k.box(-.6 + i * .17, .60, 1.4, .15, .03, 1.5, plank()); for (const g of [-1, 1]) k.box(g * .67, .80, 1.4, .04, .40, 1.52, col, RUST); k.box(0, .80, .67, 1.34, .40, .04, col, RUST); k.box(0, look ? .52 : .80, look ? 2.33 : 2.15, 1.34, .40, .04, rust, RUST, look ? 1.35 : 0); } else k.box(0, .40, 2.27, 1.4, .1, .06, [.36, .25, .18], RUST, 0, 0, -.05);
  return k.geo();
}
const propMat = lit => mat({ side: THREE.DoubleSide, uniforms: { uLit: { value: lit } },
  vertexShader: `attribute vec4 paint; varying vec3 vP, vN, vO; varying vec4 vC; void main(){ vO = position; vC = paint; vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragmentShader: /* glsl */`uniform sampler2D uRock, uMacro; uniform vec3 uLit; varying vec3 vP, vN, vO; varying vec4 vC;
void main(){ vec3 V = normalize(cameraPosition - vP), N = normalize(vN); if (dot(N, V) < 0.) N = -N; vec3 a = vC.rgb;
  vec2 uv = vec2(vO.x + vO.z * .83, vO.y + vO.z * .21); vec3 t = texture2D(uRock, uv * .43).rgb; float g = texture2D(uMacro, vC.w > .2 ? vec2(uv.x * 2.3, vO.y * .045) : vec2(vO.y * 2.3 + vO.z * .31, uv.x * .045)).g, m = texture2D(uMacro, uv * .19 + vP.xz * .003).r;
  if (vC.w < .5) { a *= .45 + 1.0 * g; a = mix(a, vec3(dot(a, vec3(.4))) * vec3(1.25, 1.12, 1.), .35); }                // grey weathered wood
  else if (vC.w < 1.5) { float r = smoothstep(.40, .60, m * .75 + t.b * .5 - .06 - vO.y * .07); vec3 ru = mix(vec3(.055, .024, .016), vec3(.27, .095, .038), smoothstep(.15, .85, t.b * .6 + m * .4)); a = mix(a * (.75 + .6 * t.b), ru, r); }
  else a *= .6 + .7 * t.b;
  N = normalize(N + (vec3(t.r, t.g, .5) - .5) * .35); float ground = .45 + .55 * smoothstep(-.1, 1.1, vO.y);
  vec3 L = SUNC * uLit.r * max(dot(N, uSun), 0.) * bikeShade(vP) + (SKYC * uLit.g * (.62 + .38 * N.y) * 1.15 + BOUN * uLit.b * (1. - .3 * N.y) + .028) * ground; vec3 c = a * L;
  if (vC.w > .5 && vC.w < 1.5) c += SUNC * uLit.r * .10 * pow(max(dot(N, normalize(uSun + V)), 0.), 24.);
  gl_FragColor = vec4(fog(c, vP, cameraPosition), 1.); #END }` });

export function buildRelics(scene, sunny) {
  const shapes = {}, list = [];
  const put = (g, p, y, q, r) => { const o = new THREE.Mesh(g, propMat(new THREE.Vector3(sunny(p.x, p.z, y + 1.6), .72, .42))); o.position.set(p.x, y, p.z); o.quaternion.copy(q); o.updateMatrixWorld(); o.matrixAutoUpdate = false; o.userData = { s: p.s, r }; o.renderOrder = 0; scene.add(o); list.push(o); };
  const Y = new THREE.Vector3(0, 1, 0), turn = a => new THREE.Quaternion().setFromAxisAngle(Y, a);
  for (const p of PROPS) {
    const id = p.type + p.look, g = shapes[id] ??= p.type === 'cabin' ? cabin(p.look) : car(p.type, p.look);
    if (p.type === 'cabin') { put(g, p, p.y, turn(p.yaw), 520);
      const k = new Kit(), c = Math.cos(p.yaw), s = Math.sin(p.yaw); sd = Math.round(p.s) + 9; let old = null; // broken fence round the side, following the ground
      for (let i = 0; i < 11; i++) { const lx = 4.6 + Math.min(i, 5) * 1.75, lz = 3.6 - Math.max(0, i - 5) * 1.75, x = c * lx + s * lz, z = -s * lx + c * lz, h = height(p.x + x, p.z + z) - p.y; if (h + p.y < 1) { old = null; continue; } const tilt = (rnd() - .5) * .3, now = [x, h, z]; k.box(x, h + .45, z, .1, 1.3, .1, plank(), WOOD, tilt, rnd(), tilt * .7);
        if (old) for (const u of [.4, .82]) if (rnd() > .3) { const dx = x - old[0], dy = h - old[1], dz = z - old[2], l = Math.hypot(dx, dy, dz); k.box((x + old[0]) / 2, (h + old[1]) / 2 + u, (z + old[2]) / 2, l, .11, .035, plank(), WOOD, 0, Math.atan2(-dz, dx), Math.asin(dy / l) + (rnd() - .5) * .16); } old = now; }
      if (k.p.length) put(k.geo(), p, p.y, new THREE.Quaternion(), 260);
    } else { const e = 1.2, n = new THREE.Vector3(height(p.x - e, p.z) - height(p.x + e, p.z), 2 * e, height(p.x, p.z - e) - height(p.x, p.z + e)).normalize(), q = new THREE.Quaternion().setFromUnitVectors(Y, n).multiply(turn(p.yaw)).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(.03, 0, p.look ? .07 : -.03))); put(g, p, p.y - .14, q, 380); }
  }
  return list;
}

// ------------------------------------------------------------------ birds
export function buildBirds(scene, sunny) {
  const P = [], I = [], v = (x, y, z) => P.push(x, y, z) / 3 - 1, a = v(0, .02, -.42), b = v(.075, .03, -.12), c = v(-.075, .03, -.12), d = v(0, .10, -.10), e = v(0, -.06, -.08), f = v(.05, .02, .22), g = v(-.05, .02, .22), h = v(.13, .02, .50), i = v(-.13, .02, .50);
  I.push(a, b, d, a, d, c, a, e, b, a, c, e, b, f, d, d, f, g, d, g, c, b, e, f, e, g, f, c, g, e, f, h, i, f, i, g);
  for (const s of [-1, 1]) { const w = [[.05, -.17], [.05, .13], [.48, -.24], [.48, .10], [.80, -.13], [.84, .06], [1.0, .10]].map(([x, z]) => v(x * s, .03, z)), t = [[0, 2, 1], [1, 2, 3], [2, 4, 3], [3, 4, 5], [4, 6, 5]]; for (const q of t) I.push(...q.map(k => w[k])); }
  const N = 74, geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setIndex(I); geo.instanceCount = N;
  const A = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4), B = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4), C = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); [A, B, C].forEach(q => q.setUsage(THREE.DynamicDrawUsage)); geo.setAttribute('iP', A); geo.setAttribute('iR', B); geo.setAttribute('iK', C);
  const m = mat({ side: THREE.DoubleSide, vertexShader: `attribute vec4 iP, iR, iK; varying vec3 vP; varying float vS, vW; void main(){ // iP: place, size   iR: heading, climb, bank, wing beat   iK: beat size, folded, sunlight, tone
  vec3 p = position; float w = abs(p.x), o = max(w - .05, 0.); float f = sin(iR.w) * iK.x, f2 = sin(iR.w - .9) * iK.x; p.y += o * f * .85 + max(w - .48, 0.) * f2 * .7 + o * .10 * (1. - iK.y); p.x *= 1. - .80 * iK.y * smoothstep(.04, .2, w); p.z += o * .42 * iK.y; p.y -= iK.y * o * .06;
  float c = cos(iR.z), s = sin(iR.z); p.xy = vec2(c * p.x - s * p.y, s * p.x + c * p.y); c = cos(iR.y); s = sin(iR.y); p.yz = vec2(c * p.y - s * p.z, s * p.y + c * p.z); c = cos(iR.x); s = sin(iR.x); p.xz = vec2(c * p.x + s * p.z, -s * p.x + c * p.z);
  vP = iP.xyz + p * iP.w; vS = iK.z; vW = iK.w + w * .5; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }`,
    fragmentShader: `varying vec3 vP; varying float vS, vW; void main(){ vec3 N = normalize(cross(dFdx(vP), dFdy(vP))), V = normalize(cameraPosition - vP); if (dot(N, V) < 0.) N = -N; vec3 a = mix(vec3(.022, .020, .024), vec3(.17, .11, .08), clamp(vW - .3, 0., 1.)); vec3 c = a * (SUNC * vS * (max(dot(N, uSun), 0.) + .25 * max(dot(-N, uSun), 0.)) + SKYC * .9 + BOUN * .25); gl_FragColor = vec4(fog(c, vP, cameraPosition), 1.); #END }` });
  const mesh = new THREE.Mesh(geo, m); mesh.frustumCulled = false; mesh.renderOrder = 0; scene.add(mesh);
  const cabins = PROPS.filter(p => p.type === 'cabin'), birds = [], V = () => new THREE.Vector3(), R = Math.random;
  const mk = o => birds.push({ p: V(), v: V(), yaw: 0, bank: 0, beat: R() * 6, amp: 1, fold: 0, scare: 0, ...o });
  for (const [k, c] of cabins.entries()) for (let q = 0; q < 5; q++) { const lx = -2.4 + q * 1.1 + R() * .5, y = c.y + 4.17 + lx * 0, home = new THREE.Vector3(c.x + Math.cos(c.yaw) * lx, y, c.z - Math.sin(c.yaw) * lx); mk({ kind: 'crow', home, p: home.clone(), size: .5 + R() * .1, tone: 0, yaw: c.yaw + (R() - .5) * 2, fold: 1, sit: true, r: 9 + R() * 9, ph: R() * 6.3 }); }
  for (let f = 0; f < 3; f++) for (let q = 0; q < 9; q++) mk({ kind: 'flock', f, size: .36 + R() * .06, tone: .35, ox: (R() - .5) * 11, oy: (R() - .5) * 5, oz: (R() - .5) * 13, ph: R() * 6.3 });
  for (let f = 0; f < 3; f++) for (let q = 0; q < 4; q++) mk({ kind: 'vulture', f, size: .95 + R() * .2, tone: .1, r: 20 + q * 7 + R() * 5, oy: q * 5 + R() * 4, ph: R() * 6.3 }); // wide wings, slow circles above the rim
  birds.length = Math.min(birds.length, N); geo.instanceCount = birds.length;
  const flocks = [.12, .45, .78].map(f => ({ s: f * LENGTH })), rings = [.07, .40, .72].map(f => trackAt(f * LENGTH)), want = V(), away = V(), old = V(); let ready = false;
  function step(dt, t, bike) {
    for (const f of flocks) f.s += 9 * dt;
    birds.forEach((b, n) => {
      away.set(b.p.x - bike.x, b.p.y - bike.y, b.p.z - bike.z); const near = away.length(), shy = b.kind === 'crow' ? 42 : b.kind === 'flock' ? 24 : 20; if (near < shy) b.scare = b.kind === 'crow' ? 12 + n % 5 : 2.5; else b.scare -= dt;
      if (b.kind === 'crow') { if (b.sit && b.scare > 0) { b.sit = false; b.v.set(away.x / near * 3, 5, away.z / near * 3); } const w = t * .55 + b.ph; if (b.scare > 0) want.set(b.home.x + Math.cos(w) * b.r, b.home.y + 9 + Math.sin(w * .7) * 3, b.home.z + Math.sin(w) * b.r); else want.copy(b.home); }
      else if (b.kind === 'flock') { const c = trackAt(flocks[b.f].s + b.oz), side = 11 * Math.sin(flocks[b.f].s * .011 + b.f * 2) + b.ox; want.set(c.x - c.dz * side, 19 + b.f * 4 + b.oy + 3 * Math.sin(t * .4 + b.ph), c.z + c.dx * side); }
      else { const c = rings[b.f], w = t * 7 / b.r + b.ph; want.set(c.x + Math.cos(w) * b.r, 88 + b.oy, c.z + Math.sin(w) * b.r); }
      if (!ready) { b.p.copy(want); }
      if (!b.sit) {
        old.copy(want).sub(b.p); const far = old.length(), top = b.kind === 'crow' ? 9 : 15, landing = b.kind === 'crow' && b.scare <= 0; if (landing && far < .35) { b.sit = true; b.p.copy(b.home); b.v.set(0, 0, 0); }
        else { old.multiplyScalar(Math.min(top, far * (landing ? 1.1 : 1.6) + (landing ? .5 : 0)) / Math.max(far, .01)); if (near < shy * .7) old.addScaledVector(away, (b.kind === 'crow' ? 9 : 13) / Math.max(near, 1) * (1 - near / shy)); const k = Math.min(1, dt * (near < shy ? 3.4 : 2)); b.v.lerp(old, k); b.p.addScaledVector(b.v, dt); const fl = b.kind === 'crow' && landing ? -99 : Math.max(0, height(b.p.x, b.p.z)) + 1.5; if (b.p.y < fl) b.p.y = fl; }
      }
      const sp = b.v.length(), hs = Math.hypot(b.v.x, b.v.z); let turn = 0; if (!b.sit && hs > .4) { const y = Math.atan2(-b.v.x, -b.v.z); turn = Math.atan2(Math.sin(y - b.yaw), Math.cos(y - b.yaw)); b.yaw += turn * Math.min(1, dt * 6); }
      b.bank += (clamp(turn * 2.2, -.8, .8) - b.bank) * Math.min(1, dt * 4); b.fold += ((b.sit ? 1 : 0) - b.fold) * Math.min(1, dt * 8);
      const calm = b.kind === 'vulture' ? .10 : b.kind === 'crow' ? .55 : .5 + .4 * Math.sin(t * .9 + b.ph * 3), amp = b.sit ? 0 : near < shy || b.v.y > 1.2 ? 1 : Math.max(.08, calm); b.amp += (amp - b.amp) * Math.min(1, dt * 5); b.beat += dt * (b.kind === 'vulture' ? 6 : b.kind === 'crow' ? 19 : 26) * (near < shy ? 1.3 : 1);
      A.array.set([b.p.x, b.p.y, b.p.z, b.size], n * 4); B.array.set([b.yaw, b.sit ? 0 : clamp(b.v.y / Math.max(sp, 3), -.7, .7), b.kind === 'vulture' ? b.bank + .22 : b.bank, b.beat], n * 4); C.array.set([b.amp * .9, b.fold, sunny(b.p.x, b.p.z, b.p.y), b.tone], n * 4);
    });
    ready = true; A.needsUpdate = B.needsUpdate = C.needsUpdate = true;
  }
  return { birds, step, mesh };
}
