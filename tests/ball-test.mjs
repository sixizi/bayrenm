// node tests/ball-test.mjs : the flight of the ball, without a browser.
import assert from 'node:assert/strict';
import { stepBall, restingBall, isOver, kickVelocity, BALL, GOAL, BOARDS, BOARD } from '../js/ball.js';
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
console.log('all fine');
