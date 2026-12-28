// How the bike flies. Four rotors, each with its own push. The rider only sets
// lean, tilt and power; a small flight computer shares that out between rotors,
// just like a real drone. No graphics in here, so it can be tested on its own.
import { solid, PAD, clamp, lerp } from './world.js';
export const G = 9.81;
export const TUNE = {
  maxTilt: 0.68,      // nose-down angle with the bar fully forward (radians)
  maxTiltBack: 0.50,  // nose-up angle with the bar fully back
  maxLean: 0.80,      // lean angle with the bar fully sideways
  power: 8.5,         // extra push at full twist (m/s2). Half twist = hover
  sink: 14,           // how hard it drops with the grip closed (m/s2)
  dive: 1,            // gentle sink when the nose is fully down (m/s2)
  boost: 15,          // extra push while boost is held (m/s2)
  drag: 0.0052,       // air drag
  bend: 7, kill: 15,  // hit speeds (m/s) that bend / knock out a rotor
};
// front-left, front-right, rear-left, rear-right
export const ROTORS = [[-.98, .02, -1.42], [.98, .02, -1.42], [-.98, .1, 1.32], [.98, .1, 1.32]];
const SX = [-1, 1, -1, 1], SP = [1, 1, -1, -1], SPIN = [1, -1, -1, 1], TMAX = 7.2, ARM = 3;
const REST = .62;

export function makeBike() {
  const b = { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, roll: 0, wy: 0, wp: 0, wr: 0,
    health: [1, 1, 1, 1], thrust: [0, 0, 0, 0], spin: [0, 0, 0, 0], grounded: true, speed: 0, clear: 5, under: 5, t: 0, cool: 0, events: [], boost: false };
  reset(b); return b;
}
export function reset(b) {
  Object.assign(b.pos, { x: PAD.x, y: PAD.y + REST, z: PAD.z }); Object.assign(b.vel, { x: 0, y: 0, z: 0 });
  b.yaw = PAD.yaw; b.pitch = b.roll = b.wy = b.wp = b.wr = b.cool = 0; b.grounded = true; b.health.fill(1); b.thrust.fill(0);
}
export const repair = b => b.health.fill(1);

const m = new Float64Array(9);
export function rotation(b) { // YXZ order, columns = right, up, back
  const a = Math.cos(b.pitch), s = Math.sin(b.pitch), c = Math.cos(b.yaw), d = Math.sin(b.yaw), e = Math.cos(b.roll), f = Math.sin(b.roll);
  m[0] = c * e + d * f * s; m[1] = d * e * s - c * f; m[2] = a * d;
  m[3] = a * f; m[4] = a * e; m[5] = -s;
  m[6] = c * f * s - d * e; m[7] = d * f + c * e * s; m[8] = a * c; return m;
}
function damage(b, i, v) {
  const dead = b.health.filter(h => h === 0).length;
  if (v > TUNE.kill && !dead) { b.health[i] = 0; b.events.push({ type: 'dead', rotor: i, v }); }
  else if (v > TUNE.bend && b.health[i] > 0) {
    const h = b.health[i] - (v > 11 ? .45 : .3);
    if (h < .35 && !dead) { b.health[i] = 0; b.events.push({ type: 'dead', rotor: i, v }); }
    else { b.health[i] = Math.max(.4, h); b.events.push({ type: 'bent', rotor: i, v }); }
  } else b.events.push({ type: v > 2.5 ? 'bump' : 'scrape', rotor: i, v });
}

/** One small step. inp: { pitch -1..1 (+ = bar forward), roll -1..1 (+ = right), twist 0..1, boost } */
export function step(b, inp, dt) {
  b.t += dt; b.cool -= dt; b.boost = !!inp.boost;
  const p = b.pos, v = b.vel, sy = Math.sin(b.yaw), cy = Math.cos(b.yaw);
  const fwd = -v.x * sy - v.z * cy, side = v.x * cy - v.z * sy; // along the nose / to the right
  // 1. what the rider is asking for
  let tp = inp.pitch > 0 ? -inp.pitch * TUNE.maxTilt : -inp.pitch * TUNE.maxTiltBack, tr = -inp.roll * TUNE.maxLean;
  const twist = clamp(inp.twist, 0, 1), idle = b.grounded && twist < .42 && !inp.boost;
  if (b.grounded) { tp *= .15; tr *= .15; }
  const tilt = Math.max(.6, Math.cos(b.pitch) * Math.cos(b.roll)), comp = lerp(1, 1 / tilt, .92);
  // Power goes where the bike points: level = up, nose down = forward. Fully nose down, only a little of it still lifts.
  const down = clamp(-b.pitch / TUNE.maxTilt, 0, 1), extra = twist > .5 ? (twist - .5) * 2 * TUNE.power : 0, kick = inp.boost ? TUNE.boost : 0, up = 1 - .85 * down;
  const climb = twist > .5 ? extra * up : (twist - .5) * 2 * TUNE.sink * (.6 + .4 * Math.min(1, b.clear / 6));
  let F = idle ? 1.5 : Math.max(0, G + climb - TUNE.dive * down) * comp + kick * up;
  const surge = b.grounded ? 0 : (extra * .55 + kick * .85) * down;
  // 2. the flight computer: torque needed to reach those angles
  const wantR = clamp(42 * (tr - b.roll) - 12 * b.wr, -30, 30) / ARM, wantP = clamp(36 * (tp - b.pitch) - 11.5 * b.wp, -30, 30) / ARM;
  const T = b.thrust; for (let i = 0; i < 4; i++) T[i] = F / 4 + (SX[i] * wantR + SP[i] * wantP) / 4;
  for (let k = 0; k < 14; k++) { // share the work out, respecting broken rotors
    let R = 0, P = 0, S = 0; for (let i = 0; i < 4; i++) { T[i] = clamp(T[i], 0, TMAX * b.health[i]); R += SX[i] * T[i]; P += SP[i] * T[i]; S += T[i]; }
    for (let i = 0; i < 4; i++) T[i] += .25 * ((wantR - R) * SX[i] + (wantP - P) * SP[i] + .13 * (F - S));
  }
  // 3. what the rotors really give
  let R = 0, P = 0, S = 0, Y = 0;
  for (let i = 0; i < 4; i++) {
    T[i] = clamp(T[i], 0, TMAX * b.health[i]); const hurt = 1 - b.health[i];
    const real = T[i] * (1 - hurt * (.30 + .24 * Math.sin(b.t * 23 + i * 2) + .16 * Math.sin(b.t * 7.3 + i)));
    R += SX[i] * real; P += SP[i] * real; S += real; Y += SPIN[i] * real;
    const sp = b.health[i] === 0 ? 0 : idle ? .22 : .45 + .55 * Math.sqrt(real / TMAX); b.spin[i] += (sp - b.spin[i]) * Math.min(1, dt * 6);
  }
  if (b.health.includes(0)) { R += (wantR - R) * .5; P += (wantP - P) * .5; } // a gyro in the frame helps out on three rotors: hard, but saveable
  b.wr += R * ARM * dt; b.wp += P * ARM * dt;
  b.wr *= 1 - Math.min(1, .3 * dt); b.wp *= 1 - Math.min(1, .3 * dt);
  b.roll = clamp(b.roll + b.wr * dt, -1.25, 1.25); b.pitch = clamp(b.pitch + b.wp * dt, -1.1, 1.1);
  // 4. the nose follows the lean, like carving a bend
  const turn = b.grounded ? 0 : clamp(G * Math.tan(clamp(b.roll, -1, 1)) / Math.max(9, Math.abs(fwd)) * 1.2, -1.25, 1.25) + Y * .035;
  b.wy += (turn - b.wy) * Math.min(1, dt * 9); b.yaw += b.wy * dt;
  // 5. forces
  const M = rotation(b), ground = Math.max(0, 1 - b.clear / 3) * 1.6; let lift = S + (b.grounded ? 0 : ground);
  const sp = Math.hypot(v.x, v.y, v.z), D = TUNE.drag * sp + .04;
  const power4 = (b.health[0] + b.health[1] + b.health[2] + b.health[3]) / 4;
  let ax = M[1] * lift - v.x * D, ay = M[4] * lift - G - v.y * (D + .75 - .55 * down * clamp(1 - twist * 2, 0, 1)), az = M[7] * lift - v.z * D;
  ax -= sy * surge * power4; az -= cy * surge * power4;
  if (!b.grounded && b.under < 14) { const over = -v.y - (3.2 + Math.max(0, b.under - 1) * 1.1); if (over > 0) ay += Math.min(26, over * 6) * power4; } // soft catch near the ground
  const slip = -side * .75; ax += cy * slip; az += -sy * slip;                 // body side-area: stops endless sliding
  if (b.pitch > 0 && fwd > 0) ay += Math.min(14, .055 * fwd * fwd * b.pitch); // nose up at speed: swoop up
  v.x += ax * dt; v.y += ay * dt; v.z += az * dt;
  if (p.y > 135) v.y -= (p.y - 135) * .4 * dt * 10;
  p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt;
  // 6. touching things
  let touch = false; b.clear = 99;
  const c0 = solid(p.x, p.y, p.z); b.clear = c0.dist; b.under = c0.ny > .75 ? c0.dist : 99;
  if (c0.dist < 3.2) for (let i = 0; i < 5; i++) {
    const o = i < 4 ? ROTORS[i] : [0, 0, 0], r = i < 4 ? .60 : REST;
    const ox = M[0] * o[0] + M[1] * o[1] + M[2] * o[2], oy = M[3] * o[0] + M[4] * o[1] + M[5] * o[2], oz = M[6] * o[0] + M[7] * o[1] + M[8] * o[2];
    const h = solid(p.x + ox, p.y + oy, p.z + oz), deep = r - h.dist; if (deep <= 0) continue;
    const vn = v.x * h.nx + v.y * h.ny + v.z * h.nz, flat = h.ny > .8;
    if (flat && Math.abs(vn) < 3) touch = true;
    p.x += h.nx * deep; p.y += h.ny * deep; p.z += h.nz * deep;
    if (vn < 0) {
      const hit = -vn, back = (hit > 1.2 ? .38 : 0) + 1;
      v.x -= h.nx * vn * back; v.y -= h.ny * vn * back; v.z -= h.nz * vn * back;
      const fr = 1 - Math.min(.35, hit * .02 + (h.water ? .02 : .004)); v.x *= fr; v.z *= fr;
      if (!flat) { // glance off: nose swings along the wall, never into it
        const nr = h.nx * cy - h.nz * sy; b.wy -= clamp(nr, -1, 1) * Math.min(1.1, hit * .09 + .02);
        b.wr += clamp(nr, -1, 1) * -Math.min(2.2, hit * .16);
      }
      if (b.cool <= 0 && hit > .6) { damage(b, i < 4 ? i : (h.nx * cy - h.nz * sy > 0 ? 0 : 1), h.water ? hit * .6 : hit); b.cool = hit > 2.5 ? .5 : .18; }
    }
  }
  if (touch && !(twist > .55 || inp.boost)) { const k = Math.exp(-3.5 * dt); v.x *= k; v.z *= k; b.grounded = sp < 5; } else if (!touch && c0.dist > REST + .25 || twist > .55 || inp.boost) b.grounded = false;
  b.speed = Math.hypot(v.x, v.y, v.z);
}
