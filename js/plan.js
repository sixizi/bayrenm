// Cloudridge Arena (云脊竞技场): the plan of the building. An original design.
// Pure data and geometry: no three.js, no DOM. Every other module takes its measures from here.
//
// Metres. Origin: centre spot. +x along the touchline, +z away from the main stand, +y up; pitch at y = 0.
// The main stand (players, press, boxes) is on the side z < 0.
// "d" is the distance outwards from the front of the lower tier; ring(d) is the rounded rectangle at d.

export const PITCH = { length: 105, width: 68, runoff: 8 };          // laws-of-the-game size, 8 m to the first row
export const FRONT = { hx: PITCH.length / 2 + PITCH.runoff, hz: PITCH.width / 2 + PITCH.runoff, r: 14 };
export const SEAT_WIDTH = 0.5, TREAD = 0.8, EYE_SITTING = 1.2, EYE_STANDING = 1.68;

export const COLORS = {
  seat: 0x0f4c5c, seatAlt: 0x15616d, accent: 0xe09f3e, bronze: 0x9a6a3a, concrete: 0x9b9a95,
  dark: 0x14181c, warm: 0xffd9a0, cool: 0xdfeaff, grassA: 0x3f7d2c, grassB: 0x4c8f35,
};

/** Point on ring(d) at arc parameter t in [0,1): { x, z, nx, nz } with the outward normal. t = 0 is x = 0 on the main stand, going towards +x. */
export function ring(d, t) {
  const r = FRONT.r + d, sx = FRONT.hx - FRONT.r, sz = FRONT.hz - FRONT.r, q = Math.PI * r / 2;
  let s = (((t % 1) + 1) % 1) * ringLength(d);
  const arc = (cx, cz, a0) => { const a = a0 + s / r, nx = Math.cos(a), nz = Math.sin(a); return { x: cx + r * nx, z: cz + r * nz, nx, nz }; };
  if (s < sx) return { x: s, z: -sz - r, nx: 0, nz: -1 }; s -= sx;
  if (s < q) return arc(sx, -sz, -Math.PI / 2); s -= q;
  if (s < 2 * sz) return { x: sx + r, z: -sz + s, nx: 1, nz: 0 }; s -= 2 * sz;
  if (s < q) return arc(sx, sz, 0); s -= q;
  if (s < 2 * sx) return { x: sx - s, z: sz + r, nx: 0, nz: 1 }; s -= 2 * sx;
  if (s < q) return arc(-sx, sz, Math.PI / 2); s -= q;
  if (s < 2 * sz) return { x: -sx - r, z: sz - s, nx: -1, nz: 0 }; s -= 2 * sz;
  if (s < q) return arc(-sx, -sz, Math.PI); s -= q;
  return { x: -sx + s, z: -sz - r, nx: 0, nz: -1 };
}
export function ringLength(d) {
  return 4 * (FRONT.hx - FRONT.r) + 4 * (FRONT.hz - FRONT.r) + 2 * Math.PI * (FRONT.r + d);
}
/** Inverse of ring's offset: the d of a point on the plan (negative = on the pitch side). */
export function depthAt(x, z) {
  const ax = Math.abs(x) - (FRONT.hx - FRONT.r), az = Math.abs(z) - (FRONT.hz - FRONT.r);
  return (ax > 0 && az > 0 ? Math.hypot(ax, az) : Math.max(ax, az)) - FRONT.r;
}

// Rows are stepped by the sight-line formula of stadium design: a spectator looks over the head in front by C
// at the near touchline. riser = (R + C)(D + T) / D - R, with R the eye above the pitch and D its distance.
function makeTier(name, d0, y0, rows, c, maxRiser) {
  const out = []; let y = y0;
  for (let i = 0; i < rows; i++) {
    const d = d0 + i * TREAD; out.push({ d, y });
    const D = PITCH.runoff + d + TREAD / 2, R = y + EYE_SITTING;
    y += Math.min(maxRiser, (R + c) * (D + TREAD) / D - R);
  }
  return { name, rows: out, d0, d1: d0 + rows * TREAD, y0, y1: out[rows - 1].y, c };
}
const lower = makeTier('lower', 0, 1.0, 28, 0.075, 0.5);
const middle = makeTier('middle', lower.d1 - 1.6, lower.y1 + 4.0, 20, 0.065, 0.56);
const upper = makeTier('upper', middle.d1 - 0.8, middle.y1 + 4.4, 25, 0.04, 0.62);
export const TIERS = [lower, middle, upper];

// Aisles stand square to the rows on the straights and run radially in the corners, so blocks are counted per part of the
// ring and not as a share of its length: [a long side, a short side, a corner] of each tier.
export const BLOCKS = [[12, 6, 4], [12, 6, 7], [12, 6, 10]], AISLE = 1.2;
export const blockCount = tier => 2 * (BLOCKS[tier][0] + BLOCKS[tier][1]) + 4 * BLOCKS[tier][2];
/** Arc parameter t on ring(d) of aisle line b (0..blockCount; fractions lie inside a block). b = 0 is x = 0 on the main stand. */
export function aisleT(tier, b, d) {
  const [L, S, C] = BLOCKS[tier], sx = FRONT.hx - FRONT.r, sz = FRONT.hz - FRONT.r, q = Math.PI * (FRONT.r + d) / 2; let s = 0;
  for (const [n, len] of [[L / 2, sx], [C, q], [S, 2 * sz], [C, q], [L, 2 * sx], [C, q], [S, 2 * sz], [C, q], [L / 2, sx]]) {
    if (b <= n) return (s + len * b / n) / ringLength(d); b -= n; s += len;
  }
  return 1;
}
/** Seats of one row: [{ x, y, z, yaw, block }], aisles left out; `skip(x, z, tier, y)` may remove more (tunnel, vomitories). */
export function rowSeats(tier, i, skip) {
  const row = TIERS[tier].rows[i], d = row.d + TREAD * 0.62, len = ringLength(d), seats = [];
  for (let b = 0, count = blockCount(tier); b < count; b++) {
    const a0 = aisleT(tier, b, d) * len, span = aisleT(tier, b + 1, d) * len - a0, n = Math.floor((span - AISLE) / SEAT_WIDTH), pad = (span - n * SEAT_WIDTH) / 2;
    for (let k = 0; k < n; k++) {
      const p = ring(d, (a0 + pad + (k + 0.5) * SEAT_WIDTH) / len);
      if (!(skip || defaultSkip)(p.x, p.z, tier, row.y)) seats.push({ x: p.x, y: row.y, z: p.z, yaw: Math.atan2(-p.nx, -p.nz), block: b });
    }
  }
  return seats;
}

// Players' level (y = 0) under the main stand. Boxes are inner sizes: [x0, x1, z0, z1], h = clear height.
export const ROOMS = {
  tunnel:   { name: '球员通道',   box: [-3, 3, -66, -42], h: 3.0 },
  corridor: { name: '内场走廊',   box: [-46, 46, -70, -66], h: 3.0 },
  lobby:    { name: '球员大厅',   box: [-6, 6, -86, -70], h: 4.2 },
  home:     { name: '主队更衣室', box: [7, 25, -86, -70.3], h: 3.4 },
  away:     { name: '客队更衣室', box: [-25, -7, -86, -70.3], h: 3.4 },
  press:    { name: '新闻发布厅', box: [27, 46, -88, -70.3], h: 4.6 },
  mixed:    { name: '混合采访区', box: [-46, -27, -86, -70.3], h: 3.4 },
};
export const DUGOUTS = [{ x: 15, z: -39.4, w: 11 }, { x: -15, z: -39.4, w: 11 }];
export function defaultSkip(x, z, tier, y) {
  return tier === 0 && z < 0 && Math.abs(x) < 4.2 && y < 4.4;          // mouth of the tunnel
}

// Walkable ring floors behind the tiers: [d inner, d outer], y of the floor, clear height.
export const LEVELS = {
  players:   { name: '球员层',     y: 0, d: [24, 46], h: 4.2 },
  concourse: { name: '主环廊',     y: lower.y1, d: [lower.d1, lower.d1 + 15], h: 3.4 },
  boxes:     { name: '包厢层',     y: middle.y1, d: [middle.d1, middle.d1 + 6.5], h: 3.2 },
  skywalk:   { name: '云端观景廊', y: upper.y1, d: [upper.d1, upper.d1 + 5], h: 4 },
};
// Bronze fins, folded; the roof edge rises and falls like a mountain ridge.
export const FACADE = { d: upper.d1 + 8, fins: 288, foldDepth: 2.2, base: 0 };
export const ROOF = { inner: 3, outer: FACADE.d + 2, thickness: 3.2, trusses: 36 };
export function roofHeight(t, d) {
  const a = t * Math.PI * 2, wave = 2.6 * Math.cos(2 * a) + 1.5 * Math.sin(5 * a + 0.6) + 0.8 * Math.cos(9 * a);
  const u = (d - ROOF.inner) / (ROOF.outer - ROOF.inner);
  return upper.y1 + 12 + wave * u + 3.5 * (1 - u) * (1 - u);
}

/** Stops of the guided tour and the lift: where the visitor stands, and where he looks (yaw 0 = towards +z). */
export const STOPS = [
  { id: 'centre', name: '中圈', x: 0, y: 0, z: 4, yaw: Math.PI },
  { id: 'tunnel', name: '球员通道', x: 0, y: 0, z: -62, yaw: 0 },
  { id: 'home', name: '主队更衣室', x: 16, y: 0, z: -72, yaw: Math.PI },
  { id: 'press', name: '新闻发布厅', x: 36.5, y: 0, z: -73, yaw: Math.PI },
  { id: 'concourse', name: '主环廊', x: -3, y: LEVELS.concourse.y, z: FRONT.hz + LEVELS.concourse.d[0] + 4.1, yaw: Math.PI / 2 },
  { id: 'box', name: '包厢', x: 11.3, y: LEVELS.boxes.y, z: -(FRONT.hz + LEVELS.boxes.d[0] + 4.15), yaw: 0.2 },
  { id: 'top', name: '顶层看台', x: 0, y: upper.rows[22].y, z: FRONT.hz + upper.rows[22].d + 0.3, yaw: Math.PI },
];
