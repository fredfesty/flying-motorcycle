import * as THREE from 'three';
import { PAD, trackAt, SUN } from './world.js';
import { makeBike, step, reset, repair } from './physics.js';
import { makeLaps, updateLaps, restartLap, clock } from './laps.js';
import { makeBars, calibrate, readBars } from './bars.js';
import { autopilot } from './autopilot.js';
import { loadAll, buildWorld, U } from './scenery.js';
import { buildBike, buildSmoke, BAR, EYE } from './bike.js';
import { makeAudio } from './audio.js';

const $ = id => document.getElementById(id), store = { get(k) { try { return localStorage.getItem('flybike.' + k); } catch { return null; } }, set(k, v) { try { localStorage.setItem('flybike.' + k, v); } catch { /* private window */ } } };
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0; renderer.setPixelRatio(Math.min(devicePixelRatio, matchMedia('(pointer:coarse)').matches ? 1.6 : 2));
renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType('local-floor'); renderer.xr.setFramebufferScaleFactor(1.0);
$('view').append(renderer.domElement);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(72, 1, .05, 4200);
const rig = new THREE.Group(), seat = new THREE.Group(); rig.add(seat); seat.add(camera); scene.add(rig); // rig = bike's place in the world, seat = your room
const sunL = new THREE.DirectionalLight(0xffb070, 4), sky = new THREE.HemisphereLight(0x8f93c8, 0x8a4a2c, .9); scene.add(sunL, sunL.target, sky);

const bike = makeBike(), laps = makeLaps(), audio = makeAudio(), bars = makeBars(); laps.best = +store.get('best') || 0;
let world, model, smoke, mode = 'title', view = 'ride', comfort = +(store.get('comfort') ?? .35), acc = 0, time = 0, paused = false;
const inp = { pitch: 0, roll: 0, twist: 0, boost: false }, keys = {}, hold = { repair: 0, restart: 0, centre: 0 }, touch = { on: false, x: 0, y: 0, twist: .5, boost: false };

// ---- message floating ahead of the rider, and the same text on a flat screen
const note = (() => { const c = document.createElement('canvas'); c.width = 1024; c.height = 256; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const m = new THREE.Mesh(new THREE.PlaneGeometry(1.5, .375), new THREE.MeshBasicMaterial({ map: t, transparent: true, toneMapped: false, depthTest: false })); m.renderOrder = 20; m.position.set(0, 1.22, -2.1); m.visible = false; rig.add(m); let until = 0, cur = '';
  return { mesh: m, get text() { return m.visible ? cur : ''; }, show(big, small = '', secs = 3) { until = time + secs; const k = big + '|' + small; m.visible = true; if (k === cur) return; cur = k; const x = c.getContext('2d'); x.clearRect(0, 0, 1024, 256); x.fillStyle = 'rgba(14,10,12,.74)'; x.beginPath(); x.roundRect(0, 0, 1024, 256, 40); x.fill(); x.textAlign = 'center'; x.fillStyle = '#fff3e4'; let s = 104; do x.font = `800 ${s}px 'Sofia Sans Condensed','Arial Narrow',sans-serif`; while (x.measureText(big).width > 960 && (s -= 6) > 30); x.fillText(big, 512, small ? 118 : 162); if (small) { x.fillStyle = '#f2b277'; s = 58; do x.font = `600 ${s}px 'Sofia Sans Condensed','Arial Narrow',sans-serif`; while (x.measureText(small).width > 960 && (s -= 4) > 24); x.fillText(small, 512, 206); } t.needsUpdate = true; },
    tick() { if (m.visible && time > until) { m.visible = false; } }, clear() { m.visible = false; } }; })();

// ---- hand controllers
const src = { left: null, right: null }, pose = { left: { ok: false, position: new THREE.Vector3(), quaternion: new THREE.Quaternion() }, right: { ok: false, position: new THREE.Vector3(), quaternion: new THREE.Quaternion() } }, was = {}; let lost = 0, placed = false;
const buzz = (side, v, ms) => { const h = src[side]?.gamepad?.hapticActuators?.[0]; try { h?.pulse?.(Math.min(1, v), ms)?.catch?.(() => {}); } catch { /* no rumble */ } };
const pressed = (side, i) => !!src[side]?.gamepad?.buttons[i]?.pressed;
function placeSeat() { // line the real bars up with the bars you see
  const a = Math.atan2(bars.right.z, bars.right.x); seat.rotation.y = a; // turns the room so the bars point ahead
  const v = new THREE.Vector3(bars.mid.x, bars.mid.y, bars.mid.z).applyAxisAngle(new THREE.Vector3(0, 1, 0), a); seat.position.copy(BAR).sub(v);
}
function guessSeat(frame) { const p = frame.getViewerPose(renderer.xr.getReferenceSpace()); if (!p) return; const q = p.transform.orientation, o = p.transform.position, e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w), 'YXZ'); seat.rotation.y = -e.y; seat.position.copy(EYE).sub(new THREE.Vector3(o.x, o.y, o.z).applyAxisAngle(new THREE.Vector3(0, 1, 0), -e.y)); placed = true; }
function readXR(frame, dt) {
  const space = renderer.xr.getReferenceSpace(); src.left = src.right = null; let blind = false;
  for (const s of frame.session.inputSources) if (s.gamepad && (s.handedness === 'left' || s.handedness === 'right')) { src[s.handedness] = s; const p = s.gripSpace && frame.getPose(s.gripSpace, space), h = pose[s.handedness]; h.ok = !!p; if (p) { h.position.copy(p.transform.position); h.quaternion.copy(p.transform.orientation); if (!p.emulatedPosition) h.seen = true; else if (h.seen) blind = true; } } // some browsers always say "emulated": only believe it after a good fix
  if (!placed) guessSeat(frame);
  const both = src.left && src.right && pose.left.ok && pose.right.ok, edge = (n, v) => { const r = v && !was[n]; was[n] = v; return r; };
  const trig = [edge('lt', pressed('left', 0)), edge('rt', pressed('right', 0)), edge('a', pressed('right', 4)), edge('x', pressed('left', 4))].some(Boolean);
  if (!bars.ready) { inp.pitch = inp.roll = inp.twist = 0; inp.boost = false; note.show('Hold the bars where they feel right', both ? 'Close the throttle, then press any trigger, A or X' : 'Turn on both controllers', 1); if (both && trig && calibrate(bars, pose.left, pose.right)) { placeSeat(); note.show('Roll the right grip back to take off', 'Half a twist hovers. Push the bars to go forward', 7); audio.chime([523, 784]); buzz('left', .6, 80); buzz('right', .6, 80); } return; }
  // both triggers for a second: set the bars' rest position again
  hold.centre = pressed('left', 0) && pressed('right', 0) ? hold.centre + dt : 0; if (hold.centre > 1 && both) { hold.centre = -9; calibrate(bars, pose.left, pose.right); placeSeat(); note.show('Bars centred', '', 2); audio.chime([523, 784]); }
  lost = !both || blind ? lost + dt : 0;
  if (both && pose.left.position.distanceTo(pose.right.position) > .1) { const r = readBars(bars, pose.left, pose.right), k = lost > .4 ? Math.exp(-3 * dt) : 0; inp.twist = r.twist; inp.pitch = k ? inp.pitch * k : r.pitch; inp.roll = k ? inp.roll * k : r.roll; }
  if (lost > .8) { if (!both) { const k = Math.exp(-3 * dt); inp.pitch *= k; inp.roll *= k; inp.twist += (.5 - inp.twist) * (1 - k); } note.show('Cannot see a controller', 'Keep its front face uncovered', .5); }
  inp.boost = pressed('left', 4) || pressed('left', 5) || pressed('left', 3) || pressed('right', 3);
  hold.repair = pressed('right', 4) ? hold.repair + dt : 0; hold.restart = pressed('right', 5) ? hold.restart + dt : 0;
}
// ---- keyboard, gamepad and touch, for trying it without a headset
addEventListener('keydown', e => { if (e.target.closest?.('button,input,select') && e.code === 'Space') return; keys[e.code] = true; if (e.code === 'KeyC' && !e.repeat) view = view === 'ride' ? 'chase' : 'ride'; if (/^(Arrow|Space)/.test(e.code) && mode === 'ride') e.preventDefault(); if (e.code === 'Escape' && mode === 'ride') toTitle(); });
addEventListener('keyup', e => { keys[e.code] = false; }); addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
function readFlat(dt) {
  const k = (...c) => c.some(x => keys[x]) ? 1 : 0; let p = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown'), r = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'), t = .5 + .4 * k('Space') - .4 * k('ShiftLeft', 'ShiftRight'), b = k('KeyF'), fix = k('KeyR'), again = k('KeyT');
  if (bike.grounded && !k('Space')) t = 0; const g = [...(navigator.getGamepads?.() || [])].find(q => q && q.mapping === 'standard');
  if (g) { const d = v => Math.abs(v) < .12 ? 0 : v; if (d(g.axes[0]) || d(g.axes[1])) { r = d(g.axes[0]); p = -d(g.axes[1]); } const q = g.buttons[7].value - g.buttons[6].value; if (q) t = .5 + q * .5; b ||= g.buttons[0].pressed; fix ||= g.buttons[2].pressed; again ||= g.buttons[3].pressed; }
  if (touch.on) { p = -touch.y; r = touch.x; t = bike.grounded && touch.twist < .56 ? 0 : touch.twist; b ||= touch.boost; }
  const e = 1 - Math.exp(-dt * 7); inp.pitch += (p - inp.pitch) * e; inp.roll += (r - inp.roll) * e; inp.twist += (t - inp.twist) * (1 - Math.exp(-dt * 10)); inp.boost = !!b;
  hold.repair = fix ? hold.repair + dt : 0; hold.restart = again ? hold.restart + dt : 0;
}
{ const pad = $('pad'), pw = $('power'), set = e => { const b = pad.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * 2 - 1, y = (e.clientY - b.top) / b.height * 2 - 1, l = Math.max(1, Math.hypot(x, y)); touch.x = x / l; touch.y = y / l; pad.firstElementChild.style.transform = `translate(${touch.x * 40}px,${touch.y * 40}px)`; }, off = () => { touch.x = touch.y = 0; pad.firstElementChild.style.transform = ''; };
  pad.onpointerdown = e => { touch.on = true; pad.setPointerCapture(e.pointerId); set(e); }; pad.onpointermove = e => { if (pad.hasPointerCapture(e.pointerId)) set(e); }; pad.onpointerup = pad.onpointercancel = off;
  const sp = e => { const b = pw.getBoundingClientRect(); touch.twist = Math.min(1, Math.max(0, 1 - (e.clientY - b.top) / b.height)); pw.firstElementChild.style.height = touch.twist * 100 + '%'; }; pw.onpointerdown = e => { touch.on = true; pw.setPointerCapture(e.pointerId); sp(e); }; pw.onpointermove = e => { if (pw.hasPointerCapture(e.pointerId)) sp(e); }; pw.onpointerup = pw.onpointercancel = () => { touch.twist = .5; pw.firstElementChild.style.height = '50%'; };
  const hb = (id, k) => { $(id).onpointerdown = () => { touch.on = true; keys[k] = true; }; $(id).onpointerup = $(id).onpointercancel = $(id).onpointerleave = () => { keys[k] = false; }; }; hb('bBoost', 'KeyF'); hb('bFix', 'KeyR'); hb('bAgain', 'KeyT'); $('bExit').onclick = toTitle; }

// Just move the mouse to look around. No button. Leave it still and you look ahead again
const peek = { x: 0, y: 0, tx: 0, ty: 0, still: 9 };
$('view').addEventListener('pointermove', e => { if (e.pointerType !== 'mouse' || mode !== 'ride' || renderer.xr.isPresenting) return; peek.still = 0; peek.tx = Math.max(-2.6, Math.min(2.6, peek.tx - e.movementX * .004)); peek.ty = Math.max(-1, Math.min(1, peek.ty - e.movementY * .003)); });
for (const n of ['gesturestart', 'dblclick', 'contextmenu']) addEventListener(n, e => { if (mode === 'ride') e.preventDefault(); }); // no zooming or menus by accident on a phone

// ---- start, stop
function startRide() { mode = 'ride'; view = 'ride'; document.body.classList.add('riding'); reset(bike); restartLap(laps); laps.s = 0; updateLaps(laps, bike, 0); audio.start(); audio.hush(false); note.clear(); bike.events.length = 0; }
function toTitle() { mode = 'title'; document.body.classList.remove('riding'); audio.hush(true); note.clear(); demoStart(); }
function demoStart() { reset(bike); const p = trackAt(3870); Object.assign(bike.pos, { x: p.x, y: 14, z: p.z }); bike.yaw = Math.atan2(-p.dx, -p.dz); bike.vel.x = p.dx * 20; bike.vel.z = p.dz * 20; bike.grounded = false; chase.set(p.x - p.dx * 7, 16, p.z - p.dz * 7); }
$('flat').onclick = () => { startRide(); note.show(matchMedia('(pointer:coarse)').matches ? 'Slide Power up to take off' : 'Press Space to take off', 'Then tilt forward to go', 6); };
let quality = store.get('quality') || 'sharp'; $('quality').value = quality; $('quality').onchange = e => { quality = e.target.value; store.set('quality', quality); };
$('comfort').value = comfort >= .9 ? 'full' : comfort <= .05 ? 'level' : 'gentle'; $('comfort').onchange = e => { comfort = { level: 0, gentle: .35, full: 1 }[e.target.value]; store.set('comfort', comfort); };
const vr = $('vr'); if (navigator.xr) navigator.xr.isSessionSupported('immersive-vr').then(ok => { if (ok) { vr.hidden = false; document.body.classList.add('hasvr'); $('novr').hidden = true; } }).catch(() => {});
vr.onclick = async () => { try { vr.disabled = true; const s = await navigator.xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'] }); renderer.xr.setFramebufferScaleFactor(quality === 'smooth' ? .8 : 1); world.detail = quality === 'smooth' ? .65 : 1; slowFor = drops = 0; seen5.length = 0; avg = 13.9; placed = false; bars.ready = false; pose.left.seen = pose.right.seen = false; lost = 0; startRide(); renderer.xr.setFoveation(quality === 'smooth' ? 1 : .6);
  await renderer.xr.setSession(s); try { const r = s.supportedFrameRates; if (r && s.updateTargetFrameRate) await s.updateTargetFrameRate(r.includes(72) ? 72 : r[0]); } catch { /* keep the default */ } s.addEventListener('visibilitychange', () => { paused = s.visibilityState !== 'visible'; audio.hush(paused); }); s.addEventListener('end', () => { paused = false; seat.position.set(0, 0, 0); seat.rotation.set(0, 0, 0); toTitle(); size(); }); } catch (e) { $('msg').textContent = 'VR did not start: ' + e.message; } finally { vr.disabled = false; } };

function size() { if (renderer.xr.isPresenting) return; const w = innerWidth, h = innerHeight; renderer.setSize(w, h); camera.aspect = w / h; camera.fov = w > h ? 72 : 88; camera.updateProjectionMatrix(); } addEventListener('resize', size); size();

const chase = new THREE.Vector3(), tmp = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), eye = new THREE.Vector3(), look = new THREE.Vector3();
// frames per second, averaged over the last 5 seconds
const seen5 = []; let fpsText = '';
function countFrame(now) { if (seen5.length && now - seen5.at(-1) > 1) seen5.length = 0; seen5.push(now); while (now - seen5[0] > 5) seen5.shift(); const span = now - seen5[0]; bike.fps = span > .5 ? (seen5.length - 1) / span : 0; const t = bike.fps ? Math.round(bike.fps) + ' fps' : '– fps'; if (t !== fpsText) $('fps').textContent = fpsText = t; }
let slowFor = 0, avg = 13.9, drops = 0;
function rules(dt) {
  if (hold.repair > 0) { if (hold.repair > 1) { hold.repair = -99; repair(bike); note.show('Repaired', '', 2); audio.chime([392, 523, 659]); buzz('right', .5, 150); } else note.show('Hold to repair…', '', .3); }
  if (hold.restart > 0) { if (hold.restart > 1) { hold.restart = -99; reset(bike); restartLap(laps); laps.s = 0; updateLaps(laps, bike, 0); note.show('Back at the start', '', 2); audio.chime([659, 523]); } else note.show('Hold to restart…', '', .3); }
}
function sim(dt) {
  acc = Math.min(acc + dt, .1); const H = 1 / 120;
  while (acc >= H) { acc -= H; const i = mode === 'title' ? autopilot(bike, { skill: .75, cruise: 25, alt: 12, wave: true }) : inp; if (mode === 'title') Object.assign(inp, i); step(bike, i, H); const ev = updateLaps(laps, bike, H);
    if (mode === 'ride' && ev) { if (ev === 'start') { note.show('Go!', '', 1.6); audio.chime([659, 988]); } else if (ev === 'missed') note.show('You left the canyon', 'This lap needs that section', 3); else { note.show((ev === 'best' ? 'Best lap  ' : 'Lap  ') + clock(laps.last), '', 5); audio.chime(ev === 'best' ? [523, 659, 784, 1047] : [523, 659]); if (ev === 'best') store.set('best', laps.best); } } }
  bike.power = inp.twist;
  for (const e of bike.events.splice(0)) { if (mode !== 'ride') continue; audio.hit(e.v); const L = e.rotor % 2 === 0, s = e.type === 'scrape' ? .25 : Math.min(1, .3 + e.v / 14); buzz('left', L ? s : s * .4, 40 + e.v * 12); buzz('right', L ? s * .4 : s, 40 + e.v * 12);
    if (e.type !== 'scrape') { model.rotors[e.rotor].grp.getWorldPosition(tmp); for (let i = 0; i < Math.min(20, e.v * 1.5); i++) smoke.puff(tmp, look.set(bike.vel.x, bike.vel.y, bike.vel.z), true); }
    const name = ['Front left', 'Front right', 'Rear left', 'Rear right'][e.rotor]; if (e.type === 'dead') note.show(`${name} rotor lost`, 'You can still fly on three. Hold A (or R) to repair', 5); else if (e.type === 'bent') note.show(`${name} rotor bent`, 'It will pull to that side', 3); }
}
function frame(ms, xrf) {
  const now = ms / 1000, dt = Math.min(.1, Math.max(0, now - (frame.t ?? now))); frame.t = now; if (!world) return; countFrame(now); time += dt; const vrOn = renderer.xr.isPresenting && xrf;
  if (window.__game?.freeze) { draw(0, vrOn); return; }
  if (!paused) { if (mode === 'ride') { if (vrOn) readXR(xrf, dt); else readFlat(dt); rules(dt); } sim(dt); }
  draw(dt, vrOn);
  if (vrOn && !paused && dt > 0) { avg += (dt * 1000 - avg) * .03; slowFor = avg > 15.2 ? slowFor + dt : Math.max(0, slowFor - dt * .3); if (slowFor > 2) { slowFor = 0; world.detail = Math.max(.4, world.detail - .15); renderer.xr.setFoveation(1); if (++drops === 4 && quality === 'sharp') { quality = 'smooth'; store.set('quality', quality); $('quality').value = quality; note.show('Running a bit slow', 'Leave VR and come back for a smoother picture', 5); } } } // falling behind: draw fewer far plants
}
let rumbleAt = 0, bend = 0; // bend: the eyes lead into a turn
function draw(dt, vrOn) {
  const b = bike, p = b.pos; model.root.position.set(p.x, p.y, p.z); const flatRide = !vrOn && view === 'ride' && mode === 'ride'; // on a flat screen the eyes stay on the horizon, and the bike in front is drawn tipping less, so the dashboard stays in sight
  model.root.quaternion.setFromEuler(E.set(b.pitch * (flatRide ? .38 : 1), b.yaw, b.roll)); model.root.updateMatrixWorld();
  const lit = world.sunny(p.x, p.z, p.y); model.lit = (model.lit ?? lit) + (lit - (model.lit ?? lit)) * Math.min(1, dt * 7 + (dt ? 0 : 1));
  model.update(b, inp, laps, time, dt, model.lit);
  model.rider.visible = !(vrOn || view === 'ride' && mode === 'ride');
  if (!model.rider.visible) { rig.position.set(p.x, p.y, p.z); Q.setFromEuler(E.set(vrOn ? b.pitch * comfort : Math.max(0, b.pitch) * .15, b.yaw, b.roll * comfort)); rig.quaternion.copy(Q); if (!vrOn) { seat.position.set(0, 0, 0); seat.rotation.set(0, 0, 0); camera.position.copy(EYE); const k = 1 - Math.exp(-dt * 12), back = (peek.still += dt) > 1 ? Math.exp(-dt * 3) : 1; peek.tx *= back; peek.ty *= back; bend += (b.roll * .3 - bend) * (1 - Math.exp(-dt * 4)); peek.x += (peek.tx - peek.x) * k; peek.y += (peek.ty - peek.y) * k; camera.rotation.set(-.12 + peek.y, peek.x + bend, 0, 'YXZ'); } }
  else { // follow camera
    const sy = Math.sin(b.yaw), cy = Math.cos(b.yaw), tt = mode === 'title', side = tt ? Math.sin(time * .13) * 3.4 : 0; tmp.set(p.x + sy * 5.8 + cy * side, p.y + (tt ? 1.5 + Math.sin(time * .09) * .8 : 2), p.z + cy * 5.8 - sy * side); if (chase.distanceTo(tmp) > 40) chase.copy(tmp); chase.lerp(tmp, 1 - Math.exp(-dt * 5)); rig.position.copy(chase); rig.quaternion.identity(); seat.position.set(0, 0, 0); seat.rotation.set(0, 0, 0); camera.position.set(0, 0, 0); camera.rotation.order = 'XYZ'; rig.updateMatrixWorld();
    const ox = mode === 'title' && innerWidth > 700 ? -3 : 0; look.set(p.x - sy * 5 + cy * ox, p.y + .7 + (innerWidth < innerHeight && tt ? -5 : 0), p.z - cy * 5 - sy * ox); camera.lookAt(look); }
  rig.updateMatrixWorld(); camera.getWorldPosition(eye);
  sunL.position.set(p.x + SUN[0] * 20, p.y + SUN[1] * 20, p.z + SUN[2] * 20); sunL.target.position.set(p.x, p.y, p.z); sunL.intensity = 5.2 * model.lit; sky.intensity = .75 + .35 * model.lit;
  U.uBike.value.set(p.x, p.y, p.z); world.dust.uEye.value.copy(eye); world.dust.uVel.value.set(b.vel.x, b.vel.y, b.vel.z); world.dust.uLitUp.value = model.lit;
  b.health.forEach((h, i) => { if (h < 1 && dt && Math.random() < dt * (h ? 6 : 26)) { model.rotors[i].grp.getWorldPosition(tmp); smoke.puff(tmp, look.set(b.vel.x, b.vel.y, b.vel.z), false); } }); smoke.update(dt); if (dt) world.flock.step(Math.min(dt, .05), time, p);
  camera.getWorldDirection(tmp); { const l = Math.hypot(tmp.x, tmp.z) || 1; world.update(time, eye, tmp.x / l, tmp.z / l); } note.tick(); note.mesh.visible &&= mode === 'ride'; if (!vrOn) { $('say').textContent = view === 'chase' ? note.text.split('|')[0] : ''; }
  audio.update(b, time); if (vrOn && dt && time > rumbleAt) { rumbleAt = time + .09; const bent = b.health.some(h => h > 0 && h < 1) ? .22 : 0, v = b.grounded ? .03 : .05 + .07 * inp.twist + (inp.boost ? .25 : 0) + bent; buzz('left', v, 100); buzz('right', v, 100); }
  renderer.render(scene, camera);
}
(async () => {
  try {
    const data = await loadAll('assets/', f => { $('bar').style.width = Math.min(100, f * 100) + '%'; }); document.fonts?.load?.("800 100px 'Sofia Sans Condensed'").catch(() => {});
    world = buildWorld(scene, data, PAD);
    const pm = new THREE.PMREMGenerator(renderer), es = new THREE.Scene(), dome = world.sky.clone(); es.add(dome); const gm = new THREE.Mesh(new THREE.CylinderGeometry(30, 30, 16, 24, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(.42, .17, .09), side: THREE.BackSide })), gf = new THREE.Mesh(new THREE.CircleGeometry(30, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(.22, .12, .075) })); gm.position.y = 1; gf.rotation.x = -Math.PI / 2; gf.position.y = -7; es.add(gm, gf); dome.renderOrder = -1;
    const tm = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping; const env = pm.fromScene(es, .02).texture; renderer.toneMapping = tm;
    model = buildBike(env); scene.add(model.root); smoke = buildSmoke(scene); demoStart(); window.__game = { THREE, scene, camera, renderer, bike, laps, bars, inp, world, model, startRide, toTitle, get view() { return view; }, set view(v) { view = v; }, get mode() { return mode; }, get time() { return time; }, note, hold, trackAt, seat, rig, store, set comfort(v) { comfort = v; }, eye };
    renderer.compile(scene, camera); $('load').hidden = true; $('go').hidden = false;
  } catch (e) { console.error(e); $('msg').textContent = 'The canyon did not load: ' + e.message; }
})();
renderer.setAnimationLoop(frame);
