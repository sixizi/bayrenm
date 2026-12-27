// The football: an original design, and its flight. `stepBall` is pure (no three.js, no DOM, no clock), so Node can test it.
import * as THREE from '../vendor/three/three.module.js';
import { PITCH, DUGOUTS, depthAt } from './plan.js';

// Laws of the game: goal 7.32 x 2.44 m between the inner faces, round posts of 12 cm; ball of 69 cm girth, 430 g.
export const GOAL = { w: 7.32, h: 2.44, r: 0.06, x: PITCH.length / 2 - 0.06, depth: 2.0, topDepth: 1.7 };
export const BALL = { r: 0.11, m: 0.43 };
/** LED boards as seen from the pitch: left end -> right end [x, z]. The way to the tunnel and the dugouts stays free. */
export const BOARD = { h: 0.9 };
export const BOARDS = [
  { a: [51, 38.5], b: [-51, 38.5] }, { a: [57.5, -33], b: [57.5, 33] }, { a: [-57.5, 33], b: [-57.5, -33] },
  { a: [-51, -38.5], b: [-23, -38.5] }, { a: [23, -38.5], b: [51, -38.5] },
];

// Where the other solid things stand. js/pitch.js draws them from the same numbers, so what one sees is what the ball hits.
export const DUG = { back: -1.5, front: 1.3, step: 0.24, rows: [{ z: -0.88, y: 0.24 }, { z: 0.12, y: 0 }] };       // z from the middle of a dugout
export const STANCHION = { x: GOAL.x + GOAL.depth + 0.85, z: GOAL.w / 2 + GOAL.r + 0.35, r: 0.035, h: 2.85 };
export const FLAG = { r: 0.0175, h: 1.64 };
export const TABLE = { x: 6.7, z: -38.9 };                                                                          // the fourth official
export const CAMERAS = [-1, 1].flatMap(s => [{ x: s * 58.7, z: 9.5, yaw: -s * Math.PI / 2 + s * 0.12 }, { x: s * 58.7, z: -9.5, yaw: -s * Math.PI / 2 - s * 0.12 }, { x: s * 33, z: -39.9, yaw: -s * 0.2 }]);
export const SPRINKLERS = [-1, 1].flatMap(s => [[17, 36.2], [40, 36.2], [17, -36.2], [40, -36.2], [54.7, 17], [54.7, -17]].map(([x, z]) => [s * x, z]));
export const RIG = { x: 59.15, z: 21, length: 9, half: 0.6, h: 1.4 };                                               // grow lights, one at each end

/** What stops the ball besides goals, boards and the stand: boxes { x0, x1, y0, y1, z0, z1 } and upright cylinders from the ground { x, z, r, h }. */
export const SOLIDS = (() => {
  const out = [], box = (x, z, w, d, y0, y1) => out.push({ x0: x - w / 2, x1: x + w / 2, y0, y1, z0: z - d / 2, z1: z + d / 2 }), pole = (x, z, r, h) => out.push({ x, z, r, h });
  for (const { x, z, w } of DUGOUTS) {
    const slab = (z0, z1, y0, y1) => box(x, z + (z0 + z1) / 2, w, z1 - z0, y0, y1);
    slab(DUG.back, -0.35, 0, 1.5); slab(-0.35, 0.46, 0, 1.27);                                                      // the two rows of seats
    slab(DUG.back, -1.05, 1.4, 1.98); slab(-1.2, -0.55, 1.9, 2.27); slab(-0.65, DUG.front + 0.04, 2.24, 2.41);      // back and roof, in three steps
    for (const s of [-1, 1]) box(x + s * w / 2, z + (DUG.back + 0.42) / 2, 0.06, 0.42 - DUG.back, 0, 2.34);
    box(x + w / 2 - 0.6, z + 0.9, 0.52, 0.36, 0, 0.42);                                                             // kit case
  }
  const { x, z } = TABLE; box(x, z, 2, 0.62, 0, 0.76); box(x - 0.5, z + 0.05, 0.56, 0.16, 0.76, 1.2); box(x - 0.025, z - 0.6, 1.5, 0.68, 0, 1.27); box(x + 1.42, z + 0.15, 0.62, 0.2, 0, 0.55);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { pole(sx * PITCH.length / 2, sz * PITCH.width / 2, FLAG.r, FLAG.h); pole(sx * STANCHION.x, sz * STANCHION.z, STANCHION.r, STANCHION.h); }
  for (const c of CAMERAS) { const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw); pole(c.x, c.z, 0.35, 1.8); pole(c.x + 0.15 * cs - 0.95 * sn, c.z - 0.15 * sn - 0.95 * cs, 0.22, 0.65); }          // pedestal, stool
  for (const [sx, sz] of SPRINKLERS) pole(sx, sz, 0.06, 0.23);
  for (const s of [-1, 1]) box(s * RIG.x, s * RIG.z, 2 * RIG.half, RIG.length, 0, RIG.h);
  return out;
})();

const G = 9.81, DRAG = 0.0133, MAGNUS = 0.0058, SPIN_LOSS = 0.25;      // drag and lift of a 22 cm ball at Cd 0.25, per kg
const TURF = { bounce: 0.6, slide: 0.45, roll: 0.75, rollV: 0.06 };     // natural turf: restitution, friction, rolling loss m/s2 and 1/s
const MAX_STEP = 1 / 240;                                               // 30 m/s moves 12 cm: less than ball + post

export const restingBall = (x = 0, z = 0) => ({ p: [x, BALL.r, z], v: [0, 0, 0], w: [0, 0, 0] });

/**
 * Advance a ball by dt seconds. Returns a new state { p, v, w, events }; the argument is not changed.
 * p = centre (m), v = velocity (m/s), w = spin (rad/s). events: [{ type: 'bounce'|'post'|'pole'|'solid'|'net'|'board'|'wall'|'goal'|'out', speed, side? }]
 */
export function stepBall(ball, dt, things = { boards: BOARDS, solids: SOLIDS }) {
  const p = [...ball.p], v = [...ball.v], w = [...ball.w], events = [];
  const n = Math.max(1, Math.ceil(dt / MAX_STEP)), h = dt / n;
  for (let i = 0; i < n; i++) subStep(p, v, w, h, things, events);
  return { p, v, w, events };
}

function subStep(p, v, w, h, things, events) {
  const r = BALL.r, from = [...p], was = where(p), low = p[1] <= r + 1e-4 && Math.abs(v[1]) < 0.35, speed = Math.hypot(...v);
  // flight
  const k = DRAG * speed;
  const ax = -k * v[0] + MAGNUS * (w[1] * v[2] - w[2] * v[1]), ay = -k * v[1] + MAGNUS * (w[2] * v[0] - w[0] * v[2]) - G, az = -k * v[2] + MAGNUS * (w[0] * v[1] - w[1] * v[0]);
  v[0] += ax * h; v[2] += az * h; if (!low) v[1] += ay * h; else { v[1] = 0; p[1] = r; }
  const loss = Math.exp(-SPIN_LOSS * h); w[0] *= loss; w[1] *= loss; w[2] *= loss;
  if (low) {
    // sliding until the skin moves with the turf, then rolling
    const sx = v[0] + w[2] * r, sz = v[2] - w[0] * r, s = Math.hypot(sx, sz);
    if (s > 0.02) skid(v, w, sx, sz, s, Math.min(TURF.slide * G * h, s / 2.5));
    const u = Math.hypot(v[0], v[2]), d = s > 0.1 ? 0 : Math.min(u, (TURF.roll + TURF.rollV * u) * h), f = u > 1e-6 ? (u - d) / u : 0;
    v[0] *= f; v[2] *= f; w[0] *= f; w[2] *= f; w[1] *= 1 - Math.min(1, 3 * h);
  }
  p[0] += v[0] * h; p[1] += v[1] * h; p[2] += v[2] * h;
  // ground
  if (p[1] < r) {
    p[1] = r;
    if (v[1] < 0) { const hit = -v[1], e = hit > 0.7 ? TURF.bounce : 0;
      const sx = v[0] + w[2] * r, sz = v[2] - w[0] * r, s = Math.hypot(sx, sz); if (s > 1e-6) skid(v, w, sx, sz, s, Math.min(TURF.slide * (1 + e) * hit, s / 2.5));
      v[1] = hit * e; if (hit > 0.7) events.push({ type: 'bounce', speed: hit }); }
  }
  collide(from, p, v, w, things, events, h);
  // over the line with the whole ball
  const now = where(p);
  if (!was.over && now.over) events.push(now.goal ? { type: 'goal', side: Math.sign(p[0]), speed: Math.hypot(...v) } : { type: 'out', speed: Math.hypot(...v) });
}

/** Keep a ball that went from `from` to p (not further than its own radius) out of everything that stands on the field. Changes p, v, w. */
function collide(from, p, v, w, { boards, solids }, events, h = 0) {
  const r = BALL.r, was = where(from);
  for (let pass = 0; pass < 3; pass++) { let hit = false; for (const s of solids) hit = hitSolid(from, p, v, w, s, events, h) || hit; if (!hit) break; }
  // goals: two posts, the bar, and the net as soft sheets
  const side = Math.sign(p[0]) || 1, out = Math.abs(p[0]) - GOAL.x, zp = GOAL.w / 2 + GOAL.r, yb = GOAL.h + GOAL.r;
  if (out > -1 && out < GOAL.depth + 1 && Math.abs(p[2]) < zp + 1 && p[1] < yb + 1) {
    const sz = Math.sign(p[2]) || 1;
    if (p[1] < yb) hitRod(p, v, 0, 2, side * GOAL.x, sz * zp, events);
    if (Math.abs(p[2]) < zp) hitRod(p, v, 0, 1, side * GOAL.x, yb, events);
    if (out > GOAL.r && p[1] < yb) {
      const lean = GOAL.topDepth + (GOAL.depth - GOAL.topDepth) * (1 - p[1] / yb);                       // the back hangs a little outwards
      if (Math.abs(p[2]) < zp) sheet(p, v, w, 0, side * (GOAL.x + lean), was.out < lean + GOAL.r ? -side : side, events);
      if (out < lean) sheet(p, v, w, 2, sz * zp, was.az < zp ? -sz : sz, events);
    }
    if (out > GOAL.r && out < GOAL.topDepth && Math.abs(p[2]) < zp) sheet(p, v, w, 1, yb - 0.06, was.y < yb - 0.06 ? -1 : 1, events);
  }
  // boards, then the front wall of the stand
  if (p[1] < BOARD.h + r * 0.5) for (const b of boards) hitWall(p, v, b, events);
  const d = depthAt(p[0], p[2]);
  if (d > -r && p[1] < 1 + r) { const e = 0.01, nx = (depthAt(p[0] + e, p[2]) - d) / e, nz = (depthAt(p[0], p[2] + e) - d) / e, vn = v[0] * nx + v[2] * nz;
    p[0] -= nx * (d + r); p[2] -= nz * (d + r); if (vn > 0) { v[0] -= 1.45 * vn * nx; v[2] -= 1.45 * vn * nz; if (vn > 0.5) events.push({ type: 'wall', speed: vn }); } }
}

function where(p) {
  const ax = Math.abs(p[0]), az = Math.abs(p[2]), overX = ax > PITCH.length / 2 + BALL.r;
  return { out: ax - GOAL.x, az, y: p[1], over: overX || az > PITCH.width / 2 + BALL.r, goal: overX && az < GOAL.w / 2 && p[1] < GOAL.h };
}
/** True once the whole ball is over the touch line or the goal line (in a goal too). */
export const isOver = ball => where(ball.p).over;

// friction impulse j (m/s) against the slip of the contact point; a hollow ball gains 3/2 j / r of spin
function skid(v, w, sx, sz, s, j) { const jx = -j * sx / s, jz = -j * sz / s; v[0] += jx; v[2] += jz; w[2] += 1.5 * jx / BALL.r; w[0] -= 1.5 * jz / BALL.r; }
/** Ball against one solid. True when it was touching. */
function hitSolid(from, p, v, w, s, events, h) {
  const r = BALL.r, round = s.r !== undefined, R = round ? s.r + r : 0, n = [0, 0, 0];
  if (round ? p[1] >= s.h + r || Math.abs(p[0] - s.x) >= R || Math.abs(p[2] - s.z) >= R : p[0] <= s.x0 - r || p[0] >= s.x1 + r || p[2] <= s.z0 - r || p[2] >= s.z1 + r || p[1] <= s.y0 - r || p[1] >= s.y1 + r) return false;
  if (round) {
    let a = p[0] - s.x, b = p[2] - s.z, d = Math.hypot(a, b); const fa = from[0] - s.x, fb = from[2] - s.z;
    if (p[1] > s.h && d < s.r) { p[1] = s.h + r; n[1] = 1; }                                             // on top
    else {
      if (d < 1e-6 || a * fa + b * fb < 0) { a = fa; b = fb; d = Math.hypot(a, b); if (d < 1e-6) { a = 1; b = 0; d = 1; } } // went past the middle: back to the side it came from
      else if (p[1] > s.h ? Math.hypot(d - s.r, p[1] - s.h) >= r : d >= R) return false;
      n[0] = a / d; n[2] = b / d; p[0] = s.x + n[0] * R; p[2] = s.z + n[2] * R;
    }
  } else {
    const lo = [s.x0, s.y0, s.z0], hi = [s.x1, s.y1, s.z1], q = p.map((c, i) => Math.min(hi[i], Math.max(lo[i], c))), d = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    if (d >= r) return false;
    if (d > 1e-9) for (let i = 0; i < 3; i++) { n[i] = (p[i] - q[i]) / d; p[i] = q[i] + n[i] * r; }
    else {
      // the centre is inside: out through the face it came in by; if it was inside before, through the nearest face that is above the ground
      let axis = -1, sign = 1, best = -1; for (let i = 0; i < 3; i++) for (const t of [-1, 1]) { const out = t > 0 ? from[i] - hi[i] : lo[i] - from[i]; if (out > best && out >= 0) { best = out; axis = i; sign = t; } }
      if (axis < 0) { best = Infinity; for (let i = 0; i < 3; i++) for (const t of [-1, 1]) { if (i === 1 && t < 0 && s.y0 < 2 * r) continue; const deep = t > 0 ? hi[i] - p[i] : p[i] - lo[i]; if (deep < best) { best = deep; axis = i; sign = t; } } }
      n[axis] = sign; p[axis] = (sign > 0 ? hi[axis] : lo[axis]) + sign * r;
    }
  }
  const vn = v[0] * n[0] + v[1] * n[1] + v[2] * n[2];
  if (vn < 0) { const k = -vn > 0.7 ? 1.5 : 1; for (let i = 0; i < 3; i++) v[i] -= k * vn * n[i]; if (vn < -0.6) events.push({ type: round ? 'pole' : 'solid', speed: -vn }); }
  if (n[1] > 0.7) { const u = Math.hypot(v[0], v[2]), f = u > 1e-6 ? Math.max(0, u - 1.2 * h) / u : 0; v[0] *= f; v[2] *= f; w[0] = v[2] / r; w[2] = -v[0] / r; }   // it lies on top and rolls out
  return true;
}
// round rod across the axes (i, j) through (ci, cj)
function hitRod(p, v, i, j, ci, cj, events) {
  const a = p[i] - ci, b = p[j] - cj, d = Math.hypot(a, b), R = GOAL.r + BALL.r; if (d >= R || d < 1e-9) return;
  const ni = a / d, nj = b / d, vn = v[i] * ni + v[j] * nj; p[i] = ci + ni * R; p[j] = cj + nj * R;
  if (vn < 0) { v[i] -= 1.7 * vn * ni; v[j] -= 1.7 * vn * nj; if (vn < -0.4) events.push({ type: 'post', speed: -vn }); }
}
// slack net across axis i at c; `from` = side the ball is on. It gives way, takes most of the speed and lets the ball drop.
function sheet(p, v, w, i, c, from, events) {
  const d = (p[i] - c) * from; if (d >= BALL.r) return;
  const vn = v[i] * from; p[i] = c + from * Math.max(d, BALL.r * 0.2); if (vn >= 0) return;
  if (vn < -0.8) events.push({ type: 'net', speed: -vn, axis: i });
  v[i] = Math.min(0.9, -0.12 * vn) * from; for (let k = 0; k < 3; k++) { if (k !== i) v[k] *= 0.8; w[k] *= 0.6; }
}
function hitWall(p, v, { a, b }, events) {
  const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[2] - a[1]) * dz) / (dx * dx + dz * dz)));
  const ex = p[0] - a[0] - t * dx, ez = p[2] - a[1] - t * dz, d = Math.hypot(ex, ez), R = BALL.r + 0.05; if (d >= R || d < 1e-9) return;
  const nx = ex / d, nz = ez / d, vn = v[0] * nx + v[2] * nz; p[0] += nx * (R - d); p[2] += nz * (R - d);
  if (vn < 0) { v[0] -= 1.5 * vn * nx; v[2] -= 1.5 * vn * nz; if (vn < -0.5) events.push({ type: 'board', speed: -vn }); }
}

/** Speed given to the ball by a kick: dir = where the visitor looks, power 0..1, `side` = how far the ball lies to his right (m). */
export function kickVelocity(dir, power, side = 0) {
  const l = Math.hypot(dir.x, dir.z) || 1, k = Math.min(1, Math.max(0, power)), speed = 8 + 20 * k, up = Math.min(0.9, Math.max(0.02, dir.y + 0.08 + 0.14 * k)), c = Math.sqrt(1 - up * up);
  return { v: [dir.x / l * c * speed, up * speed, dir.z / l * c * speed], w: [0, Math.max(-1, Math.min(1, side * 2)) * 45 * k, 0] };
}

// ---------------------------------------------------------------------------------------------------------------- design
// Twelve curved panels in white; round a tilted belt runs a mountain skyline in two tones of teal under an amber line, with an
// amber sun at one end of the axis and a teal ring at the other: the arena's own mark, wrapped round a ball.
// Painted by direction, so nothing is pinched at the poles of the map.
function paintBall(W, H) {
  const f = (1 + Math.sqrt(5)) / 2, l = Math.hypot(1, f), C = [], unit = v => { const m = Math.hypot(...v); return v.map(q => q / m); }, cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  for (const a of [-1, 1]) for (const b of [-f, f]) C.push([0, a / l, b / l], [a / l, b / l, 0], [b / l, 0, a / l]);
  const A = Float64Array.from(C.flat()), up = unit([0.42, 0.86, 0.28]), e1 = unit(cross(up, [0, 0, 1])), e2 = cross(up, e1);
  const line = pts => { const n = 720, out = new Float64Array(n + 1); for (let i = 0; i <= n; i++) { const t = i / n * pts.length, k = Math.floor(t), a = pts[k % pts.length], b = pts[(k + 1) % pts.length]; out[i] = a + (b - a) * (t - k); } return t => out[Math.round(t * n)]; };
  const far = line([0.14, 0.40, 0.29, 0.62, 0.31, 0.40, 0.10, 0.34, 0.24, 0.66, 0.38, 0.52, 0.12, 0.44, 0.30, 0.58, 0.20, 0.30]), near = line([0.00, 0.20, 0.06, 0.34, 0.12, -0.06, 0.16, 0.36, 0.08, 0.22, -0.08, 0.18, 0.30, 0.02, 0.26, 0.10]), foot = line([-0.26, -0.20, -0.30, -0.16, -0.28, -0.22, -0.34, -0.18, -0.27]);
  const col = new Uint8Array(W * H * 4), bump = new Uint8Array(W * H * 4), sat = v => (v < 0 ? 0 : v > 1 ? 1 : v), white = [238, 238, 232], mist = [104, 160, 166], teal = [15, 76, 92], amber = [226, 152, 48], seam = [150, 154, 152], soft = 3.4 / H;
  const cos = new Float64Array(W), sin = new Float64Array(W); for (let x = 0; x < W; x++) { const ph = (x + 0.5) / W * 2 * Math.PI; cos[x] = -Math.cos(ph); sin[x] = Math.sin(ph); }
  for (let y = 0; y < H; y++) { const th = (1 - (y + 0.5) / H) * Math.PI, st = Math.sin(th), ny = Math.cos(th);
    for (let x = 0; x < W; x++) {
      const nx = cos[x] * st, nz = sin[x] * st, h = up[0] * nx + up[1] * ny + up[2] * nz, lon = Math.atan2(e2[0] * nx + e2[1] * ny + e2[2] * nz, e1[0] * nx + e1[1] * ny + e1[2] * nz) / (2 * Math.PI) + 0.5;
      // seams: borders of the twelve panels, bent by a twist about the axis
      const tw = 0.55 * h, ct = Math.cos(tw), sn = Math.sin(tw), qx = nx * ct + nz * sn, qz = nz * ct - nx * sn; let a = -2, b = -2; for (let i = 0; i < 36; i += 3) { const d = A[i] * qx + A[i + 1] * ny + A[i + 2] * qz; if (d > a) { b = a; a = d; } else if (d > b) b = d; }
      const g = 1 - sat((a - b) / 0.024), yf = far(lon), yn = near(lon), yb = foot(lon), i = (y * W + x) * 4;
      const over = sat((h - yb) / soft + 0.5), inFar = sat((yf - h) / soft + 0.5) * over, inNear = sat((yn - h) / soft + 0.5) * over, thin = sat((h - yf - 0.045) / soft + 0.5) * sat((yf + 0.075 - h) / soft + 0.5), sun = sat((h - 0.925) / soft + 0.5), ringed = sat((-0.80 - h) / soft + 0.5) * sat((h + 0.88) / soft + 0.5);
      for (let q = 0; q < 3; q++) { let c = white[q]; c += (mist[q] - c) * inFar; c += (teal[q] - c) * inNear; c += (amber[q] - c) * Math.max(thin, sun); c += (teal[q] - c) * ringed; col[i + q] = c + (seam[q] * (inNear > 0.5 ? 0.45 : 1) - c) * g; }
      bump[i] = bump[i + 1] = bump[i + 2] = 215 + 5 * Math.sin(nx * 150) * Math.sin(ny * 150) * Math.sin(nz * 150) - 175 * g * g; col[i + 3] = bump[i + 3] = 255;
    } }
  const tex = (d, srgb) => { const t = new THREE.DataTexture(d, W, H); t.wrapS = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
  return [tex(col, true), tex(bump, false)];
}

/** The ball in the scene. Writes state.score = [home, away], state.goalAt, state.netHit and state.ballEvent for the screens, the net and the sound. */
export function buildBall(ctx) {
  const { quality, state } = ctx, group = new THREE.Group(); group.name = 'ball';
  const [map, bumpMap] = quality === 'low' ? paintBall(256, 128) : paintBall(768, 384), r = BALL.r;
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 40, 28), new THREE.MeshStandardMaterial({ map, bumpMap, bumpScale: 1.4, roughness: 0.42 })); mesh.castShadow = true; mesh.receiveShadow = true;
  // soft contact shadow: the shadow map of a whole stadium is too coarse for a ball
  const n = 64, data = new Uint8Array(n * n * 4); for (let i = 0; i < n * n; i++) { const d = Math.hypot(i % n - 31.5, Math.floor(i / n) - 31.5) / 31.5; data[i * 4 + 3] = 255 * Math.max(0, 1 - d) ** 1.6; }
  const soft = new THREE.DataTexture(data, n, n); soft.magFilter = soft.minFilter = THREE.LinearFilter; soft.needsUpdate = true;
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: soft, color: 0x000000, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  shade.renderOrder = 1; group.add(shade, mesh);

  let ball = restingBall(), overFor = 0, last = null, still = 0; const pv = { x: 0, z: 0 }, q = new THREE.Quaternion(), axis = new THREE.Vector3();
  state.score ??= [0, 0];
  const tell = (type, speed) => { state.ballEvent = { type, speed, time: state.time, x: ball.p[0], y: ball.p[1], z: ball.p[2] }; };
  const show = () => {
    const [x, y, z] = ball.p; mesh.position.set(x, y, z); const up = Math.max(0, y - r), s = 0.36 + up * 0.35; shade.position.set(x, 0.012, z); shade.scale.set(s, 1, s); shade.material.opacity = 0.9 / (1 + up * 2.6); shade.visible = up < 6;
  };
  function reset() { ball = restingBall(); ball.p[1] = 0.9; overFor = 0; tell('reset', 0); }
  function reach() { const e = state.playerPos; return e && e.y < 3 ? Math.hypot(ball.p[0] - e.x, ball.p[2] - e.z) : Infinity; }

  /** Kick towards `dir` (a unit vector, usually the look direction) with power 0..1. False when the ball is out of reach. */
  function kick(dir, power = 0.6) {
    if (reach() > 1.7 || ball.p[1] > 1.9) return false;
    const e = state.playerPos, l = Math.hypot(dir.x, dir.z) || 1, side = ((ball.p[0] - e.x) * -dir.z + (ball.p[2] - e.z) * dir.x) / l, { v, w } = kickVelocity(dir, power, side);
    ball = { p: [...ball.p], v, w }; tell('kick', Math.hypot(...v)); return true;
  }

  // move the ball from p towards [x, z] in small steps, round or up to whatever stands in the way
  function push(p, [x, z]) {
    let at = [...p]; const n = Math.max(1, Math.ceil(Math.hypot(x - p[0], z - p[2]) / 0.05)), dx = (x - p[0]) / n, dz = (z - p[2]) / n;
    for (let i = 0; i < n; i++) { const from = at; at = [at[0] + dx, at[1], at[2] + dz]; collide(from, at, [0, 0, 0], [0, 0, 0], { boards: BOARDS, solids: SOLIDS }, []); } return at;
  }

  function dribble(dt) {
    const e = state.playerPos; if (!e) return;
    if (last && dt > 0) { const vx = (e.x - last.x) / dt, vz = (e.z - last.z) / dt, jump = Math.hypot(vx, vz) > 12, f = Math.min(1, dt * 12); pv.x += ((jump ? 0 : vx) - pv.x) * f; pv.z += ((jump ? 0 : vz) - pv.z) * f; }
    last = { x: e.x, z: e.z };
    const dx = ball.p[0] - e.x, dz = ball.p[2] - e.z, d = Math.hypot(dx, dz), touch = 0.3 + r; if (e.y > 3 || d > touch || ball.p[1] > 1.7) return;
    const nx = d > 1e-4 ? dx / d : 0, nz = d > 1e-4 ? dz / d : -1, s = Math.hypot(pv.x, pv.z), to = [e.x + nx * touch, e.z + nz * touch], p = push(ball.p, to), held = Math.hypot(p[0] - to[0], p[2] - to[1]) > 0.02; ball = { p, v: [...ball.v], w: ball.w };
    if (held) ball.v = [0, Math.min(0, ball.v[1]), 0];                                                  // trapped between the feet and something solid
    else if (s > 0.3) { let hx = nx * 0.35 + pv.x / s * 0.65, hz = nz * 0.35 + pv.z / s * 0.65; const h = Math.hypot(hx, hz) || 1, go = s * 1.12 + 0.45; hx /= h; hz /= h;                 // a touch ahead of the feet
      if (ball.v[0] * hx + ball.v[2] * hz < go) { ball.v = [hx * go, Math.max(ball.v[1], s > 3 ? 0.5 : 0), hz * go]; ball.w = [hz * go / r, 0, -hx * go / r]; tell('touch', go); } }
    else { const vn = ball.v[0] * nx + ball.v[2] * nz; if (vn < 0) { ball.v[0] -= 1.3 * vn * nx; ball.v[2] -= 1.3 * vn * nz; } }
  }

  function update(dt, st = state) {
    dt = Math.min(dt, 0.1); if (dt <= 0) return show();
    dribble(dt); const speed = Math.hypot(...ball.v); still = speed < 0.02 && ball.p[1] <= r + 1e-3 ? still + 1 : 0;
    if (still < 3) {
      ball = stepBall(ball, dt);
      for (const e of ball.events) {
        tell(e.type, e.speed);
        if (e.type === 'net') st.netHit = { x: ball.p[0], y: ball.p[1], z: ball.p[2], axis: e.axis, speed: e.speed, time: st.time };
        if (e.type === 'goal') { st.score[e.side > 0 ? 0 : 1]++; st.goalAt = st.time; }
      }
      const s = Math.hypot(...ball.w); if (s > 1e-3) { axis.set(ball.w[0] / s, ball.w[1] / s, ball.w[2] / s); mesh.quaternion.premultiply(q.setFromAxisAngle(axis, s * dt)); }
    }
    overFor = isOver(ball) ? overFor + dt : 0; if (overFor > 3.5) reset();
    show();
  }
  /** Lay the ball down at rest at (x, z), or beside whatever stands there. */
  function place(x, z) {
    const taken = p => SOLIDS.some(s => hitSolid(p, [...p], [0, 0, 0], [0, 0, 0], s, [], 0)); ball = restingBall(x, z);
    for (let k = 1; taken(ball.p) && k < 900; k++) ball = restingBall(x + 0.1 * Math.sqrt(k) * Math.cos(k * 2.4), z + 0.1 * Math.sqrt(k) * Math.sin(k * 2.4));       // outwards in a spiral
    overFor = still = 0; show(); }
  show();
  return { group, update, kick, reset, place, get ball() { return ball; } };
}
