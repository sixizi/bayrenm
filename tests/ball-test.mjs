// node tests/ball-test.mjs : the flight of the ball, without a browser. SHOTS=3000 makes the test against the solids longer.
import assert from 'node:assert/strict';
import { Vector3 } from '../vendor/three/three.module.js';
import { buildBall, stepBall, restingBall, isOver, kickVelocity, BALL, GOAL, BOARDS, BOARD, SOLIDS, TABLE, CAMERAS, STANCHION, FLAG } from '../js/ball.js';
import { PITCH, depthAt, DUGOUTS } from '../js/plan.js';

const run = (ball, seconds, dt = 1 / 60) => { const events = []; let top = 0, b = ball; for (let t = 0; t < seconds; t += dt) { b = stepBall(b, dt); events.push(...b.events); top = Math.max(top, b.p[1]); } return { ...b, events, top, types: new Set(events.map(e => e.type)) }; };
const at = (p, v, w = [0, 0, 0]) => ({ p, v, w }), speed = b => Math.hypot(...b.v), test = (name, f) => { f(); console.log('ok  ' + name); };

test('is pure: the argument stays as it was', () => { const b = at([1, 2, 3], [4, 5, 6], [7, 8, 9]), copy = structuredClone(b); stepBall(b, 0.1); assert.deepEqual(b, copy); });
test('a ball at rest stays at rest', () => { const b = run(restingBall(3, 4), 5); assert.deepEqual(b.p, [3, BALL.r, 4]); assert.equal(b.events.length, 0); });
test('falls like a stone and bounces to a third of the height', () => {
  const b = at([0, 2 + BALL.r, 0], [0, 0, 0]); let c = b, t = 0; while (c.p[1] > BALL.r + 0.02 && t < 2) { c = stepBall(c, 1 / 240); t += 1 / 240; } assert.ok(Math.abs(t - Math.sqrt(4 / 9.81)) < 0.03, `fall ${t}`);
  let up = 0; for (let i = 0; i < 200; i++) { c = stepBall(c, 1 / 240); up = Math.max(up, c.p[1] - BALL.r); } assert.ok(up > 0.6 && up < 0.85, `rebound ${up}`); });
test('kicked without spin it skids first, and rolls on with 3/5 of the speed', () => {
  const b = run(at([-40, BALL.r, 0], [8, 0, 0]), 0.75), slip = b.v[0] + b.w[2] * BALL.r; assert.ok(Math.abs(slip) < 0.05, `slip ${slip}`); assert.ok(b.v[0] > 3.9 && b.v[0] < 4.9, `${b.v[0]}`); });
test('the ramp test for turf: rolling off a ramp of 1 m the ball runs 4 to 10 m and stops', () => {
  const v = Math.sqrt(2 * 9.81 / (1 + 2 / 3)), b = run(at([0, BALL.r, 0], [v, 0, 0], [0, 0, -v / BALL.r]), 15); assert.ok(b.p[0] > 4 && b.p[0] < 10, `rolled ${b.p[0]}`); assert.ok(speed(b) < 1e-6); });
test('drag slows a hard shot', () => { const b = run(at([-50, 1, 0], [30, 5, 0]), 0.8); assert.ok(b.v[0] < 24 && b.v[0] > 18, `${b.v[0]}`); });
test('spin about the upright bends the flight sideways, to the side of the spin', () => { const a = run(at([-30, 1, 0], [25, 6, 0], [0, 45, 0]), 1), b = run(at([-30, 1, 0], [25, 6, 0], [0, -45, 0]), 1); assert.ok(a.p[2] < -1 && b.p[2] > 1 && Math.abs(a.p[2] + b.p[2]) < 1e-6, `${a.p[2]} ${b.p[2]}`); });
test('hits the post and comes back', () => { const b = run(at([48, 0.5, GOAL.w / 2 + GOAL.r], [22, 1, 0]), 0.6); assert.ok(b.types.has('post')); assert.ok(b.v[0] < 0); assert.ok(!b.types.has('goal')); });
test('hits the bar', () => { const b = run(at([50, GOAL.h + GOAL.r, 0], [25, 0.4, 0]), 0.3); assert.ok(b.types.has('post')); });
test('a goal counts once, the net stops it, and it stays in the goal', () => { for (const s of [1, -1]) { const b = run(at([s * 42, 0.6, 1], [s * 26, 3, 2]), 4), g = b.events.filter(e => e.type === 'goal');
  assert.equal(g.length, 1); assert.equal(g[0].side, s); assert.ok(b.types.has('net')); assert.ok(isOver(b)); const out = Math.abs(b.p[0]) - GOAL.x; assert.ok(out > 0 && out < GOAL.depth + 0.2, `out ${out}`); assert.ok(Math.abs(b.p[2]) < GOAL.w / 2 + 0.2); } });
test('no shot gets through the net from inside', () => { for (let i = 0; i < 400; i++) { const z = (i % 20) / 20 * 6 - 3, vz = (i % 7 - 3) * 1.5, vy = (i % 5) * 1.2, b = run(at([49, 0.4, z], [18 + i % 13, vy, vz]), 2.5);
  if (!b.types.has('goal')) continue; assert.ok(Math.abs(b.p[2]) < GOAL.w / 2 + 0.25 && Math.abs(b.p[0]) < GOAL.x + GOAL.depth + 0.25, `shot ${i}: ${b.p}`); } });
test('the net holds from outside too: no goal through the side or the top', () => { const a = run(at([53.4, 0.5, 9], [0, 1, -20]), 1.5), b = run(at([53.4, 6, 0], [0, -3, 0]), 2); assert.ok(!a.types.has('goal') && a.p[2] > GOAL.w / 2, `${a.p}`); assert.ok(!b.types.has('goal')); });
test('a shot wide is out, not a goal, and the board returns it', () => { const b = run(at([45, 0.5, 8], [25, 0, 0]), 1.2); assert.ok(b.types.has('out') && !b.types.has('goal') && b.types.has('board')); assert.ok(b.p[0] < 57.5); });
test('never leaves the arena at ground level', () => { for (let i = 0; i < 60; i++) { const a = i / 60 * 2 * Math.PI, b = run(at([0, BALL.r, 0], [Math.cos(a) * 34, 0, Math.sin(a) * 34]), 12); assert.ok(depthAt(b.p[0], b.p[2]) < 0.01, `angle ${a}: ${b.p}`); assert.ok(b.p.every(Number.isFinite)); } });
test('a slow frame gives nearly the same flight as fast ones', () => { const a = run(at([-20, 0.11, 0], [15, 8, 3]), 1, 1 / 10), b = run(at([-20, 0.11, 0], [15, 8, 3]), 1, 1 / 120); assert.ok(Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1], a.p[2] - b.p[2]) < 1.8); });
test('a kick goes where the visitor looks; power gives speed', () => { const a = kickVelocity({ x: 0, y: 0, z: -1 }, 0.2), b = kickVelocity({ x: 0, y: 0, z: -1 }, 1); assert.ok(a.v[2] < 0 && b.v[2] < a.v[2] && Math.abs(a.v[0]) < 1e-9 && b.v[1] > 0); assert.ok(Math.abs(Math.hypot(...b.v) - 28) < 1e-6); });
test('boards leave the field, the dugouts and the tunnel free', () => { for (const { a, b } of BOARDS) for (let i = 0; i <= 50; i++) { const x = a[0] + (b[0] - a[0]) * i / 50, z = a[1] + (b[1] - a[1]) * i / 50;
  assert.ok(Math.abs(x) > PITCH.length / 2 + 3 || Math.abs(z) > PITCH.width / 2 + 3); assert.ok(depthAt(x, z) < -0.8, `${x} ${z}`); if (z < 0 && Math.abs(z) > 38) assert.ok(DUGOUTS.every(d => Math.abs(x - d.x) > d.w / 2 + 1) && Math.abs(x) > 5); } assert.ok(BOARD.h < 1); });

// how far the ball reaches into a solid (0 = it only touches), by the definition of the shapes and not by the code under test
const depthIn = (p, s) => { const q = s.r === undefined ? [Math.min(s.x1, Math.max(s.x0, p[0])), Math.min(s.y1, Math.max(s.y0, p[1])), Math.min(s.z1, Math.max(s.z0, p[2]))] : (() => { const d = Math.hypot(p[0] - s.x, p[2] - s.z), k = d > s.r ? s.r / d : 1; return [s.x + (p[0] - s.x) * k, Math.min(s.h, p[1]), s.z + (p[2] - s.z) * k]; })();
  return BALL.r - Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
const deepest = p => Math.max(...SOLIDS.map(s => depthIn(p, s)));
test('a dugout stops the ball: at the seats, on the roof, from behind and at the ends', () => { for (const { x, z, w } of DUGOUTS) {
  const front = run(at([x + 1, 0.3, z + 6], [0, 0.5, -16]), 1.5); assert.ok(front.types.has('solid') && front.p[2] > z + 0.46, `front ${front.p}`);
  const behind = run(at([x, 0.5, z - 2.2], [0, 0.5, 8]), 1); assert.ok(behind.types.has('solid') && behind.p[2] < z - 1.5, `behind ${behind.p}`);
  const above = run(at([x, 5, z + 0.4], [0, 0, 0]), 0.9); assert.ok(above.types.has('solid') && above.p[1] > 2.41, `roof ${above.p}`);
  for (const s of [-1, 1]) { const end = run(at([x + s * (w / 2 + 2), 0.6, z - 0.6], [-s * 14, 1, 0]), 0.6); assert.ok(end.types.has('solid') && s * (end.p[0] - x) > w / 2, `end ${end.p}`); } } });
test('a flag pole, thin as it is, turns the ball away at any speed and is missed by a hand', () => { const px = PITCH.length / 2, pz = PITCH.width / 2; for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const v of [3, 9, 17, 28]) for (let k = 0; k < 8; k++) {
    const back = 2 + k * 0.017, hit = run(at([sx * (px - back), 0.5, sz * pz], [sx * v, 0.6, 0]), 3 / v); assert.ok(hit.types.has('pole') && sx * hit.p[0] < px, `${v} m/s: ${hit.p}`);
    const miss = run(at([sx * (px - back), 0.5, sz * (pz - 0.2)], [sx * v, 0.6, 0]), 2.4 / v); assert.ok(!miss.types.has('pole'), 'touched from 20 cm'); }
  const over = run(at([px - 3, FLAG.h + 0.6, pz], [20, 1, 0]), 0.2); assert.ok(!over.types.has('pole') && over.p[0] > px); });
test('table, cameras and net stanchions stop the ball too', () => { const t = run(at([TABLE.x, 0.4, TABLE.z + 4], [0, 0.5, -15]), 0.5); assert.ok(t.types.has('solid') && t.p[2] > TABLE.z + 0.31, `${t.p}`);
  for (const c of CAMERAS) { const b = run(at([c.x, 0.5, c.z + 1.4], [0, 0.4, -12]), 0.3); assert.ok(b.types.has('pole') && b.p[2] > c.z + 0.35, `${b.p}`); }
  const n = run(at([STANCHION.x + 1.5, 0.5, STANCHION.z], [-15, 0.5, 0]), 0.3); assert.ok(n.types.has('pole') && n.p[0] > STANCHION.x, `${n.p}`); });
const SHOTS = +process.env.SHOTS || 600;
test(`never comes to rest inside a solid, and is in none on the way: ${SHOTS} shots at all of them, at three frame rates`, () => { let rest = 0, worst = 0, touched = 0; const roll = i => { const v = Math.sin(i * 12.9898) * 43758.5453; return v - Math.floor(v); };
  for (let i = 0; i < SHOTS; i++) { const s = SOLIDS[i % SOLIDS.length], cx = s.r === undefined ? (s.x0 + s.x1) / 2 : s.x, cz = s.r === undefined ? (s.z0 + s.z1) / 2 : s.z, a = roll(i) * 6.283, d = 1 + 5 * roll(i + 0.3), v = 2 + 26 * roll(i + 0.6), dt = [1 / 60, 1 / 144, 1 / 10][i % 3];
    let b = at([cx + Math.cos(a) * d, BALL.r + 2.5 * roll(i + 0.1), cz + Math.sin(a) * d], [-Math.cos(a) * v, 5 * roll(i + 0.2), -Math.sin(a) * v]); if (depthAt(b.p[0], b.p[2]) > -0.2 || deepest(b.p) > 0) continue;
    for (let t = 0; t < 14; t += dt) { b = stepBall(b, dt); touched += b.events.some(e => e.type === 'solid' || e.type === 'pole'); worst = Math.max(worst, deepest(b.p)); assert.ok(b.p.every(Number.isFinite) && b.p[1] >= BALL.r - 1e-9, `shot ${i}: ${b.p}`); }
    assert.ok(deepest(b.p) < 1e-3, `shot ${i} rests ${deepest(b.p)} deep at ${b.p}`); if (speed(b) < 0.05) rest++; }
  assert.ok(worst < 0.02, `deepest on the way ${worst}`); assert.ok(touched > SHOTS / 2, `touched ${touched}`); assert.ok(rest > SHOTS * 0.66, `at rest ${rest}`); });

// the ball in the hands (at the feet) of a visitor
const game = (x = 0, z = -5) => { const state = { time: 0, playerPos: new Vector3(x, 1.68, z), mode: 'day' }, b = buildBall({ quality: 'low', state }), dt = 1 / 60;
  return { state, b, go: (vx, vz, seconds, each) => { for (let t = 0; t < seconds; t += dt) { state.time += dt; state.playerPos.x += vx * dt; state.playerPos.z += vz * dt; b.update(dt, state); each?.(b.ball, state.playerPos); } } }; };
test('walking into the ball dribbles it ahead, never through the visitor', () => { for (const v of [1.5, 4.5]) { const g = game(0, -5); let far = 0; g.go(0, v, 8, (b, e) => { const d = Math.hypot(b.p[0] - e.x, b.p[2] - e.z); assert.ok(d > 0.4 - 1e-6 || Math.abs(b.p[0]) > 1, `through: ${d}`); if (b.p[2] > 0.5) far = Math.max(far, b.p[2] - e.z); }); assert.ok(g.b.ball.p[2] > v * 3, `${v}: ${g.b.ball.p}`); assert.ok(far > 0.4 && far < 9, `${v}: ahead ${far}`); } });
test('one can score from the penalty mark; the ball then returns to the centre spot', () => { const g = game(); g.b.place(41.5, 0); g.state.playerPos.set(40.8, 1.68, 0); assert.equal(g.b.kick({ x: 1, y: 0, z: 0.05 }, 0.6), true); g.go(0, 0, 2); assert.deepEqual(g.state.score, [1, 0]); assert.ok(g.state.goalAt > 0 && g.state.netHit);
  g.state.playerPos.set(0, 1.68, 9); g.go(0, 0, 7); assert.ok(Math.hypot(g.b.ball.p[0], g.b.ball.p[2]) < 0.05, `${g.b.ball.p}`); assert.deepEqual(g.state.score, [1, 0]); });
test('no kick from afar or from the stands', () => { const g = game(0, -5); assert.equal(g.b.kick({ x: 0, y: 0, z: 1 }, 1), false); g.state.playerPos.set(0.5, 12, 0); assert.equal(g.b.kick({ x: 0, y: 0, z: 1 }, 1), false); });
test('a jump of the visitor (lift, map) does not shoot the ball away', () => { const g = game(0, -30); g.go(0, 0, 0.2); g.state.playerPos.set(0.2, 1.68, 0); g.go(0, 0, 3); assert.ok(Math.hypot(g.b.ball.p[0], g.b.ball.p[2]) < 1.5, `${g.b.ball.p}`); });
test('the feet cannot push the ball into the dugout, through a board or through a flag pole', () => {
  const d = DUGOUTS[0], a = game(d.x, d.z + 4); a.b.place(d.x, d.z + 3); a.go(0, -1.5, 4, b => assert.ok(deepest(b.p) < 1e-3 && b.p[2] > d.z + 0.46, `${b.p}`));
  const c = game(20, 34); c.b.place(20, 35); c.go(0, 1.5, 2.6, b => assert.ok(b.p[2] < 38.5, `${b.p}`));
  const f = game(PITCH.length / 2 - 2, PITCH.width / 2); f.b.place(PITCH.length / 2 - 1, PITCH.width / 2); f.go(1.5, 0, 1, b => assert.ok(deepest(b.p) < 1e-3, `${b.p}`)); });
test('laid down inside a solid it ends up beside it', () => { const g = game(0, 20); for (const s of SOLIDS) { g.b.place(s.x ?? (s.x0 + s.x1) / 2, s.z ?? (s.z0 + s.z1) / 2); g.go(0, 0, 0.5); assert.ok(deepest(g.b.ball.p) < 1e-3, `${g.b.ball.p}`); } });
console.log('all fine');
