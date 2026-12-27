// The interior without a screen: does it build, can a visitor walk from the tunnel into every room and back again, can he
// fall out anywhere? The walk uses the rules of js/walk.js and the colliders of the interior and of the bowl.
//   node tests/inside-test.mjs [cell size in metres]
const nothing = () => {}, ctx2d = new Proxy({}, { get: (t, k) => k in t ? t[k] : /Gradient$/.test(String(k)) ? () => ({ addColorStop: nothing }) : k === 'measureText' ? () => ({ width: 10 }) : /ImageData$/.test(String(k)) && k !== 'putImageData' ? (w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }) : nothing, set: (t, k, v) => { t[k] = v; return true; } });
const canvas = () => ({ width: 0, height: 0, style: {}, getContext: () => ctx2d }); globalThis.document = { createElement: canvas, createElementNS: canvas };
const THREE = await import('../vendor/three/three.module.js'), plan = await import('../js/plan.js'), { makeMaterials } = await import('../js/materials.js'), { Colliders } = await import('../js/util.js'), { groundAt, blockedAt, BODY } = await import('../js/walk.js'), { buildInside } = await import('../js/inside.js');
let bad = 0; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) bad++; }, near = (a, b, e) => Math.abs(a - b) <= e;
const warnings = [], say = { warn: console.warn, error: console.error }; for (const k in say) console[k] = (...a) => warnings.push(a.map(String).join(' ').slice(0, 160));
const colliders = new Colliders(), state = { time: 0, mode: 'day', crowd: 0, playerPos: new THREE.Vector3(0, 1.68, -60), zone: '' }, ctx = { THREE, plan, M: makeMaterials({ capabilities: { getMaxAnisotropy: () => 8 } }, 'medium'), quality: 'medium', colliders, state };
const t0 = performance.now(), inside = buildInside(ctx), ms = performance.now() - t0; let t1 = performance.now(), jobs = 0, worst = 0; while (inside.prepare() || jobs < 1) { jobs++; const t = performance.now(); worst = Math.max(worst, t - t1); t1 = t; }

console.log('--- build'); ok(!warnings.length, `no warnings or errors (${warnings.length}) ${warnings.slice(0, 5).join(' | ')}`); ok(ms < 5000, `built in ${ms.toFixed(0)} ms, then ${jobs} small jobs, the longest ${worst.toFixed(0)} ms (Node, no graphics)`);
for (const z of inside.stats.zones) console.log('    ', JSON.stringify(z, (k, v) => typeof v === 'number' ? Math.round(v) : v));
let broken = 0, unlit = 0; inside.group.traverse(m => { if (!m.isMesh) return; const a = m.geometry.attributes; for (const v of a.position.array) if (v !== v) { broken++; break; } if (!a.light) unlit++; }); ok(!broken && !unlit, `every mesh has sound positions and baked light (${broken} broken, ${unlit} unlit)`);

const { buildBowl } = await import('../js/bowl.js'); buildBowl(ctx);
const H = +process.argv[2] || 0.25, R = 0.3, X0 = -112, Z0 = -112, W = Math.round(224 / H), S = [], from = [], back = [], seen = new Map(), P = i => [X0 + (S[i * 3] + 0.5) * H, S[i * 3 + 1], Z0 + (S[i * 3 + 2] + 0.5) * H];
const cell = (x, z) => [Math.floor((x - X0) / H), Math.floor((z - Z0) / H)], free = (x, z, y) => { const p = colliders.resolve({ x, z }, R, y + BODY.step * 0.5, y + BODY.height); return Math.hypot(p.x - x, p.z - z) < 0.02 && !blockedAt(x, z, y); };
/** Index of the standing place at cell (i, k) for somebody who comes from height y; -1 if there is none. */
const enter = (i, k, y) => { const x = X0 + (i + 0.5) * H, z = Z0 + (k + 0.5) * H; if (!free(x, z, y)) return -1; const g = groundAt(x, z, y + BODY.step, colliders); if (g < y - BODY.drop || !free(x, z, g)) return -1; const key = (k * W + i) * 1024 + Math.round(g * 10); let n = seen.get(key); if (n === undefined) { n = S.length / 3; seen.set(key, n); S.push(i, g, k); back.push([]); } return n; };
const place = (x, y, z) => { const [i, k] = cell(x, z); for (let r = 0; r < 4; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue; const n = enter(i + a, k + b, y); if (n >= 0 && near(S[n * 3 + 1], y, 0.5)) return n; } return -1; };
const inHouse = (x, z, y) => plan.depthAt(x, z) > -3;                  // the pitch itself is of no interest here
const done = new Uint8Array(4e6), falls = [], flood = (starts) => { const q = starts.filter(s => !done[s]); for (const s of q) done[s] = 1;
  while (q.length) { const n = q.pop(), i = S[n * 3], y = S[n * 3 + 1], k = S[n * 3 + 2]; const [x, , z] = P(n); if (!inHouse(x, z, y)) continue;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const m = enter(i + a, k + b, y); if (m < 0) continue; back[m].push(n); if (y - S[m * 3 + 1] > BODY.step + 0.02) falls.push([n, m]); if (!done[m]) { done[m] = 1; q.push(m); } } } };

console.log('--- on foot and by lift, body radius 0.3 m'); const start = place(0, 0, -62), t2 = performance.now(), at = (x, y, z) => { const n = place(x, y, z); return n >= 0 && done[n] === 1; }; flood([start]);
console.log(`     ${seen.size} places, ${((performance.now() - t2) / 1000).toFixed(1)} s`);
const byFoot = inside.lifts.filter(l => at(l.x, l.y, l.z)).map(l => l.id); console.log('     lifts reached on foot:', byFoot.join(' ')); const landing = l => place(l.x, l.y, l.z), rides = inside.lifts.filter(l => byFoot.includes(l.id)).flatMap(l => l.to.map(id => [landing(l), landing(inside.lifts.find(o => o.id === id))])).filter(([, b]) => b >= 0); for (const [a, b] of rides) { back[b].push(a); back[a].push(b); } flood(rides.map(r => r[1]));
     console.log(`     ${seen.size} places with the lifts`);
const count = {}; for (let n = 0; n < S.length / 3; n++) if (done[n]) { const [x, y, z] = P(n), id = inside.zoneAt(x, y + 1, z); if (id) count[id] = (count[id] || 0) + 1; }
for (const z of inside.zones) { const area = (count[z.id] || 0) * H * H; ok(area > 8, `${z.name} (${z.id}): ${area.toFixed(0)} m2 can be walked on`); }
for (const s of plan.STOPS) { const n = place(s.x, s.y, s.z); ok(n >= 0 && Math.hypot(P(n)[0] - s.x, P(n)[2] - s.z) < 0.4 && (s.id === 'centre' || done[n]), `stop "${s.id}" is free and can be reached`); }
for (const l of inside.lifts) { const f = [Math.sin(l.yaw), Math.cos(l.yaw)]; ok(near(groundAt(l.x, l.z, l.y + 0.3, colliders), l.y, 0.05) && free(l.x, l.z, l.y) && at(l.x + f[0] * 1.6, l.y, l.z + f[1] * 1.6), `lift ${l.id}: the visitor stands free and walks out (${l.to.length} other floors)`); }
let tight = 0; for (const d of inside.doors) { const n = [d.axis === 'x' ? 0 : 1, d.axis === 'x' ? 1 : 0]; if (d.w < 1.2 || ![-0.7, 0.7].every(q => at(d.x + n[0] * q, d.y, d.z + n[1] * q))) { tight++; console.log('     door', d.kind, d.x.toFixed(1), d.y.toFixed(1), d.z.toFixed(1), 'w', d.w); } } ok(!tight, `${inside.doors.length} doors are at least 1.2 m wide and open on both sides`);

console.log('--- traps and edges'); const ring = [start], home = new Uint8Array(S.length / 3); home[start] = 1; while (ring.length) for (const m of back[ring.pop()]) if (!home[m]) { home[m] = 1; ring.push(m); }
const list = (a) => a.slice(0, 8).map(n => P(n).map(v => v.toFixed(1)).join(',')).join('  '), lost = []; for (let n = 0; n < S.length / 3; n++) if (done[n] && !home[n] && inHouse(P(n)[0], P(n)[2])) lost.push(n); ok(!lost.length, `there is a way back from everywhere (${lost.length} places without) ${list(lost)}`);
const drops = falls.filter(([n]) => inside.zoneAt(P(n)[0], P(n)[1] + 1, P(n)[2])); ok(!drops.length, `no step down of more than ${BODY.step} m inside (${drops.length}) ${list(drops.map(d => d[0]))}`);
const out = []; for (let n = 0; n < S.length / 3; n++) if (done[n]) { const [x, y, z] = P(n), d = plan.depthAt(x, z); if (d > 0 && !inside.zoneAt(x, y + 1, z) && (d > 56.4 || (y < 0.6 && d > 0.6)) ) out.push(n); } ok(!out.length, `nobody leaves the interior through a gap (${out.length}) ${list(out)}`);
console.log(bad ? `${bad} FAILED` : 'all good'); process.exit(bad ? 1 : 0);
