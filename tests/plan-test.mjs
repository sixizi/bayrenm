// The plan must be a building that could stand: closed rings, good sight lines, rooms that fit, tiers that clear each other.
import * as P from '../js/plan.js';
let bad = 0; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) bad++; };
for (const d of [0, 20, 60]) {
  let gap = 0, off = 0, n = 4000, step = P.ringLength(d) / n;
  for (let i = 0; i < n; i++) { const a = P.ring(d, i / n), b = P.ring(d, (i + 1) / n);
    gap = Math.max(gap, Math.abs(Math.hypot(a.x - b.x, a.z - b.z) - step)); off = Math.max(off, Math.abs(P.depthAt(a.x, a.z) - d)); }
  ok(gap < 1e-3 && off < 1e-6, `ring(${d}) is closed and even (gap ${gap.toExponential(1)}), depthAt inverts it`);
}
{ let skew = 0, narrow = 9, wide = 0, back = 0;
  P.TIERS.forEach((t, ti) => { const d0 = t.rows[0].d, d1 = t.rows.at(-1).d, n = P.blockCount(ti);
    for (let b = 0; b <= n; b++) { const p = P.ring(d0, P.aisleT(ti, b, d0)), q = P.ring(d1, P.aisleT(ti, b, d1)), l = Math.hypot(q.x - p.x, q.z - p.z); skew = Math.max(skew, Math.acos(Math.min(1, ((q.x - p.x) * p.nx + (q.z - p.z) * p.nz) / l)) * 180 / Math.PI); }
    for (const r of t.rows) { const d = r.d + P.TREAD * 0.62, len = P.ringLength(d); let last = -1; for (let b = 0; b < n; b++) { const a = P.aisleT(ti, b, d), span = (P.aisleT(ti, b + 1, d) - a) * len, w = span - Math.floor((span - P.AISLE) / P.SEAT_WIDTH) * P.SEAT_WIDTH; narrow = Math.min(narrow, w); wide = Math.max(wide, w); if (a <= last) back++; last = a; } } });
  ok(skew < 0.01, `aisles are square to the rows (worst ${skew.toFixed(3)} deg)`); ok(narrow >= P.AISLE && wide < 1.75 && !back, `aisles ${narrow.toFixed(2)}-${wide.toFixed(2)} m wide, in order`); }
let total = 0;
P.TIERS.forEach((t, ti) => {
  let c = 9, rake = 0, seats = 0;
  t.rows.forEach((r, i) => { seats += P.rowSeats(ti, i).length; if (!i) return; const q = t.rows[i - 1], D = P.PITCH.runoff + q.d + P.TREAD / 2, R = q.y + P.EYE_SITTING, N = r.y - q.y;
    c = Math.min(c, D * (R + N) / (D + P.TREAD) - R); rake = Math.max(rake, Math.atan2(N, P.TREAD) * 180 / Math.PI); });
  total += seats;
  ok(c > 0.03 && rake < 38, `${t.name}: ${t.rows.length} rows, ${seats} seats, d ${t.d0.toFixed(1)}-${t.d1.toFixed(1)}, y ${t.y0.toFixed(1)}-${t.y1.toFixed(1)}, C min ${(c * 1000).toFixed(0)} mm, rake max ${rake.toFixed(1)} deg`);
});
ok(total > 60000 && total < 85000, `capacity ${total}`);
// height of the underside of the lower tier over a room, 0.5 m of structure taken off
const under = d => { let y = Infinity; for (const t of P.TIERS) for (const r of t.rows) if (d >= r.d && d < r.d + P.TREAD) y = Math.min(y, r.y - 0.5); return y; };
for (const [k, r] of Object.entries(P.ROOMS)) { if (k === 'tunnel') continue; let m = Infinity;
  for (let x = r.box[0]; x <= r.box[1]; x += 0.5) for (let z = r.box[2]; z <= r.box[3]; z += 0.5) m = Math.min(m, under(P.depthAt(x, z)));
  ok(m >= r.h, `${r.name} fits under the stand: needs ${r.h}, has ${m === Infinity ? 'open' : m.toFixed(1)}`); }
const names = Object.keys(P.ROOMS); for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) { const a = P.ROOMS[names[i]].box, b = P.ROOMS[names[j]].box;
  if (a[0] < b[1] && b[0] < a[1] && a[2] < b[3] && b[2] < a[3]) ok(false, `${names[i]} and ${names[j]} overlap`); }
for (const k of ['concourse', 'boxes']) { const l = P.LEVELS[k]; let m = Infinity; for (let d = l.d[0] + 0.05; d < l.d[1]; d += 0.2) m = Math.min(m, under(d) - l.y);
  ok(m >= l.h - 1e-9, `${l.name}: floor ${l.y.toFixed(1)}, needs ${l.h}, has ${m.toFixed(2)}`); }
let clear = Infinity; const top = P.TIERS[2]; for (let i = 0; i < 720; i++) for (const r of top.rows) clear = Math.min(clear, P.roofHeight(i / 720, r.d) - P.ROOF.thickness - r.y);
ok(clear > 3.5, `roof clears the top tier by ${clear.toFixed(1)} m`);
console.log(bad ? `${bad} FAILED` : 'all passed'); process.exit(bad ? 1 : 0);
