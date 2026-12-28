// Runs the real game in a pretend Quest 3 (IWER, by Meta) with a pretend T-bar.
// Needs: npm i playwright iwer, and a web server on port 8123 in this folder.
//   IWER=path/to/iwer.min.js node tests/headset.cjs [folder for pictures]
const { chromium } = require('playwright'), path = require('path'), out = process.argv[2];
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] }), p = await b.newPage({ viewport: { width: 760, height: 380 } });
  let bad = 0; const ok = (n, v, x = '') => { console.log((v ? 'ok  ' : 'BAD ') + n + (x ? '  -> ' + x : '')); if (!v) bad++; };
  p.on('pageerror', e => { bad++; console.log('PAGE ERROR', e.stack); }); p.on('console', m => { if (m.type() === 'error') console.log('console:', m.text().slice(0, 500)); });
  await p.addInitScript({ path: process.env.IWER }); await p.addInitScript(() => { const I = window.IWER, d = window.xr = new I.XRDevice(I.metaQuest3); d.installRuntime({ forceInstall: true }); d.stereoEnabled = true; d.position.set(.18, 1.5, .02); d.quaternion.set(-.12 * Math.cos(.25), .247, .12 * .247, .96); });
  await p.goto('http://127.0.0.1:8123/'); await p.waitForFunction('window.__game', { timeout: 40000 });
  await p.evaluate(async () => { const { tbar } = await import('/tests/tbar.mjs'), { FEEL } = await import('/src/bars.js'), { autopilot } = await import('/src/autopilot.js'); window.H = { push: 0, lean: 0, twist: 0, face: .5, fly: null };
    const pose = () => { const t = tbar(H); ['left', 'right'].forEach((s, i) => { const c = xr.controllers[s], q = t[i]; c.position.set(q.position.x, q.position.y, q.position.z); c.quaternion.set(q.quaternion.x, q.quaternion.y, q.quaternion.z, q.quaternion.w); }); };
    // the grip is offset from the aim pose IWER moves, which is fine: any fixed mounting must work
    const loop = () => { if (H.fly) { const w = autopilot(__game.bike, H.fly); H.push = w.pitch * FEEL.reach * .97; H.lean = w.roll * FEEL.sway * .9; H.twist = w.twist * FEEL.turn; } pose(); setTimeout(loop, 8); }; loop();
    window.press = (s, k, v) => xr.controllers[s].updateButtonValue(k, v); window.sleep = ms => new Promise(r => { const t = __game.time + ms / 1000, f = () => __game.time >= t ? r() : setTimeout(f, 4); f(); }); // game time, as this computer may draw slowly
    const g = __game, real = g.renderer.render.bind(g.renderer); window.drawOn = true; g.renderer.render = (a, b) => { if (drawOn) real(a, b); }; });
  const G = f => p.evaluate(f), wait = ms => p.evaluate(ms => sleep(ms), ms), shot = async n => { if (!out) return; await p.evaluate(() => { drawOn = true; __game.freeze = true; }); await p.waitForTimeout(900); await p.screenshot({ path: path.join(out, 's_' + n + '.png') }); await p.evaluate(() => { drawOn = false; __game.freeze = false; }); };
  ok('the VR button appears', await p.isVisible('#vr')); await p.click('#vr', { timeout: 5000 }); await p.waitForTimeout(1500); await G(() => { drawOn = false; });
  ok('VR starts and asks for the bars', await G(() => __game.renderer.xr.isPresenting && /Hold the bars/.test(__game.note.text)), await G(() => __game.note.text)); await shot('vr1');
  await G(async () => { press('right', 'trigger', 1); await sleep(350); press('right', 'trigger', 0); await sleep(300); });
  ok('a trigger sets the bars', await G(() => __game.bars.ready));
  const fit = await G(() => { const g = __game, V = g.THREE.Vector3, a = g.seat.localToWorld(new V(g.bars.mid.x, g.bars.mid.y, g.bars.mid.z)), q = g.rig.localToWorld(new V(0, .5, -.6)), r = new V(g.bars.right.x, 0, g.bars.right.z).applyQuaternion(g.seat.getWorldQuaternion(new g.THREE.Quaternion())), w = new V(Math.cos(g.bike.yaw), 0, -Math.sin(g.bike.yaw)); return [a.distanceTo(q), r.dot(w)]; });
  ok('real bars line up with the bars you see', fit[0] < .02 && fit[1] > .999, `${(fit[0] * 1000).toFixed(1)} mm off`);
  await wait(500); ok('stays on the pad with the throttle closed', await G(() => __game.bike.grounded));
  await G(async () => { H.twist = .8; await sleep(2200); }); const y = await G(() => __game.bike.pos.y); ok('twisting the right grip takes off', y > 5, y.toFixed(1) + ' m');
  await shot('vr2'); await G(() => { H.fly = { skill: .6, cruise: 22, alt: 13 }; }); await wait(16000);
  const f = await G(() => ({ s: __game.laps.s, v: __game.bike.speed, run: __game.laps.running, h: __game.bike.health })); ok('flies down the canyon using only the bars', f.v > 8 && f.run, `${(f.v * 3.6).toFixed(0)} km/h, ${f.s.toFixed(0)} m along, rotors ${f.h}`); await shot('vr3');
  const head = await G(async () => { const V = __game.THREE.Vector3, q = xr.quaternion, old = [q.x, q.y, q.z, q.w], dir = () => { const v = __game.camera.getWorldDirection(new V()); return Math.atan2(-v.x, -v.z) - __game.bike.yaw; }; drawOn = true; await sleep(300); const a = dir(); q.set(0, Math.sin(.95), 0, Math.cos(.95)); await sleep(400); const b = dir(); q.set(...old); await sleep(300); drawOn = false; return Math.atan2(Math.sin(b - a), Math.cos(b - a)) * 57.3; }); ok('turning your head turns the view, not the bike', head > 60 && head < 100, head.toFixed(0) + ' degrees left');
  const bo = await G(async () => { press('left', 'x-button', 1); await sleep(350); const v = __game.inp.boost; press('left', 'x-button', 0); await sleep(300); return [v, __game.inp.boost]; }); ok('left X boosts, and stops', bo[0] && !bo[1]);
  const fix = await G(async () => { __game.bike.health[0] = 0; press('right', 'a-button', 1); await sleep(300); const early = __game.bike.health[0]; await sleep(1500); press('right', 'a-button', 0); return [early, __game.bike.health[0]]; }); ok('holding A repairs, a quick tap does not', fix[0] === 0 && fix[1] === 1);
  await G(async () => { H.fly = null; H.push = H.lean = 0; H.twist = .52; xr.controllers.left.connected = false; await sleep(1800); }); ok('losing a controller warns and levels out', await G(() => /Cannot see/.test(__game.note.text) && Math.abs(__game.inp.pitch) < .1)); await G(() => { xr.controllers.left.connected = true; });
  await G(async () => { H.twist = 0; press('right', 'b-button', 1); await sleep(1700); press('right', 'b-button', 0); await sleep(200); }); ok('holding B goes back to the start', await G(() => { const b = __game.bike, L = __game.laps; return b.speed < 3 && !L.running && L.s > 4200; }));
  await G(async () => { H.push = .05; press('left', 'trigger', 1); press('right', 'trigger', 1); await sleep(1700); press('left', 'trigger', 0); press('right', 'trigger', 0); await sleep(200); }); ok('both triggers re-centre the bars', await G(() => Math.abs(__game.inp.pitch) < .05));
  await G(() => __game.renderer.xr.getSession().end()); await p.waitForTimeout(600); ok('leaving VR goes back to the title', await G(() => __game.mode === 'title' && !__game.renderer.xr.isPresenting));
  await b.close(); console.log(bad ? bad + ' FAILED' : 'Headset test passed.'); process.exit(bad ? 1 : 0);
})().catch(e => { console.log('CRASH', e.message); process.exit(1); });
