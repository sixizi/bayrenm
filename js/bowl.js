// The seating bowl: three concrete tiers, 67,400 folding seats, aisles, rails, balustrades, vomitories, signs.
//
// How it stays cheap:
//  - concrete, walls, fascias, rails: static, lofted along the ring, one mesh per material;
//  - seats: a list of all seats. Within NEAR they are full models, within MID light models (both instanced and refilled
//    from the list when the visitor has moved), beyond that four quads per row and block with the colour of every seat
//    in a texture. The shaders of the far version leave out what the near ones draw, seat by seat;
//  - aisle steps, handrails, row signs: instanced near the visitor, a painted ramp far away.
import * as THREE from '../vendor/three/three.module.js';
import * as plan from './plan.js';
import { rng, canvasTexture } from './util.js';
import { VOM, VOMITORIES, TUNNEL, GATES, vomitoryAt, portals, besideAisle as at } from './gangways.js';

const { TIERS, TREAD, FRONT, SEAT_WIDTH, AISLE, COLORS, BLOCKS, blockCount, aisleT, ring, ringLength } = plan;
const NEAR = [4.7, 3.4], MID = [26, 14], STEP_RANGE = 34, RAIL_RANGE = 36, SIGN_RANGE = 16;
/** How far the detailed models reach, by quality. */
export const REACH = { low: 0.7, medium: 1, high: 1.4 };
const SEAT_D = TREAD * 0.62;                                          // seat line behind the edge of the tread
const T0 = TIERS[0], T1 = TIERS[1], T2 = TIERS[2], SX = FRONT.hx - FRONT.r, SZ = FRONT.hz - FRONT.r;

/** Is block b of a tier in one of the corners? */
const inCorner = (tier, b) => { const [L, S, C] = BLOCKS[tier]; let k = b; for (const [n, c] of [[L / 2, 0], [C, 1], [S, 0], [C, 1], [L, 0], [C, 1], [S, 0], [C, 1], [L / 2, 0]]) { if (k < n) return !!c; k -= n; } return false; };
/** Half width taken out of row i at aisle line b (riser: the face in front of the row). */
function cut(tier, i, b, riser) {
  if (tier === 0) return b % blockCount(0) === 0 && i < TUNNEL.rows + (riser ? 1 : 0) ? TUNNEL.half : 0;
  const v = vomitoryAt(tier, b); return v && i > v.r0 && i < v.rE + (riser ? 1 : 0) ? VOM.half + VOM.wall / 2 : 0;
}

// ---------------------------------------------------------------- the list of seats
const hash = (a, b = 0, c = 0) => { let h = Math.imul(a + 1, 374761393) ^ Math.imul(b + 7, 668265263) ^ Math.imul(c + 3, 2147483629); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Daylight that reaches a row: the last rows of a tier lie under the next one. */
export function daylight(tier, i) { const next = TIERS[tier + 1]; if (!next) return 1 - 0.12 * i / 25; const over = TIERS[tier].rows[i].d - (next.d0 - 4.5); return over <= 0 ? 1 : Math.max(0.5, 1 - 0.085 * over); }

const LIN = hex => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const TEALS = [LIN(COLORS.seat), LIN(COLORS.seatAlt), LIN(0x0c4250), LIN(0x1a6b76)], AMBER = LIN(COLORS.accent), AMBER2 = LIN(0xc98a30);
// Three mountain ridges, one behind the other, run round the bowl across the tiers: a sharp amber crest, thinning out below it.
const peak = v => { const f = v - Math.floor(v); return Math.pow(1 - Math.abs(2 * f - 1), 1.25); };
const RIDGES = [[4, 17, 5, 0.12, 13, 0.4, 29, 0.7], [27, 18, 4, 0.55, 11, 0.15, 27, 0.3], [50, 21, 5, 0.86, 12, 0.6, 31, 0.1]];
const ridge = ([base, amp, a, pa, b, pb, c, pc], t) => base + amp * (0.62 * peak(a * t + pa) + 0.27 * peak(b * t + pb) + 0.11 * peak(c * t + pc));
const FIRST = [0, T0.rows.length, T0.rows.length + T1.rows.length];
function seatColor(tier, i, t, r1, r2) {
  const v = FIRST[tier] + i, base = TEALS[Math.floor(r1 * r1 * 3.99)];
  for (const R of RIDGES) { const h = ridge(R, t), slope = Math.abs(ridge(R, t + 0.0012) - ridge(R, t - 0.0012)), w = 1.35 + 0.5 * slope, below = h - v;
    if (below >= 0 && below < w) return AMBER; if (below >= w && r2 < 0.5 * Math.exp(-(below - w) / 2.6)) return r1 < 0.5 ? AMBER : AMBER2; }
  return base;
}

let FIELD;
/** All seats: pos [x, y, z, yaw], col [r, g, b], tier, row, t, and what the crowd needs: rank 0..1 (who comes first), stands. */
export function seatField() {
  if (FIELD) return FIELD;
  const pos = [], tier = [], row = [], ts = [], runs = [];
  TIERS.forEach((T, ti) => T.rows.forEach((r, i) => {
    const d = r.d + SEAT_D, len = ringLength(d), B = blockCount(ti);
    for (let b = 0; b < B; b++) {
      const a0 = aisleT(ti, b, d) * len, span = aisleT(ti, b + 1, d) * len - a0, n = Math.floor((span - AISLE) / SEAT_WIDTH), pad = (span - n * SEAT_WIDTH) / 2;
      const free = q => { const v = vomitoryAt(ti, q); return v && i > v.r0 && i <= v.rE ? VOM.half + VOM.wall + VOM.lane : 0; }, lo = free(b), hi = span - free(b + 1); let run = null;
      for (let k = 0; k < n; k++) { const l = pad + (k + 0.5) * SEAT_WIDTH, t = (a0 + l) / len, p = ring(d, t);
        if (l - 0.25 < lo || l + 0.25 > hi || plan.defaultSkip(p.x, p.z, ti, r.y)) { run = null; continue; }
        if (!run) runs.push(run = { tier: ti, row: i, d, first: pos.length / 4, n: 0, s0: a0 + l - SEAT_WIDTH / 2, corner: inCorner(ti, b) });
        run.n++; pos.push(p.x, r.y, p.z, Math.atan2(-p.nx, -p.nz)); tier.push(ti); row.push(i); ts.push(t); }
    }
  }));
  const n = tier.length, r = rng(4711), col = new Float32Array(n * 3), rank = new Float32Array(n), stands = new Uint8Array(n), raw = new Float32Array(n); let group = 0, left = 0;
  for (let k = 0; k < n; k++) {
    const c = seatColor(tier[k], row[k], ts[k], r(), r()), f = 0.9 + 0.2 * r(); for (let j = 0; j < 3; j++) col[k * 3 + j] = c[j] * f;
    if (left-- <= 0) { group = r(); left = 1 + Math.floor(r() * 4); }                              // people come in small groups
    raw[k] = 0.72 * group + 0.06 * r() + 0.22 * (row[k] / 28 + 0.3 * tier[k]);
    const x = pos[k * 4], z = pos[k * 4 + 2], homeEnd = tier[k] === 0 && x > FRONT.hx - 4 && Math.abs(z) < 34; stands[k] = r() < (homeEnd ? 0.93 : 0.025) && !(tier[k] === 1 && row[k] > T1.rows.length - 3) ? 1 : 0;   // nobody stands in front of the boxes
  }
  const order = Uint32Array.from(raw.keys()).sort((a, b) => raw[a] - raw[b]); order.forEach((k, i) => { rank[k] = (i + 0.5) / n; });
  return FIELD = { n, pos: new Float32Array(pos), col, tier: Uint8Array.from(tier), row: Uint8Array.from(row), t: Float32Array.from(ts), rank, stands, runs };
}

// ---------------------------------------------------------------- geometry helpers
/** Growing list of quads with position, normal, uv in metres and colour (alpha = own glow, for baked lamp light). */
class Soup {
  constructor(quads = 2048) { this.n = 0; this.q = 0; this.cap = quads * 4; this.p = new Float32Array(this.cap * 3); this.m = new Float32Array(this.cap * 3); this.t = new Float32Array(this.cap * 2); this.c = new Float32Array(this.cap * 4); this.i = []; }
  grow() { this.cap *= 2; for (const [k, s] of [['p', 3], ['m', 3], ['t', 2], ['c', 4]]) { const a = new Float32Array(this.cap * s); a.set(this[k]); this[k] = a; } }
  vert(x, y, z, nx, ny, nz, u, v, c, f = 1) { const n = this.n; if (n >= this.cap) this.grow(); this.p[n * 3] = x; this.p[n * 3 + 1] = y; this.p[n * 3 + 2] = z; this.m[n * 3] = nx; this.m[n * 3 + 1] = ny; this.m[n * 3 + 2] = nz;
    this.t[n * 2] = u; this.t[n * 2 + 1] = v; this.c[n * 4] = c[0] * f; this.c[n * 4 + 1] = c[1] * f; this.c[n * 4 + 2] = c[2] * f; this.c[n * 4 + 3] = c[3] || 0; return this.n++; }
  tri(a, b, c) { this.i.push(a, b, c); }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  geometry() { const g = new THREE.BufferGeometry(), n = this.n; g.setAttribute('position', new THREE.BufferAttribute(this.p.slice(0, n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.m.slice(0, n * 3), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(this.t.slice(0, n * 2), 2)); g.setAttribute('color', new THREE.BufferAttribute(this.c.slice(0, n * 4), 4)); g.setIndex(n > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.i), 1) : new THREE.BufferAttribute(new Uint16Array(this.i), 1)); return g; }
}
const WHITE = [1, 1, 1, 0];

/** Points of ring(d) between the arc lengths a and b, with the joints of straights and corners and fine steps in the corners. */
function trace(d, a, b, corner = 3.2, straight = 12) {
  const L = ringLength(d), q = Math.PI * (FRONT.r + d) / 2, out = [], stops = [a]; let s = 0;
  for (let turn = 0; turn < 2; turn++) for (const [len, c] of [[SX, 0], [q, 1], [2 * SZ, 0], [q, 1], [2 * SX, 0], [q, 1], [2 * SZ, 0], [q, 1], [SX, 0]]) { const n = Math.max(1, Math.ceil(c ? 90 / corner : len / straight)); for (let k = 0; k < n; k++) stops.push(s + len * k / n); s += len; }
  for (const v of [...stops.filter(v => v > a + 0.02 && v < b - 0.02), b]) { if (!out.length) out.push({ ...ring(d, a / L), s: a }); out.push({ ...ring(d, v / L), s: v }); }
  if (b - a > L - 0.01) for (const p of out) p.s *= Math.round(L / 20) * 20 / L;                      // a full ring: textures of 4 and 5 m close without a seam
  return out;
}
/** Sweep a profile [[d, y], ...] along points of the ring. Going up shows a face towards the pitch, going outwards a face upwards. */
function loft(S, pts, profile, { color = WHITE, shade, smooth = false, vo = 0 } = {}) {
  const N = profile.length - 1, nor = []; let run = 0;
  for (let k = 0; k < N; k++) { const dd = profile[k + 1][0] - profile[k][0], dy = profile[k + 1][1] - profile[k][1], l = Math.hypot(dd, dy) || 1; nor.push([-dy / l, dd / l, l]); }
  for (let k = 0; k < N; k++) {
    let a = nor[k], b = nor[k]; if (smooth) { const p = nor[(k + N - 1) % N], q = nor[(k + 1) % N]; a = [a[0] + p[0], a[1] + p[1]]; b = [b[0] + q[0], b[1] + q[1]]; for (const v of [a, b]) { const l = Math.hypot(v[0], v[1]) || 1; v[0] /= l; v[1] /= l; } }
    const [d0, y0] = profile[k], [d1, y1] = profile[k + 1], f0 = shade ? shade[k] : 1, f1 = shade ? shade[k + 1] : 1; let prev = null;
    for (const p of pts) { const v0 = S.vert(p.x + p.nx * d0, y0, p.z + p.nz * d0, p.nx * a[0], a[1], p.nz * a[0], p.s, run + vo, color, f0), v1 = S.vert(p.x + p.nx * d1, y1, p.z + p.nz * d1, p.nx * b[0], b[1], p.nz * b[0], p.s, run + nor[k][2] + vo, color, f1);
      if (prev) S.quad(prev[0], v0, v1, prev[1]); prev = [v0, v1]; }
    run += nor[k][2];
  }
}
/** Paint without grain: all vertices from `from` on take the same point of the texture. */
function flatUV(S, from = 0) { S.t.fill(0.3, from * 2, S.n * 2); }
/** Closed round profile, for tubes along the ring. */
const tube = (d, y, r, n = 6) => Array.from({ length: n + 1 }, (_, k) => { const a = -k / n * 2 * Math.PI; return [d + r * Math.cos(a), y + r * Math.sin(a)]; });

/** Local frame at an aisle line: l along the row, d outwards, y up. */
function frame(tier, b, l0 = 0) { const p = at(tier, b, l0, 0); return { p, put: (l, d, y) => [p.x + p.nx * d - p.nz * l, y, p.z + p.nz * d + p.nx * l] }; }
/** Flat polygon given in (l, d, y); its front is where the points run anticlockwise. */
function face(S, F, pts, { color = WHITE, shade } = {}) {
  const [a, b, c] = pts, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [u[2] * v[1] - u[1] * v[2], u[0] * v[2] - u[2] * v[0], u[1] * v[0] - u[0] * v[1]].map((q, k) => k === 0 ? q : q);      // (l, d, y) is left-handed
  const l = Math.hypot(...n) || 1, [nl, nd, ny] = n.map(q => q / l), P = F.p, nx = P.nx * nd - P.nz * nl, nz = P.nz * nd + P.nx * nl, al = Math.abs(nl), ad = Math.abs(nd), ay = Math.abs(ny);
  const ids = pts.map((q, k) => { const w = F.put(...q), uv = ay >= al && ay >= ad ? [q[0], q[1]] : al >= ad ? [q[1], q[2]] : [q[0], q[2]]; return S.vert(w[0], w[1], w[2], nx, ny, nz, uv[0], uv[1], color, shade ? shade[k] : 1); });
  for (let k = 1; k < ids.length - 1; k++) S.tri(ids[0], ids[k], ids[k + 1]);
}
/** Box in a frame; `skip` names faces to leave out: p(itch) o(uter) l r t b. */
function slab(S, F, l0, l1, d0, d1, y0, y1, opts = {}, skip = '') {
  if (!skip.includes('p')) face(S, F, [[l0, d0, y0], [l1, d0, y0], [l1, d0, y1], [l0, d0, y1]], opts);
  if (!skip.includes('o')) face(S, F, [[l1, d1, y0], [l0, d1, y0], [l0, d1, y1], [l1, d1, y1]], opts);
  if (!skip.includes('l')) face(S, F, [[l0, d1, y0], [l0, d0, y0], [l0, d0, y1], [l0, d1, y1]], opts);
  if (!skip.includes('r')) face(S, F, [[l1, d0, y0], [l1, d1, y0], [l1, d1, y1], [l1, d0, y1]], opts);
  if (!skip.includes('t')) face(S, F, [[l0, d0, y1], [l1, d0, y1], [l1, d1, y1], [l0, d1, y1]], opts);
  if (!skip.includes('b')) face(S, F, [[l0, d1, y0], [l1, d1, y0], [l1, d0, y0], [l0, d0, y0]], opts);
}

// ---------------------------------------------------------------- materials with a local change
/** Change a standard material: `v` sets P (position) and N (normal) in the vertex shader, `f` works on diffuseColor, `e` on the glow. */
export function patch(material, key, { vp = '', v, fp = '', f = '', e = '', uniforms = {} }) {
  material.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms);
    if (v) s.vertexShader = vp + '\n' + s.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\nvec3 P = position, N = normal;\n' + v).replace('#include <beginnormal_vertex>', 'vec3 objectNormal = N;').replace('#include <begin_vertex>', 'vec3 transformed = P;');
    s.fragmentShader = fp + '\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + f).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + e);
  };
  material.customProgramCacheKey = () => key; return material;
}
/** GLSL: turn P and N by the yaw of the instance and move them to its place. */
export const PLACE = 'float cy = cos(iA.w), sy = sin(iA.w); mat3 turn = mat3(cy, 0., -sy, 0., 1., 0., sy, 0., cy); P = turn * P + iA.xyz; N = turn * N;';
const GLOW = 'totalEmissiveRadiance += diffuseColor.rgb * vColor.a;';

/**
 * Instances that exist only within r0..r1 of the visitor. `data` maps an attribute name to [size, Float32Array of all items];
 * iA (x, y, z, yaw) is always there. The set is split into wedges round the visitor, so that those behind him are culled.
 */
export class NearSet {
  constructor(group, geometry, material, data, { r0 = 0, r1, wedges = 1, cap, keep }) {
    Object.assign(this, { data, r0, r1, wedges, cap, keep, meshes: [] });
    for (let w = 0; w < wedges; w++) {
      const g = new THREE.InstancedBufferGeometry(); g.index = geometry.index; for (const [k, a] of Object.entries(geometry.attributes)) g.setAttribute(k, a);
      for (const [k, [size]] of Object.entries(data)) { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * size), size); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); }
      g.instanceCount = 0; g.boundingSphere = new THREE.Sphere(); g.boundingBox = new THREE.Box3();
      const m = new THREE.Mesh(g, material); m.visible = false; m.receiveShadow = true; m.matrixAutoUpdate = false; group.add(m); this.meshes.push(m);
    }
  }
  fill(cx, cy, cz) {
    const { r0, r1, wedges, cap, keep, meshes, data } = this, A = data.iA[1], n = A.length / 4, in2 = r0 * r0, out2 = r1 * r1, count = new Array(wedges).fill(0), entries = Object.entries(data);
    for (const m of meshes) m.geometry.boundingBox.makeEmpty();
    for (let i = 0; i < n; i++) {
      const x = A[i * 4] - cx; if (x > r1 || x < -r1) continue; const z = A[i * 4 + 2] - cz, y = A[i * 4 + 1] - cy, q = x * x + y * y + z * z; if (q >= out2 || q < in2 || (keep && !keep(i))) continue;
      const w = wedges > 1 ? Math.min(wedges - 1, Math.floor((Math.atan2(z, x) / Math.PI + 1) / 2 * wedges)) : 0, k = count[w]; if (k >= cap) continue; count[w]++;
      const g = meshes[w].geometry; for (const [name, [s, src]] of entries) { const dst = g.attributes[name].array; for (let j = 0; j < s; j++) dst[k * s + j] = src[i * s + j]; }
      const B = g.boundingBox, px = A[i * 4], py = A[i * 4 + 1], pz = A[i * 4 + 2]; if (px < B.min.x) B.min.x = px; if (px > B.max.x) B.max.x = px; if (py < B.min.y) B.min.y = py; if (py > B.max.y) B.max.y = py; if (pz < B.min.z) B.min.z = pz; if (pz > B.max.z) B.max.z = pz;
    }
    meshes.forEach((m, w) => { const g = m.geometry; g.instanceCount = count[w]; m.visible = count[w] > 0; if (!count[w]) return; g.boundingBox.getBoundingSphere(g.boundingSphere); g.boundingSphere.radius += 2;
      for (const [name, [s]] of entries) { const a = g.attributes[name]; a.clearUpdateRanges(); a.addUpdateRange(0, count[w] * s); a.needsUpdate = true; } });
  }
}
/** Calls `fill(x, y, z)` when the visitor has moved, or when `extra` has changed. The centre is shared with the shaders through `uniform`. */
export function follower(uniform, fill, step = 0.8) {
  let last; return (p, extra) => { const c = uniform.value; if (last === extra && p.distanceToSquared(c) < step * step) return; last = extra; c.copy(p); fill(c.x, c.y, c.z); };
}

// ---------------------------------------------------------------- the seat
/** Curved sheet f(u, v) -> [x, y, z] over the grid lines us (-1..1) and vs (0..1), with thickness and softly shaded edges. `k` goes to attribute aK. */
function sheet(out, f, us, vs, thick, k, shade, rim = 'btlr') {
  const nu = us.length - 1, nv = vs.length - 1, e = 1e-3, sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const P = [], N = []; for (const v of vs) for (const u of us) { P.push(f(u, v)); const c = 0.999, x = Math.max(-c, Math.min(c, u)), y = Math.max(e, Math.min(1 - e, v)); N.push(unit(cross(sub(f(x + e, y), f(x - e, y)), sub(f(x, y + e), f(x, y - e))))); }
  const id = (i, j) => j * (nu + 1) + i, deep = q => P[q].map((c, a) => c - N[q][a] * thick);
  for (const side of [0, 1]) { const o = P.map((p, q) => out.add(side ? deep(q) : p, side ? N[q].map(c => -c) : N[q], shade(us[q % (nu + 1)], vs[Math.floor(q / (nu + 1))], side), k));
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = o[id(i, j)], b = o[id(i + 1, j)], c = o[id(i + 1, j + 1)], d = o[id(i, j + 1)]; side ? out.quad(a, d, c, b) : out.quad(a, b, c, d); } }
  const edges = { b: Array.from({ length: nu + 1 }, (_, i) => id(i, 0)), r: Array.from({ length: nv + 1 }, (_, j) => id(nu, j)), t: Array.from({ length: nu + 1 }, (_, i) => id(nu - i, nv)), l: Array.from({ length: nv + 1 }, (_, j) => id(0, nv - j)) };
  for (const name of rim) { const q = edges[name], outward = q.map((_, m) => { const a = P[q[Math.max(0, m - 1)]], b = P[q[Math.min(q.length - 1, m + 1)]]; return unit(cross(sub(b, a), N[q[m]])); });
    let prev; q.forEach((p, m) => { const n = outward[m], c = shade(us[p % (nu + 1)], vs[Math.floor(p / (nu + 1))], 0).map(v => v * 1.05), A = out.add(P[p], unit(n.map((v, x) => v + 0.7 * N[p][x])), c, k), B = out.add(deep(p), unit(n.map((v, x) => v - 0.7 * N[p][x])), c, k); if (prev) out.quad(prev[0], prev[1], B, A); prev = [A, B]; }); }
}
class Model {
  constructor() { this.p = []; this.n = []; this.c = []; this.k = []; this.i = []; }
  add(p, n, c, k) { this.p.push(...p); this.n.push(...n); this.c.push(...c); this.k.push(...k); return this.p.length / 3 - 1; }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  poly(pts, n, c, k) { const id = pts.map(p => this.add(p, n, c, k)); for (let j = 1; j < id.length - 1; j++) this.i.push(id[0], id[j], id[j + 1]); }
  geometry() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('aK', new THREE.Float32BufferAttribute(this.k, 2)); g.setIndex(this.i); return g; }
}
const HINGE = [0.425, -0.13];                                          // y, z of the pan's axis
function seatModel(fine) {
  const M = new Model(), grey = v => [v, v, v], SHELL = [1, 0], PAN = [1, 1], FRAME = [0, 0], steel = [0.055, 0.062, 0.068];
  const round = (x, half, R) => { const q = Math.max(0, Math.abs(x) - half + R); return R - Math.sqrt(Math.max(0, R * R - q * q)); };                  // how far a rounded corner falls back at x
  const back = (u, v) => { const x = 0.219 * u, y = 0.40 + v * (0.465 - round(x, 0.219, 0.075)) + (1 - v) * round(x, 0.219, 0.04), h = (y - 0.40) / 0.465; return [x * (1 - 0.05 * h * h), y, -0.15 - 0.105 * h + 0.014 * Math.sin(Math.PI * h) + 0.034 * u * u - 0.018 * Math.max(0, (h - 0.85) / 0.15) ** 2]; };
  const pan = (u, v) => { const x = 0.212 * u, z = 0.012 + v * (0.375 - round(x, 0.212, 0.06)); return [x, HINGE[0] + 0.02 + 0.012 * u * u - 0.014 * Math.sin(Math.PI * v) * (1 - u * u) - 0.04 * Math.max(0, (v - 0.72) / 0.28) ** 2, HINGE[1] + z]; };
  const wide = fine ? [-1, -0.96, -0.83, -0.55, 0, 0.55, 0.83, 0.96, 1] : [-1, -0.76, 0.76, 1];
  sheet(M, back, wide, fine ? [0, 0.35, 0.78, 0.94, 1] : [0, 1], 0.016, SHELL, (u, v, s) => grey((s ? 0.8 : 1) * (0.5 + 0.5 * Math.min(1, v * 1.6))), fine ? 'btlr' : 'tlr');
  // the pan runs back to front with x mirrored, so that its upper side is the front of the sheet
  sheet(M, (u, v) => pan(-u, v), wide, fine ? [0, 0.4, 0.8, 1] : [0, 1], 0.03, PAN, (u, v, s) => grey((s ? 0.93 : 0.8) * (0.62 + 0.38 * Math.min(1, v * 1.8))), fine ? 'btlr' : 't');
  // cast standards on both sides, half of each: foot, leg, hinge and armrest in one piece
  const side = fine ? [[-0.265, 0], [-0.105, 0], [-0.105, 0.014], [-0.165, 0.03], [-0.118, 0.38], [-0.075, 0.43], [-0.095, 0.57], [0.07, 0.6], [0.105, 0.618], [0.07, 0.645], [-0.2, 0.645], [-0.215, 0.6], [-0.165, 0.45], [-0.205, 0.03], [-0.265, 0.014]] : [[-0.22, 0], [-0.15, 0], [-0.1, 0.43], [-0.2, 0.43]];
  const tris = THREE.ShapeUtils.triangulateShape(side.map(q => new THREE.Vector2(...q)), []);
  for (const x of [-0.2365, 0.2365]) { const w = 0.0125;
    for (const s of [-1, 1]) { const id = side.map(([z, y]) => M.add([x + s * w, y, z], [s, 0, 0], steel.map(c => c * (y > 0.55 ? 1.3 : 1)), FRAME)); for (const [a, b, c] of tris) s > 0 ? M.i.push(id[a], id[c], id[b]) : M.i.push(id[a], id[b], id[c]); }
    side.forEach(([z, y], q) => { const [z2, y2] = side[(q + 1) % side.length], l = Math.hypot(z2 - z, y2 - y), n = [0, -(z2 - z) / l, (y2 - y) / l], c = steel.map(v => v * (n[1] > 0.5 ? 1.8 : 1.1)); if (fine) M.quad(M.add([x - w, y, z], n, c, FRAME), M.add([x + w, y, z], n, c, FRAME), M.add([x + w, y2, z2], n, c, FRAME), M.add([x - w, y2, z2], n, c, FRAME)); });
    if (!fine) for (const [n, y] of [[1, 0.63]]) M.poly([[x - w, y, 0.09], [x + w, y, 0.09], [x + w, y, -0.21], [x - w, y, -0.21]], [0, n, 0], steel.map(c => c * 1.8), FRAME); }
  return M.geometry();
}
// iB: colour of the seat and the share of crowd from which on somebody sits on it (2 = never)
const SEAT_VERT = { vp: 'attribute vec4 iA, iB; attribute vec2 aK; uniform float uCrowd;',
  v: `vColor.rgb = color.rgb * mix(vec3(1.), iB.rgb, aK.x);
  if (aK.y > .5) { float a = iB.w < uCrowd ? 0. : 1.36, ca = cos(a), sa = sin(a); P.yz -= vec2(${HINGE[0]}, ${HINGE[1]}); P.yz = vec2(ca * P.y + sa * P.z, ca * P.z - sa * P.y) + vec2(${HINGE[0]}, ${HINGE[1]}); N.yz = vec2(ca * N.y + sa * N.z, ca * N.z - sa * N.y); }
  ${PLACE}` };

// ---------------------------------------------------------------- builder
export function buildBowl(ctx) {
  const { M, colliders, state } = ctx, group = new THREE.Group(); group.name = 'bowl';
  const concrete = new Soup(20000), wall = new Soup(6000), bronze = new Soup(3000), steel = new Soup(12000), dark = new Soup(2000), glass = new Soup(1000), amber = new Soup(1200), lamp = new Soup(300), signs = new Soup(1200);
  const uP = { value: new THREE.Vector3(1e6, 0, 0) }, uCrowd = { value: 0 }, uMid = { value: 0 }, reach = REACH[ctx.quality] || 1;

  // ---- treads and risers
  TIERS.forEach((T, ti) => { const B = blockCount(ti), sub = ti === 0 ? 4 : 3;
    T.rows.forEach((r, i) => { const light = daylight(ti, i), below = i ? T.rows[i - 1].y : r.y - 0.5;
      for (let b = 0; b < B; b++) { const n = inCorner(ti, b) ? sub : 1, tone = (0.9 + 0.16 * hash(ti, i, b)) * light, uo = 2.7 * hash(i, b), vo = 2.7 * hash(b, i);
        const line = (d, l0, l1) => { const L = ringLength(d), a0 = aisleT(ti, b, d) * L, a1 = aisleT(ti, b + 1, d) * L, out = []; for (let k = 0; k <= n; k++) { const s = a0 + l0 + (a1 - a0 - l0 - l1) * k / n, p = ring(d, s / L); p.s = s; out.push(p); } return out; };
        const cl = cut(ti, i, b, false), cr = cut(ti, i, b + 1, false), rl = cut(ti, i, b, true), rr = cut(ti, i, b + 1, true), F = line(r.d, cl, cr), K = line(r.d + TREAD, cl, cr), R = rl === cl && rr === cr ? F : line(r.d, rl, rr); let prev;
        prev = null; for (let k = 0; k <= n; k++) { const f = F[k], e = K[k], v0 = concrete.vert(f.x, r.y, f.z, 0, 1, 0, f.s + uo, vo, WHITE, tone * 1.04), v1 = concrete.vert(e.x, r.y, e.z, 0, 1, 0, f.s + uo, vo + TREAD, WHITE, tone * 0.62); if (prev) concrete.quad(prev[0], v0, v1, prev[1]); prev = [v0, v1]; }
        if (i) { prev = null; for (let k = 0; k <= n; k++) { const f = R[k], v0 = concrete.vert(f.x, below, f.z, -f.nx, 0, -f.nz, f.s + uo, vo - r.y + below, WHITE, tone * 0.55), v1 = concrete.vert(f.x, r.y, f.z, -f.nx, 0, -f.nz, f.s + uo, vo, WHITE, tone * 0.95); if (prev) concrete.quad(prev[0], v0, v1, prev[1]); prev = [v0, v1]; } }
      } }); });

  // ---- a wall along the ring with openings: solid pieces, lintels over the openings
  const bands = (d, openings, full, fn) => { const L = ringLength(d), list = openings.map(o => [o.t * L - o.half, o.t * L + o.half]).sort((p, q) => p[0] - q[0]); if (!list.length) return fn(trace(full, 0, L));
    list.forEach((o, k) => { const next = list[(k + 1) % list.length], a = o[1], b = next[0] + (k + 1 === list.length ? L : 0); if (b - a > 0.05) fn(trace(d, a, b)); }); };
  const collide = (pts, off, y0, y1) => { for (let k = 1; k < pts.length; k++) { const p = pts[k - 1], q = pts[k]; colliders.wall(p.x + p.nx * off, p.z + p.nz * off, q.x + q.nx * off, q.z + q.nz * off, y0, y1); } };
  const posts = (S, pts, off, gap, y0, y1, r = 0.02, skip = 'tb') => { const len = pts.at(-1).s - pts[0].s, n = Math.max(1, Math.round(len / gap)); for (let k = 0; k <= n; k++) { const s = pts[0].s + 0.04 + (len - 0.08) * k / n; let j = 1; while (j < pts.length - 1 && pts[j].s < s) j++; const a = pts[j - 1], b = pts[j], f = (s - a.s) / (b.s - a.s || 1);
    const p = { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, nx: a.nx + (b.nx - a.nx) * f, nz: a.nz + (b.nz - a.nz) * f }, F = { p, put: (l, d, y) => [p.x + p.nx * d - p.nz * l, y, p.z + p.nz * d + p.nx * l] }; slab(S, F, -r, r, off - r, off + r, y0, y1, {}, skip); } };

  // ---- undersides: a level soffit over the rows below, then a raking slab hidden above the rooms, open where vomitories pass
  TIERS.forEach((T, ti) => { const back = T.d1, y1 = T.y1 - 0.75, pts = trace(0, 0, ringLength(0)), dim = { color: [0.62, 0.62, 0.62, 0] };
    if (ti === 0) return loft(wall, pts, [[back, y1], [TUNNEL.rows * TREAD, 3.55]], dim);
    const d = TIERS[ti - 1].d1 + 0.3; loft(wall, pts, [[d, T.y0 - 0.5], [T.d0 - 0.16, T.y0 - 0.5]], { ...dim, shade: [0.8, 1.1] });
    bands(d, VOMITORIES.filter(v => v.tier === ti).map(v => ({ t: aisleT(ti, v.b, d), half: VOM.half + VOM.wall })), d, q => loft(wall, q, [[back - d, y1], [0, T.y0 - 0.5]], dim)); });

  // ---- front of the lower tier: concrete upstand, two rails, four gates to the pitch, the mouth of the tunnel
  const y0 = T0.y0, top = y0 + 0.5;
  bands(0, [{ t: 0, half: TUNNEL.half }, ...GATES.map(b => ({ t: aisleT(0, b, 0), half: 0.65 }))], 0, pts => {
    loft(wall, pts, [[-0.16, -0.1], [-0.16, top - 0.02], [-0.14, top], [-0.02, top], [0, top - 0.02], [0, y0]], { shade: [0.6, 1, 1.05, 1.05, 1, 0.7] });
    loft(steel, pts, tube(-0.08, y0 + 0.88, 0.026), { smooth: true }); loft(steel, pts, tube(-0.08, y0 + 0.69, 0.014, 6), { smooth: true }); posts(steel, pts, -0.08, 1.9, top, y0 + 0.87); collide(pts, -0.08, -0.1, y0 + 0.95); });
  for (const b of GATES) { const F = frame(0, b), h = 0.65, o = { color: [0.95, 0.95, 0.95, 0] };
    for (let k = 0; k < 4; k++) { const d0 = -1.2 + 0.3 * k, y = y0 * (k + 1) / 4; slab(concrete, F, -h, h, d0, k < 3 ? d0 + 0.3 : 0.001, 0, y, o, 'lrob'); slab(amber, F, -h, h, d0 - 0.002, d0 + 0.05, y - 0.03, y + 0.003, {}, 'lrob');
      const c = [[-h, d0], [h, d0], [h, d0 + 0.3], [-h, d0 + 0.3]].map(([l, d]) => { const q = F.put(l, d, 0); return [q[0], q[2]]; }); colliders.floor(c, y); }
    for (const s of [-1, 1]) { const l0 = s > 0 ? h : -h - 0.16, l1 = l0 + 0.16; slab(wall, F, l0, l1, -1.24, 0, -0.1, top, {}, 'b'); const p = F.put((l0 + l1) / 2, -1.24, 0), q = F.put((l0 + l1) / 2, 0.05, 0); colliders.wall(p[0], p[2], q[0], q[2], -0.1, y0 + 0.95);
      slab(steel, F, l0 + 0.06, l0 + 0.1, -1.2, -0.04, y0 + 0.86, y0 + 0.9); for (const d of [-1.18, -0.62]) slab(steel, F, l0 + 0.06, l0 + 0.1, d, d + 0.04, top, y0 + 0.87, {}, 'tb'); } }
  { // tunnel: cheeks and deck round the clear opening of the plan, parapets beside the rows that are cut away
    const F = frame(0, 0), R = plan.ROOMS.tunnel, w = R.box[1], W = TUNNEL.half, D = TUNNEL.rows * TREAD, h = R.h, deck = h + 0.42, front = -0.3, yB = T0.rows[TUNNEL.rows].y, dim = { color: [0.8, 0.8, 0.8, 0] };
    slab(wall, F, -W, -w, front, 0, -0.1, deck + 0.5, dim, 'bo'); slab(wall, F, w, W, front, 0, -0.1, deck + 0.5, dim, 'bo'); slab(wall, F, -w, w, front, 0, h, deck + 0.5, dim, 'olr'); face(wall, F, [[W, 0, deck], [-W, 0, deck], [-W, 0, deck + 0.5], [W, 0, deck + 0.5]], dim);
    face(concrete, F, [[-W, 0, deck], [W, 0, deck], [W, D, deck], [-W, D, deck]], { shade: [1, 1, 0.7, 0.7] });
    face(wall, F, [[-w - 0.05, 0, 0], [-w - 0.05, D, 0], [-w - 0.05, D, h + 0.05], [-w - 0.05, 0, h + 0.05]], { color: [0.4, 0.4, 0.4, 0] }); face(wall, F, [[w + 0.05, D, 0], [w + 0.05, 0, 0], [w + 0.05, 0, h + 0.05], [w + 0.05, D, h + 0.05]], { color: [0.4, 0.4, 0.4, 0] }); face(wall, F, [[-w, D, h + 0.05], [w, D, h + 0.05], [w, 0, h + 0.05], [-w, 0, h + 0.05]], { color: [0.4, 0.4, 0.4, 0] });
    slab(wall, F, -W, W, D - 0.16, D, deck, yB + 0.5, {}, 'b');
    for (const s of [-1, 1]) { const a = s > 0 ? W - 0.16 : -W, b = a + 0.16, H = d => Math.max(deck + 0.5, y0 + (yB - y0) * d / D + 0.62), dk = D * (deck + 0.5 - 0.62 - y0) / (yB - y0), p = [[0, H(0)], [dk, H(dk)], [D, H(D)]];
      face(wall, F, [[a, D, 0.2], [a, 0, 0.2], ...p.map(([d, y]) => [a, d, y])], {}); face(wall, F, [[b, 0, 0.2], [b, D, 0.2], ...p.slice().reverse().map(([d, y]) => [b, d, y])], {}); for (let k = 0; k < 2; k++) face(wall, F, [[a, p[k][0], p[k][1]], [b, p[k][0], p[k][1]], [b, p[k + 1][0], p[k + 1][1]], [a, p[k + 1][0], p[k + 1][1]]], {});
      const c = F.put((a + b) / 2, front, 0), e = F.put((a + b) / 2, D, 0); colliders.wall(c[0], c[2], e[0], e[2], 0.5, yB + 1);
      const j = F.put(s * w, front, 0), k = F.put(s * W, front, 0); colliders.wall(j[0], j[2], k[0], k[2], -0.1, 3.4); }
    { const c = F.put(-W, D, 0), e = F.put(W, D, 0); colliders.wall(c[0], c[2], e[0], e[2], h, yB + 0.95); slab(steel, F, -W, W, D - 0.1, D - 0.06, yB + 0.84, yB + 0.88); for (let l = -W + 0.05; l < W; l += 1.36) slab(steel, F, l, l + 0.04, D - 0.1, D - 0.06, yB + 0.5, yB + 0.85, {}, 'tb'); }
    slab(bronze, F, -W - 0.04, W + 0.04, front - 0.06, front, h + 0.12, deck + 0.54, {}, 'o'); slab(bronze, F, -w - 0.12, -w, front - 0.06, front, 0, h + 0.12, {}, 'ob'); slab(bronze, F, w, w + 0.12, front - 0.06, front, 0, h + 0.12, {}, 'ob');
    slab(lamp, F, -w + 0.1, w - 0.1, front - 0.03, front + 0.04, h + 0.1, h + 0.12, {}, 'to'); slab(amber, F, -W, W, front - 0.066, front - 0.05, h + 0.16, h + 0.18, {}, 'o'); }

  // ---- fronts of the middle and upper tiers: bronze fascia with a line of light, glass, handrail
  for (const T of [T1, T2]) { const y = T.y0, L = ringLength(T.d0), pts = trace(T.d0, 0, L), up = y + 0.24;
    loft(bronze, pts, [[-0.14, y - 0.49], [-0.14, y - 0.66], [-0.2, y - 0.66], [-0.31, up - 0.05], [-0.27, up], [0, up], [0, y]], { shade: [0.6, 0.6, 0.7, 1, 1, 1, 0.7] });
    loft(amber, pts, [[-0.246, y - 0.4], [-0.252, y - 0.36]]);
    const n = Math.round(L / 1.6), gap = 0.008; for (let k = 0; k < n; k++) { const a = L * k / n + gap, b = L * (k + 1) / n - gap, P = [a, b].map(s => ({ ...ring(T.d0, s / L), s })); loft(glass, P, [[-0.1, up - 0.02], [-0.1, y + 0.83]]); }
    posts(dark, pts, -0.1, L / n, up - 0.005, up + 0.09, 0.028, 'tblr'); loft(steel, pts, tube(-0.1, y + 0.855, 0.03), { smooth: true }); collide(pts, -0.1, y - 0.6, y + 0.95);
    for (let b = 0, ti = T === T1 ? 1 : 2; b < blockCount(ti); b++) { const F = frame(ti, b); slab(steel, F, -0.8, 0.8, T.d0 - 0.12, T.d0 - 0.08, y + 1.08, y + 1.12); for (const l of [-0.8, 0.76]) slab(steel, F, l, l + 0.04, T.d0 - 0.12, T.d0 - 0.08, y + 0.86, y + 1.09, {}, 'tb'); } }

  // ---- back walls with the openings of gangways.js; on the straights of the box level the wall belongs to the boxes
  const text = signAtlas(), portal = 1.2, high = 2.5;
  const backWall = (level, y, yT, wallTop) => { const open = portals(level), ti = open[0].tier, T = TIERS[ti], d = T.d1, th = 0.3, doors = open.map(o => o.aisle), side = (SX + SZ + Math.PI * (FRONT.r + d) / 2) / ringLength(d);
    const boxes = level === 'boxes' ? [[0, SX], [side, SZ], [0.5, SX], [1 - side, SZ]].map(([t, half]) => ({ t, half })) : [];
    const L = daylight(ti, T.rows.length - 1), front = [0.75 * L + 0.1, L, L];
    bands(d, [...open.map(o => ({ t: o.t, half: portal })), ...boxes], d, pts => { loft(wall, pts, [[0, y], [0, Math.min(y + 1.2, yT - 0.05)], [0, yT]], { shade: front }); loft(wall, pts, [[th, yT], [th, y]]); if (wallTop) { loft(wall, pts, [[0, yT], [th, yT]]); loft(steel, pts, tube(0.15, yT + 0.12, 0.025), { smooth: true }); posts(steel, pts, 0.15, 2.4, yT, yT + 0.11); } collide(pts, 0.05, y - 0.2, yT); collide(pts, th - 0.05, y - 0.2, yT); });
    for (const b of doors) { const F = frame(ti, b), o = { color: [1, 0.94, 0.84, wallTop ? 0 : 0.5] };
      face(wall, F, [[-portal, d + th, y], [-portal, d, y], [-portal, d, wallTop ? yT : y + high], [-portal, d + th, wallTop ? yT : y + high]].reverse(), o); face(wall, F, [[portal, d, y], [portal, d + th, y], [portal, d + th, wallTop ? yT : y + high], [portal, d, wallTop ? yT : y + high]].reverse(), o);
      if (wallTop) continue; slab(wall, F, -portal, portal, d, d + th, y + high, yT, { color: [L, L, L, 0] }, 'lrtb'); face(lamp, F, [[-portal + 0.1, d + 0.2, y + high - 0.012], [portal - 0.1, d + 0.2, y + high - 0.012], [portal - 0.1, d + 0.12, y + high - 0.012], [-portal + 0.1, d + 0.12, y + high - 0.012]]); face(wall, F, [[-portal, d + th, y + high], [portal, d + th, y + high], [portal, d, y + high], [-portal, d, y + high]], o);
      for (const s of [-1, 1]) slab(dark, F, s > 0 ? portal : -portal - 0.07, s > 0 ? portal + 0.07 : -portal, d - 0.02, d + 0.001, y, y + high + 0.07, {}, 'ob'); slab(dark, F, -portal, portal, d - 0.02, d + 0.001, y + high, y + high + 0.07, {}, 'olr');
      const n = blockCount(ti), label = k => text.block(ti, (k + n) % n); sign(F, label(b - 1), -1.02, -0.08, d - 0.03, y + high + 0.2, 0.47); sign(F, label(b), 0.08, 1.02, d - 0.03, y + high + 0.2, 0.47); } };
  /** Sign facing the pitch. The print is the front of the plate: two faces close together would flicker from the far side. */
  const sign = (F, uv, l0, l1, d, y, h) => { slab(dark, F, l0, l1, d, d + 0.03, y, y + h, {}, 'p'); const i0 = signs.n; face(signs, F, [[l0, d, y], [l1, d, y], [l1, d, y + h], [l0, d, y + h]]); uv.forEach((v, k) => { signs.t[(i0 + k) * 2] = v[0]; signs.t[(i0 + k) * 2 + 1] = v[1]; }); };
  backWall('concourse', T0.y1, T1.y0 - 0.5, false); backWall('boxes', T1.y1, T2.y0 - 0.5, false); backWall('skywalk', T2.y1, T2.y1 + 1.15, true);

  // ---- vomitories: walls beside the cut, head with parapet, a lit passage that ends at double doors
  for (const v of VOMITORIES) { const T = TIERS[v.tier], F = frame(v.tier, v.b), w = VOM.half, o = w + VOM.wall, y = v.y, yE = T.rows[v.rE].y, yH = y + VOM.head, rows = T.rows, warm = g => ({ color: [1, 0.93, 0.8, g] }), up = 0.95;
    face(concrete, F, [[-w, v.d0, y], [w, v.d0, y], [w, v.dEnd, y], [-w, v.dEnd, y]], { color: [0.9, 0.86, 0.78, 0.3], shade: [1, 1, 0.9, 0.9] });
    const yF = rows[v.r0 + 1].y + up, yT = yE + up, sl = 0.12;                                      // parapet top follows the rake
    for (const s of [-1, 1]) { const a = s * w, b = s * o, fl = (S, p, q) => face(S, F, s > 0 ? p : p.slice().reverse(), q);
      fl(wall, [[a, v.d0 - sl, y], [a, v.d1, y], [a, v.d1, yT], [a, v.d0 - sl, yF]].reverse(), { shade: [1, 1, 0.8, 0.8] });
      fl(wall, [[b, v.d0 - sl, y - 0.25], [b, v.d1, y - 0.25], [b, v.d1, yT], [b, v.d0 - sl, yF]], {});
      fl(wall, [[a, v.d0 - sl, y], [b, v.d0 - sl, y], [b, v.d0 - sl, yF], [a, v.d0 - sl, yF]], {}); fl(wall, [[a, v.d0 - sl, yF], [b, v.d0 - sl, yF], [b, v.d1, yT], [a, v.d1, yT]], {});
      fl(wall, [[a, v.d1, y], [a, v.dEnd, y], [a, v.dEnd, yH], [a, v.d1, yH]].reverse(), { ...warm(0.55), shade: [1, 1, 0.8, 0.8] });
      const p = F.put(s * (w + 0.06), v.d0 - sl, 0), q = F.put(s * (w + 0.06), v.dEnd, 0), p2 = F.put(s * (o - 0.06), v.d0 - sl, 0), q2 = F.put(s * (o - 0.06), v.d1, 0); colliders.wall(p[0], p[2], q[0], q[2], y - 0.2, yH); colliders.wall(p2[0], p2[2], q2[0], q2[2], y, yT);
      // handrail on the outside of the wall, for the lane of steps beside it
      const h0 = yF + 0.08, h1 = yT + 0.08; for (const l of [s * (w + 0.09)]) { const a2 = l - 0.02, b2 = l + 0.02, e0 = v.d0 - 0.02, e1 = v.d1 - 0.06; face(steel, F, [[a2, e0, h0 + 0.04], [b2, e0, h0 + 0.04], [b2, e1, h1 + 0.04], [a2, e1, h1 + 0.04]]); face(steel, F, [[a2, e1, h1], [b2, e1, h1], [b2, e0, h0], [a2, e0, h0]]); face(steel, F, [[a2, e1, h1], [a2, e0, h0], [a2, e0, h0 + 0.04], [a2, e1, h1 + 0.04]]); face(steel, F, [[b2, e0, h0], [b2, e1, h1], [b2, e1, h1 + 0.04], [b2, e0, h0 + 0.04]]); for (const f of [0.05, 0.5, 0.95]) slab(steel, F, a2 + 0.005, b2 - 0.005, e0 + (e1 - e0) * f - 0.015, e0 + (e1 - e0) * f + 0.015, h0 + (h1 - h0) * f - 0.09, h0 + (h1 - h0) * f + 0.01, {}, 'tb'); } }
    slab(wall, F, -o, o, v.d1 - VOM.wall, v.d1, yH, yT, {}, 'b'); face(wall, F, [[-w, v.dEnd, yH], [w, v.dEnd, yH], [w, v.d1 - VOM.wall, yH], [-w, v.d1 - VOM.wall, yH]], warm(0.5));
    slab(steel, F, -w, w, v.d1 - 0.11, v.d1 - 0.07, yT + 0.08, yT + 0.12); { const p = F.put(-o, v.d1 - 0.09, 0), q = F.put(o, v.d1 - 0.09, 0); colliders.wall(p[0], p[2], q[0], q[2], yH + 0.05, yT); }
    face(wall, F, [[-w, v.dEnd, y], [w, v.dEnd, y], [w, v.dEnd, yH], [-w, v.dEnd, yH]], warm(0.45)); { const p = F.put(-w, v.dEnd - 0.05, 0), q = F.put(w, v.dEnd - 0.05, 0); colliders.wall(p[0], p[2], q[0], q[2], y - 0.2, yH); }
    for (const s of [-1, 1]) { const l0 = s < 0 ? -0.82 : 0.012, l1 = s < 0 ? -0.012 : 0.82; { const i0 = wall.n; slab(wall, F, l0, l1, v.dEnd - 0.05, v.dEnd, y, y + 2.02, { color: [0.1, 0.33, 0.4, 0.35] }, 'ob'); flatUV(wall, i0); } slab(dark, F, s * 0.3 - 0.09, s * 0.3 + 0.09, v.dEnd - 0.056, v.dEnd - 0.04, y + 1.2, y + 1.8, { color: [0.35, 0.4, 0.42, 0] }, 'o'); slab(steel, F, l0 + 0.08, l1 - 0.08, v.dEnd - 0.11, v.dEnd - 0.08, y + 0.98, y + 1.01); }
    slab(wall, F, -o, o, v.d1 + 0.01, v.dEnd + 0.15, y - 0.25, yH + 0.25, { color: [0.6, 0.6, 0.6, 0] }, 'pb'); face(wall, F, [[-o, v.dEnd + 0.15, y - 0.25], [o, v.dEnd + 0.15, y - 0.25], [o, v.d0, y - 0.25], [-o, v.d0, y - 0.25]], { color: [0.6, 0.6, 0.6, 0] });
    face(lamp, F, [[-0.08, v.dEnd - 0.3, yH - 0.01], [0.08, v.dEnd - 0.3, yH - 0.01], [0.08, v.d1 + 0.1, yH - 0.01], [-0.08, v.d1 + 0.1, yH - 0.01]]);
    sign(F, text.exit, -0.32, 0.32, v.dEnd - 0.04, y + 2.08, 0.2); const n = blockCount(v.tier), hS = 0.5, yS = yH + 0.3; sign(F, text.block(v.tier, (v.b - 1 + n) % n), -0.98, -0.04, v.d1 - VOM.wall - 0.03, yS, hS - 0.03); sign(F, text.block(v.tier, v.b), 0.04, 0.98, v.d1 - VOM.wall - 0.03, yS, hS - 0.03);
    const c = [[-w, v.d0 - 0.3], [w, v.d0 - 0.3], [w, v.dEnd], [-w, v.dEnd]].map(([l, d]) => { const q = F.put(l, d, 0); return [q[0], q[2]]; }); colliders.floor(c, y); }

  // ---- static meshes. Thin parts of metal take one point of their texture: its grain is made for sheets
  flatUV(dark); flatUV(steel);
  const baked = (base, key) => { const m = base.clone(); m.vertexColors = true; m.name = 'bowl-' + key; if (key === 'concrete') m.shadowSide = THREE.DoubleSide; m.normalScale.setScalar({ concrete: 0.55, steps: 0.55, dark: 0.25 }[key] || 1); return patch(m, 'bowl-glow', { e: GLOW }); };
  const concreteM = baked(M.concrete, 'concrete'), wallM = baked(M.concreteWall, 'wall'), darkM = baked(M.steelDark, 'dark'), bronzeM = baked(M.bronze, 'bronze');
  const put = (S, material, cast = false) => { if (!S.n) return; const m = new THREE.Mesh(S.geometry(), material); m.castShadow = cast; m.receiveShadow = true; m.matrixAutoUpdate = false; group.add(m); return m; };
  put(concrete, concreteM, true); put(wall, wallM, true); put(bronze, bronzeM); put(steel, M.steel); put(dark, darkM); put(amber, M.lampAccent); put(lamp, M.lampWarm); put(signs, new THREE.MeshStandardMaterial({ map: text.map, emissiveMap: text.map, emissive: 0xffffff, emissiveIntensity: 0.35, roughness: 1, envMapIntensity: 0.5 }));
  const pane = put(glass, M.glass); pane.renderOrder = 5; pane.receiveShadow = false;

  // ---- aisles: items [x, y, z, yaw] and [rise, width, 0, 0] of every step between two rows
  const steps = { 2: { iA: [], iR: [] }, 3: { iA: [], iR: [] } }, hoops = { iA: [], iR: [] }, plates = { iA: [], iR: [] }, ramp = { p: [], n: [], t: [], c: [], i: [] };
  TIERS.forEach((T, ti) => { const rows = T.rows; for (let b = 0; b < blockCount(ti); b++) { const v = vomitoryAt(ti, b), start = ti === 0 && b === 0 ? TUNNEL.rows : 0;
    for (let i = start; i < rows.length - 1; i++) { const rise = rows[i + 1].y - rows[i].y, lanes = v && i >= v.r0 && i < v.rE ? [-1, 1].map(s => [s * (VOM.half + VOM.wall + VOM.lane / 2), VOM.lane]) : [[0, AISLE]], kind = rise > 0.4 ? 3 : 2, light = daylight(ti, i);
      for (const [l, w] of lanes) { const p = at(ti, b, l, rows[i].d), yaw = Math.atan2(-p.nx, -p.nz); steps[kind].iA.push(p.x, rows[i].y, p.z, yaw); steps[kind].iR.push(rise, w, light, 0);
        const q = (dl, d, y) => [p.x + p.nx * d - p.nz * dl, y, p.z + p.nz * d + p.nx * dl], y = rows[i].y, h = w / 2, nl = Math.hypot(rise, TREAD), up = TREAD / nl, fw = rise / nl, c = [p.x, y, p.z], k = ramp.p.length / 3;
        for (const [pt, n, uv] of [[q(-h, 0, y), 0, [0, 0]], [q(h, 0, y), 0, [1, 0]], [q(h, TREAD, y + rise), 0, [1, kind]], [q(-h, TREAD, y + rise), 0, [0, kind]], [q(-h, 0, y), -1, [0.1, 0.4]], [q(-h, TREAD, y + rise), -1, [0.1, 0.5]], [q(-h, TREAD, y), -1, [0.2, 0.4]], [q(h, 0, y), 1, [0.1, 0.4]], [q(h, TREAD, y), 1, [0.2, 0.4]], [q(h, TREAD, y + rise), 1, [0.1, 0.5]]]) { ramp.p.push(...pt); ramp.t.push(...uv); ramp.c.push(...c, light); n ? ramp.n.push(-p.nz * n, 0, p.nx * n) : ramp.n.push(-p.nx * fw, up, -p.nz * fw); }
        ramp.i.push(k, k + 1, k + 2, k, k + 2, k + 3, k + 4, k + 5, k + 6, k + 7, k + 8, k + 9); }
      if (i % 4 === 1 && i + 2 < rows.length && !(v && i + 2 >= v.r0 && i <= v.rE)) { const p = at(ti, b, 0.2, rows[i].d), e = at(ti, b, 0.2, rows[i].d + 2 * TREAD); hoops.iA.push(p.x, rows[i].y, p.z, Math.atan2(-p.nx, -p.nz)); hoops.iR.push(rise, 1, 1, 0); colliders.wall(p.x + p.nx * 0.12, p.z + p.nz * 0.12, e.x + e.nx * 0.12, e.z + e.nz * 0.12, rows[i].y, rows[i + 2].y + 0.95); }
      if (i > 0) { const j = i, side = v && j > v.r0 && j <= v.rE ? VOM.half + VOM.wall + VOM.lane : AISLE / 2, p = at(ti, b, side + 0.14, rows[j].d - 0.008), uv = text.row(j + 1); plates.iA.push(p.x, rows[j].y - 0.075, p.z, Math.atan2(-p.nx, -p.nz)); plates.iR.push(uv[0][0], uv[0][1], uv[2][0], uv[2][1]); }
    } } });
  const F4 = a => new Float32Array(a), kit = (o) => ({ iA: [4, F4(o.iA)], iR: [4, F4(o.iR)] });
  const stepM = patch(baked(M.concrete, 'steps'), 'bowl-steps', { vp: 'attribute vec4 iA, iR;', v: `P.x *= iR.y; P.y *= iR.x; vColor.rgb *= iR.z; ${PLACE}`, e: GLOW });
  const hoopM = patch(M.steel.clone(), 'bowl-hoop', { vp: 'attribute vec4 iA, iR;', v: `P.y += iR.x * (-P.z - .12) / ${TREAD}; ${PLACE}` });
  const plateM = patch(new THREE.MeshStandardMaterial({ map: text.map, emissiveMap: text.map, emissive: 0xffffff, emissiveIntensity: 0.12, roughness: 1 }), 'bowl-plate', { vp: 'attribute vec4 iA, iR;', v: `vMapUv = mix(iR.xy, iR.zw, uv); vEmissiveMapUv = vMapUv; ${PLACE}` });
  const near = [2, 3].map(k => new NearSet(group, stepModel(k), stepM, kit(steps[k]), { r1: STEP_RANGE, cap: 1400 }));
  near.push(new NearSet(group, hoopModel(), hoopM, kit(hoops), { r1: RAIL_RANGE, cap: 700 }), new NearSet(group, new THREE.PlaneGeometry(0.2, 0.1), plateM, kit(plates), { r1: SIGN_RANGE, cap: 300 }));
  { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(ramp.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(ramp.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(ramp.t, 2)); g.setAttribute('aC', new THREE.Float32BufferAttribute(ramp.c, 4)); g.setIndex(ramp.i); g.computeBoundingSphere();
    const map = canvasTexture(16, 64, (c, w, h) => { c.fillStyle = '#7f7e7a'; c.fillRect(0, 0, w, h); c.fillStyle = '#4e4d4b'; c.fillRect(0, h * 0.62, w, h * 0.38); c.fillStyle = '#d2943a'; c.fillRect(0, 0, w, h * 0.13); }, { repeat: [1, 1] });
    const m = new THREE.Mesh(g, patch(new THREE.MeshStandardMaterial({ map, roughness: 0.9, vertexColors: true }), 'bowl-ramp', { vp: 'attribute vec4 aC; uniform vec3 uP;', v: `vColor = vec4(vec3(aC.w), 1.); if (distance(aC.xyz, uP) < ${STEP_RANGE.toFixed(1)}) P = vec3(0., -50., 0.);`, uniforms: { uP } })); m.receiveShadow = true; m.matrixAutoUpdate = false; group.add(m); }

  // ---- seats
  const S = seatField(), iA = [4, S.pos], iB = [4, new Float32Array(S.n * 4)]; for (let k = 0; k < S.n; k++) { const f = daylight(S.tier[k], S.row[k]); for (let j = 0; j < 3; j++) iB[1][k * 4 + j] = S.col[k * 3 + j] * f; iB[1][k * 4 + 3] = S.stands[k] ? 2 : S.rank[k]; }
  const seatM = patch(Object.assign(M.seat.clone(), { vertexColors: true }), 'bowl-seat', { ...SEAT_VERT, uniforms: { uCrowd } });
  const light = new NearSet(group, seatModel(false), seatM, { iA, iB }, { r1: 0, wedges: 8, cap: ctx.quality === 'high' ? 3200 : 1700 }); const full = new NearSet(group, seatModel(true), seatM, { iA, iB }, { r1: 0, cap: 400 }); near.push(full, light);
  farSeats(group, S, M, uP, uMid);

  // people hide the seats they sit on: the fuller the house, the sooner the plain rows take over
  const follow = follower(uP, (x, y, z) => { const c = uCrowd.value; full.r1 = light.r0 = NEAR[0] + (NEAR[1] - NEAR[0]) * c; light.r1 = uMid.value = reach * (MID[0] + (MID[1] - MID[0]) * c); for (const s of near) s.fill(x, y, z); }), update = (dt, st) => { uCrowd.value = st.crowd; follow(st.playerPos, Math.round(st.crowd * 50)); };
  update(0, state); return { group, update };
}

/** Far seats: front, top and back of a row of seats as one strip per run; the colour of each seat comes from a texture. */
function farSeats(group, S, M, uP, uMid) {
  const W = 2048, H = FIRST[2] + T2.rows.length, px = new Uint8Array(W * H * 4), SECT = 6, sets = Array.from({ length: SECT }, () => ({ p: [], n: [], c: [], s: [], i: [] })), enc = v => Math.round(255 * Math.min(1, v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));
  for (let k = 0; k < W * H; k++) { px[k * 4] = enc(TEALS[0][0]); px[k * 4 + 1] = enc(TEALS[0][1]); px[k * 4 + 2] = enc(TEALS[0][2]); px[k * 4 + 3] = 255; }
  const prof = [[-0.1, 0.2, 0.3], [-0.055, 0.79, 0.86], [0.13, 0.845, 0.96], [0.27, 0.855, 1.05], [0.17, 0.38, 0.45]];             // [d, y, shade] from the seat line
  for (const r of S.runs) { const L = ringLength(r.d), v = FIRST[r.tier] + r.row, y = TIERS[r.tier].rows[r.row].y, light = daylight(r.tier, r.row);
    for (let k = 0; k < r.n; k++) { const s = r.s0 + k * SEAT_WIDTH, a = Math.floor(s / L * W), b = Math.ceil((s + SEAT_WIDTH) / L * W), j = (r.first + k) * 3, c = [enc(S.col[j]), enc(S.col[j + 1]), enc(S.col[j + 2])]; for (let q = a; q < b; q++) { const o = (v * W + (q % W)) * 4; px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; } }
    const n = r.corner ? Math.max(1, Math.ceil(r.n * SEAT_WIDTH / (FRONT.r + r.d) / 0.085)) : 1, mid = (r.s0 + r.n * SEAT_WIDTH / 2) / L, o = sets[Math.floor(mid * SECT) % SECT];
    for (let e = 0; e < prof.length - 1; e++) { const [d0, y0, f0] = prof[e], [d1, y1, f1] = prof[e + 1], l = Math.hypot(d1 - d0, y1 - y0), nd = -(y1 - y0) / l, ny = (d1 - d0) / l;
      for (let k = 0; k <= n; k++) { const s = r.s0 + r.n * SEAT_WIDTH * k / n, p = ring(r.d, s / L), at0 = o.p.length / 3;
        o.p.push(p.x + p.nx * d0, y + y0, p.z + p.nz * d0, p.x + p.nx * d1, y + y1, p.z + p.nz * d1); for (const f of [f0, f1]) { o.n.push(p.nx * nd, ny, p.nz * nd); o.c.push(f * light, f * light, f * light); o.s.push(s / L, (v + 0.5) / H, r.n * k / n, f === f0 ? y0 : y1); }
        if (k) o.i.push(at0 - 2, at0, at0 + 1, at0 - 2, at0 + 1, at0 - 1); } } }
  const map = new THREE.DataTexture(px, W, H); map.colorSpace = THREE.SRGBColorSpace; map.wrapS = THREE.RepeatWrapping; map.magFilter = THREE.NearestFilter; map.minFilter = THREE.LinearMipmapLinearFilter; map.generateMipmaps = true; map.anisotropy = 4; map.needsUpdate = true;
  const material = patch(Object.assign(M.seat.clone(), { vertexColors: true, roughness: 0.62 }), 'bowl-far', { vp: 'attribute vec4 aS; varying vec4 vS; varying vec3 vW;', v: 'vS = aS; vW = P;', fp: 'varying vec4 vS; varying vec3 vW; uniform vec3 uP; uniform float uMid; uniform sampler2D uSeats;', uniforms: { uP, uMid, uSeats: { value: map } },
    f: `if (distance(vW, uP) < uMid) discard;
    { float x = abs(fract(vS.z) - .5), px = fwidth(vS.z), top = vS.w > .792 ? .865 : .8, half_ = .445 - .1 * smoothstep(top - .1, top, vS.w) * smoothstep(top - .1, top, vS.w), out_ = smoothstep(half_ - px * .5, half_ + px * .5, x), fine = 1. - smoothstep(.12, .4, px);
      if (out_ > .5 && fine > .5) discard;                                                        // near enough to look through between two seats
      diffuseColor.rgb *= texture2D(uSeats, vS.xy).rgb * (1. - .3 * fine * smoothstep(.2, .44, x)) * mix(.84, 1. - .9 * out_, fine); }` });
  for (const o of sets) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(o.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(o.c, 3)); g.setAttribute('aS', new THREE.Float32BufferAttribute(o.s, 4)); g.setIndex(o.i); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, material); m.receiveShadow = true; m.matrixAutoUpdate = false; group.add(m); }
}

/** Steps between two rows, for a rise of 1 and a width of 1 (scaled by the instance): n - 1 blocks, amber nosings. +z faces the pitch. */
function stepModel(n) {
  const S = new Soup(24), F = { p: { x: 0, z: 0, nx: 0, nz: -1 }, put: (l, d, y) => [l, y, -d] }, o = { color: [0.92, 0.92, 0.92, 0] }, A = { color: [2.7, 1.25, 0.26, 0.06] }, g = TREAD / n, e = 0.05;
  for (let j = 1; j <= n; j++) { const d = g * j, y = j / n, last = j === n;
    if (!last) { face(S, F, [[-0.5, d, 0], [0.5, d, 0], [0.5, d, y], [-0.5, d, y]], { ...o, shade: [0.6, 0.6, 0.95, 0.95] }); face(S, F, [[-0.5, d + e, y], [0.5, d + e, y], [0.5, d + g, y], [-0.5, d + g, y]], { ...o, shade: [1, 1, 0.66, 0.66] });
      face(S, F, [[-0.5, d + g, 0], [-0.5, d, 0], [-0.5, d, y], [-0.5, d + g, y]], { ...o, shade: [0.6, 0.6, 0.9, 0.9] }); face(S, F, [[0.5, d, 0], [0.5, d + g, 0], [0.5, d + g, y], [0.5, d, y]], { ...o, shade: [0.6, 0.6, 0.9, 0.9] }); }
    const lift = last ? 0.012 : 0, f = d - (last ? 0.018 : 0.004); face(S, F, [[-0.5, f, y + lift], [0.5, f, y + lift], [0.5, d + e, y + lift], [-0.5, d + e, y + lift]], A); face(S, F, [[-0.5, f, y - 0.05], [0.5, f, y - 0.05], [0.5, f, y + lift], [-0.5, f, y + lift]], A); }   // the riser of a corner is hollow: stand clear of it
  for (let k = 0; k < S.n; k++) if (S.c[k * 4] > 1.5) S.t[k * 2] = S.t[k * 2 + 1] = 0.3; else S.t[k * 2] *= AISLE;             // amber paint: one point of the texture
  return S.geometry();
}
/** Handrail over two rows: a bent tube with a second bar, sheared to the rake by its shader. */
function hoopModel() {
  const M = new Model(), len = 2 * TREAD, path = [[-0.12, 0], [-0.12, 0.84], [-0.135, 0.9], [-0.19, 0.935], [-0.12 - len + 0.07, 0.935], [-0.12 - len + 0.015, 0.9], [-0.12 - len, 0.84], [-0.12 - len, 0]], N = 5;
  const run = (pts, r) => { let prev; pts.forEach(([z, y], k) => { const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), tz = (b[0] - a[0]) / l, ty = (b[1] - a[1]) / l, ringIds = []; for (let q = 0; q <= N; q++) { const w = q / N * 2 * Math.PI, c = Math.cos(w), s = Math.sin(w), n = [c, -s * tz, s * ty]; ringIds.push(M.add([n[0] * r, y + n[1] * r, z + n[2] * r], n, [1, 1, 1], [0, 0])); }
    if (prev) for (let q = 0; q < N; q++) M.quad(prev[q], ringIds[q], ringIds[q + 1], prev[q + 1]); prev = ringIds; }); };
  run(path, 0.021); run([[-0.12, 0.5], [-0.12 - len, 0.5]], 0.014);
  const g = M.geometry(), p = g.attributes.position, uv = new Float32Array(p.count * 2); for (let k = 0; k < p.count; k++) { uv[k * 2] = 0.31; uv[k * 2 + 1] = 0.1 * p.getY(k); } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.deleteAttribute('color'); g.deleteAttribute('aK'); return g;
}

/** One texture with all block numbers, row numbers and the exit sign. */
function signAtlas() {
  const COLS = 16, ROWS = 16, CW = 128, CH = 64, cells = []; const cell = k => { const c = k % COLS, r = Math.floor(k / COLS), e = 1.5, u0 = (c * CW + e) / (COLS * CW), u1 = ((c + 1) * CW - e) / (COLS * CW), v1 = 1 - (r * CH + e) / (ROWS * CH), v0 = 1 - ((r + 1) * CH - e) / (ROWS * CH); return [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]; };
  const base = [0, blockCount(0), blockCount(0) + blockCount(1)], rowBase = base[2] + blockCount(2), exit = rowBase + 30;
  const map = canvasTexture(COLS * CW, ROWS * CH, g => { g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#0c323c'; g.fillRect(0, 0, COLS * CW, ROWS * CH);
    const put = (k, bg, draw) => { const x = (k % COLS) * CW, y = Math.floor(k / COLS) * CH; g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, CW, CH); g.clip(); g.fillStyle = bg; g.fillRect(0, 0, CW, CH); draw(); g.restore(); };
    TIERS.forEach((T, ti) => { for (let b = 0; b < blockCount(ti); b++) put(base[ti] + b, '#06323f', () => { g.fillStyle = '#e09f3e'; g.beginPath(); g.moveTo(0, 60); g.lineTo(18, 50); g.lineTo(30, 56); g.lineTo(52, 44); g.lineTo(74, 57); g.lineTo(96, 48); g.lineTo(128, 60); g.lineTo(128, 64); g.lineTo(0, 64); g.fill(); g.fillStyle = '#f4f1e8'; g.font = 'bold 44px Arial, sans-serif'; g.fillText(String((ti + 1) * 100 + b + 1), 64, 27); }); });
    for (let r = 1; r <= 28; r++) put(rowBase + r - 1, '#e9e6dc', () => { g.fillStyle = '#10363f'; g.font = 'bold 50px Arial, sans-serif'; g.fillText(String(r), 50, 35); g.font = '26px "Microsoft YaHei", "Noto Sans SC", sans-serif'; g.fillText('排', 104, 38); });
    put(exit, '#0f6b52', () => { g.fillStyle = '#f2fff8'; g.font = 'bold 34px "Microsoft YaHei", "Noto Sans SC", sans-serif'; g.fillText('出口', 46, 34); g.beginPath(); g.moveTo(92, 14); g.lineTo(116, 32); g.lineTo(92, 50); g.fill(); }); });
  return { map, block: (ti, b) => cell(base[ti] + b), row: r => cell(rowBase + r - 1), exit: cell(exit) };
}
