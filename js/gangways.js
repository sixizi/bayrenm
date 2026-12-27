// The ways through the bowl: vomitories cut into the tiers, portals in the back walls, the mouth of the tunnel.
// Pure data and geometry (plan.js only): walk.js reads it in Node, too.
import { TIERS, TREAD, FRONT, BLOCKS, LEVELS, blockCount, aisleT, ring, ringLength, depthAt } from './plan.js';

/** Point at depth d, l metres beside aisle line b. */
export const besideAisle = (tier, b, l, d) => ring(d, aisleT(tier, b, d) + l / ringLength(d));
/** Aisle lines of a tier by place: offsets from the middle of the long sides, of the short sides, from the start of the corners. */
function lines(tier, long, short, corner) {
  const [L, S, C] = BLOCKS[tier], n = blockCount(tier), out = new Set(), add = b => out.add((b + n) % n);
  for (const k of long) for (const s of [k, -k]) { add(s); add(n / 2 + s); }
  for (const k of short) for (const s of [k, -k]) { add(L / 2 + C + S / 2 + s); add(-(L / 2 + C + S / 2) + s); }
  for (const k of corner) for (const a of [L / 2, L / 2 + C + S, n / 2 + L / 2, n / 2 + L / 2 + C + S]) add(a + k);
  return [...out].sort((a, b) => a - b);
}

// Vomitories: the floor is level with row r0; the rows after it, up to rE, are cut away between two walls; from there the
// passage runs on under the tier to doors at dEnd. Half width inside, wall, lane of steps beside the wall, clear height.
export const VOM = { half: 1.0, wall: 0.18, lane: 0.78, head: 2.35 };
export const VOMITORIES = [[1, 4, [1, 3, 5], [0, 2], [2, 5]], [2, 7, [1, 3, 5], [0, 2], [2, 5, 8]]].flatMap(([tier, r0, long, short, corner]) => {
  const rows = TIERS[tier].rows; let rE = r0 + 1; while (rows[rE].y - rows[r0].y < VOM.head + 0.3) rE++;
  return lines(tier, long, short, corner).map(b => ({ tier, b, r0, rE, y: rows[r0].y, d0: rows[r0 + 1].d, d1: rows[rE].d, dEnd: rows[rE].d + 2.6 }));
});
export const vomitoryAt = (() => { const m = new Map(VOMITORIES.map(v => [v.tier * 1000 + v.b, v])); return (tier, b) => m.get(tier * 1000 + b % blockCount(tier)); })();
/** Mouth of the players' tunnel: half width and number of rows taken out of the lower tier at x = 0 (see plan.defaultSkip). */
export const TUNNEL = { half: 4.2, rows: TIERS[0].rows.filter(r => r.y < 4.4).length };
/** Aisles of the lower tier with a gate and steps to the pitch, one in each corner. */
export const GATES = lines(0, [], [], [2]);

/** Place of (x, z) seen from aisle line b: l along the row, d outwards. */
export function fromAisle(tier, b, x, z) { const p = besideAisle(tier, b, 0, 0); return { l: (z - p.z) * p.nx - (x - p.x) * p.nz, d: (x - p.x) * p.nx + (z - p.z) * p.nz }; }
/** True where tier `tier` has no tread at (x, z), because a passage runs through it. */
export function tierOpen(tier, x, z) {
  const d = depthAt(x, z); if (tier === 0) return z < 0 && Math.abs(x) < TUNNEL.half && d < TUNNEL.rows * TREAD;
  for (const v of VOMITORIES) if (v.tier === tier && d >= v.d0 && d < v.d1) { const q = fromAisle(tier, v.b, x, z); if (q.d > 0 && Math.abs(q.l) < VOM.half + VOM.wall) return true; }
  return false;
}

// Openings in the inner wall of the ring levels, on aisle lines of the tier in front.
// Concourse: every even aisle, so one at x = 0 where the stair core arrives and one above each gate to the pitch.
const DOORS = { concourse: [0, Array.from({ length: blockCount(0) / 2 }, (_, k) => 2 * k), 2.4], boxes: [1, lines(1, [], [], [2, 5]), 2.4], skywalk: [2, lines(2, [1, 3, 5], [0, 2], [2, 5, 8]), 2.4] };
/** Openings of a level: [{ t, width, tier, aisle }], t on ring(LEVELS[level].d[0]). */
export function portals(level) { const [tier, list, width] = DOORS[level] || [0, [], 0]; return list.map(b => ({ t: aisleT(tier, b, LEVELS[level].d[0]), width, tier, aisle: b })); }
