// Walks through the bare plan the way a visitor would.
import { Walker, groundAt, blockedAt, BODY } from '../js/walk.js';
import { Colliders } from '../js/util.js';
import { TIERS, LEVELS, FRONT, STOPS, PITCH, depthAt, ring } from '../js/plan.js';
let bad = 0; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) bad++; };
const go = (w, yaw, sec, run = true, each) => { w.yaw = yaw; for (let i = 0; i < sec * 60; i++) { w.update(1 / 60, { f: 1, s: 0, run }); each?.(w); } };
const N = Math.PI, S = 0, near = (a, b, e = 0.01) => Math.abs(a - b) < e;
let w = new Walker(new Colliders());
w.place(STOPS[0]); go(w, S, 1, false); { const went = w.z - STOPS[0].z; ok(went > 1.2 && went < 1.55, `walks 1.5 m/s towards +z at yaw 0 (${went.toFixed(2)} m)`); }
w.place({ x: 0, y: 0, z: 0, yaw: 0 }); for (let i = 0; i < 60; i++) w.update(1 / 60, { f: 0, s: 1, run: false }); ok(w.x < -1.2, 'right hand is -x when looking along +z');
w.place(STOPS[0]); go(w, S, 20); ok(depthAt(w.x, w.z) < 0.01 && w.y === 0, `stopped by the front of the stand (d ${depthAt(w.x, w.z).toFixed(2)})`);
w.place(STOPS[0]); go(w, N, 20); ok(w.z < -60 && w.y === 0, `goes in through the tunnel (z ${w.z.toFixed(1)})`);
w.place({ x: 20, y: 1, z: FRONT.hz + 0.4 }); ok(near(w.y, 1), 'stands on the first row'); let up = 0; go(w, S, 14, true, q => { up = Math.max(up, q.y); });
ok(near(w.y, LEVELS.concourse.y) || near(up, LEVELS.concourse.y), `climbs the lower tier to the concourse (${up.toFixed(2)} m)`);
for (const [ti, name] of [[1, 'middle'], [2, 'upper']]) { const t = TIERS[ti]; let low = 1e9; w.place({ x: 5, y: t.rows[4].y, z: FRONT.hz + t.rows[4].d + 0.4 }); go(w, N, 6, true, q => { low = Math.min(low, q.y); }); ok(near(low, t.y0) && near(w.y, t.y0), `does not fall off the front of the ${name} tier`);
  go(w, S, 12); ok(w.y >= t.y1 - 0.01, `climbs the ${name} tier to its top (${w.y.toFixed(1)} m)`); }
// at an angle, at all corners, running, with a slow frame rate: never inside concrete, never below the ground
let inside = 0, fell = 0; for (let i = 0; i < 240; i++) { const t = TIERS[i % 3], r = t.rows[(i * 7) % t.rows.length], p = ring(r.d + 0.4, i / 240); w.place({ x: p.x, y: r.y, z: p.z }); const y0 = w.y; w.yaw = i * 2.399;
  for (let k = 0; k < 60; k++) { const y = w.y; w.update(k % 5 ? 1 / 60 : 0.09, { f: 1, s: 0.3, run: true }); if (blockedAt(w.x, w.z, w.y)) inside++; if (y - w.y > BODY.drop + 0.01) fell++; } }
ok(!inside, `never inside concrete (${inside})`); ok(!fell, `never falls (${fell})`);
for (const s of STOPS) { w.place(s); ok(near(w.y, s.y, 0.02) && !blockedAt(w.x, w.z, w.y), `stop ${s.name}: floor ${w.y.toFixed(2)}`); }
let t0 = performance.now(), sum = 0; for (let i = 0; i < 1e5; i++) sum += groundAt(i % 80, i % 70, 50, w.c); ok((performance.now() - t0) / 1e5 < 0.005, `ground query ${((performance.now() - t0) / 100).toFixed(2)} us`);
console.log(bad ? `${bad} FAILED` : 'all passed'); process.exit(bad ? 1 : 0);
