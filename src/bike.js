// The bike you sit on: bodywork, bars, dashboard and four caged rotors.
import * as THREE from 'three';
import { ROTORS, reset } from './physics.js';
import { clock } from './laps.js';
export const BAR = new THREE.Vector3(0, .50, -.60);   // middle of the handlebar, in bike space
export const EYE = new THREE.Vector3(0, 1.06, .08);
const S = THREE.MathUtils.smoothstep;

/** Smooth hull through rings. ring: [z, y, halfWidth, halfHeight, squareness] */
export function hull(rings, mat, seg = 32, sub = 6) {
  const cr = (a, b, c, d, t) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t), R = [];
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < sub; k++) { const g = n => rings[Math.max(0, Math.min(rings.length - 1, n))]; R.push(rings[0].map((_, q) => cr(g(i - 1)[q], g(i)[q], g(i + 1)[q], g(i + 2)[q], k / sub))); }
  R.push(rings.at(-1)); const P = [], I = [];
  for (const [z, y, w, h, e] of R) for (let j = 0; j <= seg; j++) { const a = j / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), p = 2 / Math.max(e, 1.4); P.push(Math.sign(c) * Math.abs(c) ** p * Math.max(w, .002), y + Math.sign(s) * Math.abs(s) ** p * Math.max(h, .002), z); }
  for (let i = 0; i < R.length - 1; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; I.push(a, a + 1, b, a + 1, b + 1, b); }
  const flip = R[0][0] < R.at(-1)[0]; if (!flip) for (let i = 0; i < I.length; i += 3) [I[i], I[i + 1]] = [I[i + 1], I[i]];
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
  const n = g.attributes.normal; for (let i = 0; i < R.length; i++) { const a = i * (seg + 1), b = a + seg, v = new THREE.Vector3().fromBufferAttribute(n, a).add(new THREE.Vector3().fromBufferAttribute(n, b)).normalize(); n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z); }
  return new THREE.Mesh(g, mat);
}
const pipe = (pts, r, mat, n = 24, sides = 10) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), n, r, sides), mat);

/** Join all plain parts of a group that share a paint, so the headset draws a few things, not a hundred. */
function weld(group) {
  const by = new Map(), dead = [], inv = new THREE.Matrix4(); group.updateMatrixWorld(true); inv.copy(group.matrixWorld).invert();
  const walk = o => { for (const c of o.children) { if (c.userData.moves) continue; if (c.isMesh && c.material.isMeshStandardMaterial && !c.material.transparent) { if (!by.has(c.material)) by.set(c.material, []); by.get(c.material).push(c); } walk(c); } }; walk(group);
  for (const [mat, list] of by) { const P = [], N = [], I = []; for (const m of list) { const g = m.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld)), b = P.length / 3, p = g.attributes.position.array, n = g.attributes.normal.array; for (const v of p) P.push(v); for (const v of n) N.push(v); if (g.index) for (const i of g.index.array) I.push(b + i); else for (let i = 0; i < p.length / 3; i++) I.push(b + i); dead.push(m); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(I); group.add(new THREE.Mesh(g, mat)); }
  dead.forEach(m => m.removeFromParent());
}
/** A rider, only seen from outside. */
function buildRider(M) {
  const g = new THREE.Group(), suit = M({ color: 0x2a2f38, metalness: .1, roughness: .7 }), trim = M({ color: 0xc9531c, metalness: .2, roughness: .5 }), shell = M({ color: 0xe9e2d6, metalness: .3, roughness: .2 }), glass = M({ color: 0x1a0f0a, metalness: .9, roughness: .08 });
  const body = hull([[0, 0, .135, .10, 2.4], [.13, .01, .15, .115, 2.4], [.30, .02, .175, .125, 2.4], [.44, .02, .20, .115, 2.4], [.53, .01, .13, .08, 2.2], [.58, 0, .055, .055, 2]], suit); body.rotation.x = -Math.PI / 2 - .42; body.position.set(0, .16, .30); g.add(body);
  const pack = hull([[.12, .10, .07, .04, 3], [.3, .13, .10, .06, 3], [.46, .10, .08, .04, 3]], trim, 20); pack.rotation.copy(body.rotation); pack.position.copy(body.position); g.add(pack);
  const h = new THREE.Mesh(new THREE.SphereGeometry(.135, 28, 20), shell); h.scale.set(.92, 1, 1.12); h.position.set(0, .87, -.02); const v = new THREE.Mesh(new THREE.SphereGeometry(.137, 28, 12, 3.5, 2.42, 1.15, .75), glass); v.scale.copy(h.scale); v.position.copy(h.position); g.add(h, v);
  for (const s of [-1, 1]) { g.add(pipe([[s * .17, .66, .05], [s * .29, .53, -.13], [s * .335, .50, -.36], [s * .32, .50, -.55]], .045, suit, 18, 10)); const m = new THREE.Mesh(new THREE.SphereGeometry(.05, 14, 10), trim); m.position.set(s * .315, .505, -.575); m.scale.set(1.2, .9, 1); g.add(m);
    g.add(pipe([[s * .09, .14, .28], [s * .25, .15, -.02], [s * .29, .07, -.16], [s * .32, -.12, .02], [s * .36, -.27, .13]], .068, suit, 24, 12)); const b = new THREE.Mesh(new THREE.CapsuleGeometry(.048, .14, 6, 12), trim); b.rotation.x = Math.PI / 2; b.position.set(s * .38, -.27, .08); g.add(b); }
  return g;
}
export function buildBike(env) {
  const root = new THREE.Group(), M = (o) => new THREE.MeshStandardMaterial({ envMap: env, envMapIntensity: 1, ...o });
  const paint = M({ color: 0x0b4a56, metalness: .55, roughness: .22 }), copper = M({ color: 0xd06a2c, metalness: .9, roughness: .28 }), black = M({ color: 0x0d0e11, metalness: .3, roughness: .5 }), carbon = M({ color: 0x17191e, metalness: .55, roughness: .38 }), leather = M({ color: 0x2b1a12, metalness: 0, roughness: .72 }), steel = M({ color: 0xb9bcc4, metalness: 1, roughness: .26 }), rubber = M({ color: 0x101012, metalness: 0, roughness: .88 });
  const add = (...m) => m.forEach(x => root.add(x));
  // tank, seat, tail, nose
  add(hull([[-.56, .10, .03, .03, 2], [-.52, .13, .15, .13, 2.3], [-.36, .17, .235, .175, 2.5], [-.14, .17, .225, .16, 2.5], [.06, .13, .15, .11, 2.3], [.16, .10, .06, .05, 2]], paint));
  add(hull([[-.02, .11, .05, .02, 2.4], [.08, .10, .15, .065, 2.8], [.34, .06, .19, .07, 3], [.62, .10, .165, .07, 3], [.80, .19, .13, .07, 2.6], [.86, .22, .04, .03, 2]], leather));
  add(hull([[.52, .05, .06, .05, 2], [.70, .10, .165, .085, 2.4], [1.0, .22, .125, .075, 2.4], [1.3, .33, .06, .035, 2.2], [1.42, .37, .01, .008, 2]], paint));
  add(hull([[-1.62, .02, .01, .01, 2], [-1.54, .04, .085, .07, 2.1], [-1.34, .10, .17, .135, 2.3], [-1.08, .15, .215, .165, 2.5], [-.86, .19, .215, .15, 2.7], [-.74, .22, .19, .10, 2.7]], paint));
  add(hull([[-1.25, -.13, .05, .05, 2.6], [-.9, -.16, .17, .15, 3.2], [-.3, -.17, .20, .19, 3.4], [.35, -.16, .19, .18, 3.4], [.8, -.05, .10, .11, 2.8], [1.0, .02, .03, .03, 2]], carbon));
  // stripe on the tank and nose, filler cap
  add(hull([[-.50, .148, .02, .125, 2], [-.36, .185, .034, .1665, 2], [-.14, .182, .034, .1555, 2], [.05, .135, .02, .11, 2]], copper, 16));
  add(hull([[-1.5, .06, .012, .066, 2], [-1.34, .115, .03, .127, 2], [-1.08, .165, .036, .157, 2], [-.88, .20, .034, .143, 2]], copper, 16));
  { const c = new THREE.Mesh(new THREE.CylinderGeometry(.052, .058, .02, 28), steel); c.position.set(0, .353, -.30); c.rotation.x = -.04; add(c); const d = new THREE.Mesh(new THREE.TorusGeometry(.036, .006, 8, 28), black); d.position.set(0, .364, -.30); d.rotation.x = Math.PI / 2; add(d); }
  // cooling fins and motor drums low on the sides
  for (const g of [-1, 1]) { for (let i = 0; i < 7; i++) { const f = new THREE.Mesh(new THREE.CylinderGeometry(.118 - .003 * i, .118 - .003 * i, .009, 26), i % 2 ? steel : copper); f.rotation.z = Math.PI / 2; f.position.set(g * (.20 + i * .014), -.17, -.18); add(f); }
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(.075, .095, .02, 26), carbon); cap.rotation.z = Math.PI / 2; cap.position.set(g * .30, -.17, -.18); add(cap);
    add(pipe([[g * .17, -.12, .25], [g * .24, -.10, .5], [g * .24, .0, .85], [g * .20, .12, 1.12]], .036, copper), pipe([[g * .12, -.30, .10], [g * .30, -.31, .12], [g * .38, -.31, .12]], .016, steel));
    const peg = new THREE.Mesh(new THREE.CapsuleGeometry(.02, .10, 4, 12), rubber); peg.rotation.z = Math.PI / 2; peg.position.set(g * .40, -.31, .12); add(peg); }
  // headlight and windscreen
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(.075, 20, 12, 0, 6.3, 0, 1.5), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3.9, 2.6) })); lamp.rotation.x = -Math.PI / 2; lamp.scale.set(1, .5, .75); lamp.position.set(0, .045, -1.50); add(lamp);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(.13, .016, .02), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, .25, .1) })); tail.position.set(0, .30, 1.28); add(tail);
  { const P = [], I = [], a = 14, b = 6; for (let i = 0; i <= b; i++) for (let j = 0; j <= a; j++) { const u = j / a * 2 - 1, v = i / b; P.push(u * (.20 - .05 * v), .31 + v * .15 - u * u * (.06 + .02 * v), -1.02 + v * .13 + u * u * .13); } for (let i = 0; i < b; i++) for (let j = 0; j < a; j++) { const k = i * (a + 1) + j; I.push(k, k + 1, k + a + 1, k + 1, k + a + 2, k + a + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); const s = new THREE.Mesh(g, M({ color: 0x33241c, metalness: .2, roughness: .06, transparent: true, opacity: .34, side: THREE.DoubleSide, depthWrite: false })); s.renderOrder = 9; add(s); }
  // arms and rotors
  const rotors = ROTORS.map(([x, y, z], i) => {
    const g = Math.sign(x), f = z < 0, grp = new THREE.Group(); grp.position.set(x, y, z);
    add(pipe(f ? [[g * .14, .02, -.80], [g * .42, .05, -1.02], [g * .80, .0, -1.36], [x, y - .05, z]] : [[g * .12, .0, .50], [g * .42, .05, .82], [g * .80, .04, 1.2], [x, y - .05, z]], .042, paint, 28, 12));
    add(pipe(f ? [[g * .10, -.16, -.70], [g * .5, -.10, -1.02], [x - g * .1, y - .10, z + .06]] : [[g * .10, -.14, .40], [g * .5, -.08, .86], [x - g * .1, y - .10, z - .06]], .02, steel, 20, 8));
    const prof = [[.555, -.085], [.565, -.09], [.590, -.05], [.602, .01], [.598, .055], [.582, .078], [.562, .072], [.552, .03], [.548, -.03], [.555, -.085]].map(p => new THREE.Vector2(...p));
    const ring = new THREE.Mesh(new THREE.LatheGeometry(prof, 56), carbon), lip = new THREE.Mesh(new THREE.TorusGeometry(.583, .011, 8, 56), copper); lip.rotation.x = Math.PI / 2; lip.position.y = .078; grp.add(ring, lip);
    const pts = []; for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + .6, b = new THREE.Mesh(new THREE.CylinderGeometry(.009, .012, .52, 8), steel); b.rotation.set(0, 0, Math.PI / 2); const h = new THREE.Group(); h.rotation.y = a; b.position.set(.29, -.055, 0); h.add(b); grp.add(h); }
    for (const q of [.20, .37]) { const t = new THREE.Mesh(new THREE.TorusGeometry(q, .006, 6, 44), steel); t.rotation.x = Math.PI / 2; t.position.y = -.055; grp.add(t); }
    const motor = new THREE.Mesh(new THREE.CylinderGeometry(.058, .068, .10, 24), black); motor.position.y = -.04; grp.add(motor);
    const hub = new THREE.Group(); hub.userData.moves = true; hub.position.y = .025; grp.add(hub); const cone = new THREE.Mesh(new THREE.SphereGeometry(.05, 20, 10, 0, 6.3, 0, 1.57), copper); cone.scale.y = 1.2; hub.add(cone);
    for (let k = 0; k < 3; k++) { const P = [], I = []; for (let q = 0; q <= 8; q++) { const t = q / 8, r = .045 + t * .49, w = .036 * (1 + 1.1 * Math.sin(t * 2.6)) * (t > .95 ? .7 : 1), tw = .55 - t * .36; P.push(r, Math.sin(tw) * w, Math.cos(tw) * w, r, -Math.sin(tw) * w, -Math.cos(tw) * w); if (q) { const a = q * 2; I.push(a - 2, a - 1, a, a - 1, a + 1, a); } } const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); bg.setIndex(I); bg.computeVertexNormals(); const b = new THREE.Mesh(bg, M({ color: 0x24262c, metalness: .5, roughness: .35, side: THREE.DoubleSide })); b.rotation.y = k * 2.0944; hub.add(b); }
    const disc = new THREE.Mesh(new THREE.CircleGeometry(.54, 48), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { a: { value: 0 }, lit: { value: 1 }, ph: { value: 0 } },
      vertexShader: 'varying vec2 u; void main(){ u = position.xy / .54; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform float a, lit, ph; varying vec2 u; void main(){ float r = length(u), t = atan(u.y, u.x); float s = pow(.5 + .5 * sin(t * 3. + ph), 3.), g = pow(.5 + .5 * sin(t * 2. - 1.1), 10.); float tip = smoothstep(.90, .955, r) * (1. - smoothstep(.965, 1., r)); vec3 c = mix(vec3(.05, .05, .065), vec3(1., .55, .25) * lit, g * .55 + tip * .7); gl_FragColor = vec4(c, a * (.17 + .13 * s + g * .22 + tip * .45) * smoothstep(.1, .2, r) * (1. - smoothstep(.975, 1., r)));\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' }));
    disc.rotation.x = -Math.PI / 2; disc.position.y = .03; disc.renderOrder = 9; grp.add(disc); weld(hub); weld(grp); grp.userData.moves = true; add(grp); return { grp, hub, disc, ring, angle: 0, i };
  });
  // T-bar: turns about a pivot low in the frame
  const pivot = new THREE.Group(); pivot.userData.moves = true; pivot.position.set(0, -.25, -.58); add(pivot); const bars = new THREE.Group(); bars.position.y = .75; pivot.add(bars);
  bars.add(pipe([[0, -.42, 0], [0, -.2, -.01], [0, -.03, -.01]], .026, steel, 12, 14));
  bars.add(pipe([[-.34, 0, .035], [-.24, .0, .02], [-.11, -.02, -.02], [0, -.03, -.03], [.11, -.02, -.02], [.24, 0, .02], [.34, 0, .035]], .0125, steel, 40, 12));
  const clampM = new THREE.Mesh(new THREE.BoxGeometry(.10, .035, .06), carbon); clampM.position.set(0, -.03, -.025); bars.add(clampM);
  const grips = [-1, 1].map(g => { const h = new THREE.Group(); h.position.set(g * .315, 0, .031); h.rotation.y = -g * .16; const a = new THREE.Mesh(new THREE.CylinderGeometry(.0195, .0195, .125, 20), rubber); a.rotation.z = Math.PI / 2; h.add(a);
    for (let k = -2; k <= 2; k++) { const r = new THREE.Mesh(new THREE.TorusGeometry(.0197, .0018, 6, 20), black); r.rotation.y = Math.PI / 2; r.position.x = k * .023; h.add(r); } const e = new THREE.Mesh(new THREE.CylinderGeometry(.021, .017, .022, 20), copper); e.rotation.z = -g * Math.PI / 2; e.position.x = g * .073; h.add(e);
    const mark = new THREE.Mesh(new THREE.BoxGeometry(.05, .004, .006), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.3, .3) })); mark.position.set(0, .0205, 0); if (g > 0) h.add(mark); const col = new THREE.Mesh(new THREE.CylinderGeometry(.03, .03, .02, 24), carbon); col.rotation.z = Math.PI / 2; col.position.x = -g * .073; h.add(col); weld(h); h.userData.moves = true; bars.add(h); return h; }); weld(bars);
  // dashboard
  const cv = document.createElement('canvas'); cv.width = 768; cv.height = 320; const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const pod = new THREE.Group(); pod.position.set(0, .515, -.93); pod.rotation.x = -.62; add(pod); const box = new THREE.Mesh(new THREE.BoxGeometry(.335, .15, .022), black), scr = new THREE.Mesh(new THREE.PlaneGeometry(.312, .13), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })); scr.position.z = .0125; pod.add(box, scr);
  { const rim = new THREE.Mesh(new THREE.TorusGeometry(.008, .003, 6, 10), copper); for (const [x, y] of [[-.16, .067], [.16, .067], [-.16, -.067], [.16, -.067]]) { const r = rim.clone(); r.position.set(x, y, .011); pod.add(r); } }
  weld(root); const rider = buildRider(M); weld(rider); rider.userData.moves = true; add(rider);
  let next = 0;
  function dash(b, l, t) {
    if (t < next) return; next = t + .1; const c = cv.getContext('2d'), F = "'Sofia Sans Condensed','Arial Narrow',sans-serif"; c.fillStyle = '#0b0a0c'; c.fillRect(0, 0, 768, 320); c.textBaseline = 'alphabetic';
    c.fillStyle = '#fff3e4'; c.font = `800 178px ${F}`; c.textAlign = 'right'; c.fillText(String(Math.round(b.speed * 3.6)), 286, 176); c.font = `600 38px ${F}`; c.fillStyle = '#e9a15f'; c.textAlign = 'left'; c.fillText('km/h', 300, 174);
    c.fillStyle = '#fff3e4'; c.font = `700 62px ${F}`; c.fillText(`${Math.max(0, Math.round(b.pos.y - .6))} m`, 300, 96); c.fillStyle = '#e9a15f'; c.font = `600 34px ${F}`; c.fillText('height', 300, 42);
    c.fillStyle = '#2a2226'; c.fillRect(24, 206, 400, 26); c.fillStyle = b.boost ? '#ff5a1f' : '#f2a65a'; c.fillRect(24, 206, 400 * Math.min(1, b.power || 0), 26); c.fillStyle = '#fff'; c.fillRect(24 + 198, 200, 4, 38); c.fillStyle = '#e9a15f'; c.font = `600 32px ${F}`; c.fillText(b.boost ? 'Boost' : 'Power', 24, 282); c.textAlign = 'center'; c.fillText('hover', 224, 282);
    c.textAlign = 'left'; c.fillStyle = '#fff3e4'; c.font = `800 84px ${F}`; c.fillText(l.running ? clock(l.time) : '0:00.00', 462, 92); c.font = `600 40px ${F}`; c.fillStyle = l.ok ? '#e9a15f' : '#ff5a3c'; c.fillText(l.ok ? `Best ${l.best ? clock(l.best) : '–'}` : 'Missed a section', 464, 146);
    b.health.forEach((h, i) => { const x = 530 + (i % 2) * 130, y = 206 + (i > 1) * 70; c.beginPath(); c.arc(x, y, 27, 0, 7); c.lineWidth = 9; c.strokeStyle = h === 1 ? '#58c4b6' : h > 0 ? '#ffb02e' : '#ff3d2e'; c.stroke(); if (!h) { c.beginPath(); c.moveTo(x - 14, y - 14); c.lineTo(x + 14, y + 14); c.moveTo(x + 14, y - 14); c.lineTo(x - 14, y + 14); c.stroke(); } }); c.fillStyle = '#e9a15f'; c.font = `600 30px ${F}`; c.textAlign = 'center'; c.fillText('rotors', 595, 252); c.textAlign = 'right'; c.font = `800 40px ${F}`; c.fillStyle = '#fff3e4'; c.fillText(b.fps ? `${Math.round(b.fps)} fps` : '– fps', 424, 284);
    tex.needsUpdate = true;
  }
  return { root, rotors, grips, rider,
    update(b, inp, l, t, dt, lit) {
      pivot.rotation.x += (-inp.pitch * .17 - pivot.rotation.x) * Math.min(1, dt * 18); pivot.rotation.z += (-inp.roll * .2 - pivot.rotation.z) * Math.min(1, dt * 18); grips[1].rotation.x = (inp.twist || 0) * 1.05;
      for (const r of rotors) { const h = b.health[r.i], s = b.spin[r.i]; r.angle += s * 95 * dt * (r.i === 0 || r.i === 3 ? 1 : -1); r.hub.rotation.y = r.angle; const w = h < 1 && h > 0 ? .10 : 0; r.hub.rotation.x = w * Math.sin(t * 60 + r.i); r.hub.rotation.z = w; r.disc.rotation.x = -Math.PI / 2 + w * .6 * Math.sin(t * 60 + r.i); r.grp.rotation.set(h === 0 ? .22 : w * .5, 0, h === 0 ? -.16 * Math.sign(r.grp.position.x) : 0); const m = r.disc.material.uniforms; m.a.value = S(s, .12, .45); m.lit.value = .4 + lit * 1.4; m.ph.value = t * 9 * (r.i % 2 ? 1 : -1); }
      dash(b, l, t);
    } };
}
/** Smoke and sparks from broken rotors. */
export function buildSmoke(scene) {
  const N = 90, P = new Float32Array(N * 3), A = new Float32Array(N * 2), g = new THREE.BufferGeometry(), v = Array.from({ length: N }, () => ({ life: 0, v: new THREE.Vector3(), hot: 0 })); let k = 0;
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('a', new THREE.BufferAttribute(A, 2));
  const o = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'attribute vec2 a; varying vec2 v; void main(){ v = a; vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = clamp((a.y > .5 ? 14. : 170. + 420. * (1. - a.x)) * projectionMatrix[1][1] / max(-p.z, .6), 1., 160.) * step(.001, a.x); }',
    fragmentShader: 'varying vec2 v; void main(){ float r = length(gl_PointCoord - .5) * 2.; if (r > 1.) discard; gl_FragColor = v.y > .5 ? vec4(4., 1.8, .5, v.x) : vec4(.20, .15, .16, (1. - r) * v.x * .4);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' })); o.frustumCulled = false; o.renderOrder = 10; scene.add(o);
  return { puff(p, vel, hot) { const q = v[k]; q.life = 1; q.hot = hot ? 1 : 0; q.v.copy(vel).multiplyScalar(hot ? .7 : .35).add(new THREE.Vector3((Math.random() - .5), Math.random() * .9 + .5, (Math.random() - .5)).multiplyScalar(hot ? 5 : 1.2)); p.toArray(P, k * 3); k = (k + 1) % N; },
    update(dt) { v.forEach((q, i) => { if (q.life > 0) { q.life -= dt * (q.hot ? 1.6 : .7); if (q.hot) q.v.y -= 9 * dt; P[i * 3] += q.v.x * dt; P[i * 3 + 1] += q.v.y * dt; P[i * 3 + 2] += q.v.z * dt; } A[i * 2] = Math.max(0, q.life); A[i * 2 + 1] = q.hot; }); g.attributes.position.needsUpdate = g.attributes.a.needsUpdate = true; } };
}
