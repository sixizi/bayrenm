// The workshop of the interior: a pen that draws merged geometry, a light baker, and materials that show baked light.
//
// How a room is lit: every vertex gets `light` (lamps, ambient, darkening in corners, all computed here once) and a weight
// for the daylight that falls in through openings. The materials are the shared ones of materials.js, cloned with a small
// patch: diffuse light = baked light, reflections = a small painted room, polished floors reflect the lamps of their own
// ceiling at the right place. No real light of the scene touches them: neither the sun nor a lamp can leak through a wall.
import * as THREE from '../../vendor/three/three.module.js';

export const LMAX = 4;                                       // baked light runs from 0 to LMAX, stored as its square root
export const WARM = [1, 0.86, 0.68], NEUTRAL = [1, 0.95, 0.87], COOL = [0.88, 0.95, 1];
const lin = (() => { const c = new THREE.Color(), seen = new Map(); return hex => { let v = seen.get(hex); if (!v) { c.set(hex); seen.set(hex, v = [c.r, c.g, c.b]); } return v; }; })();
// Math.hypot is an order of magnitude slower than this.
const hyp = (a, b, c = 0) => Math.sqrt(a * a + b * b + c * c), len3 = a => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
const enc = v => v <= 0 ? 0 : v >= LMAX ? 255 : Math.sqrt(v / LMAX) * 255 + 0.5 | 0;

class Buf {
  constructor(T, n = 1024) { this.a = new T(n); this.n = 0; }
  need(k) { if (this.n + k > this.a.length) { const b = new this.a.constructor(Math.max(this.a.length * 2, this.n + k)); b.set(this.a); this.a = b; } }
  add(...v) { this.need(v.length); for (const x of v) this.a[this.n++] = x; }
  done() { return this.a.subarray(0, this.n); }
}
export class Bucket {
  constructor() { this.pos = new Buf(Float32Array); this.nor = new Buf(Float32Array); this.uv = new Buf(Float32Array); this.tint = new Buf(Uint8Array); this.emit = new Buf(Float32Array); this.idx = new Buf(Uint32Array); this.light = null; this.n = 0; }
}
const IDENT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
const mul = (a, b) => { const r = new Array(12); for (let i = 0; i < 3; i++) { for (let j = 0; j < 4; j++) r[i * 4 + j] = a[i * 4] * b[j] + a[i * 4 + 1] * b[4 + j] + a[i * 4 + 2] * b[8 + j]; r[i * 4 + 3] += a[i * 4 + 3]; } return r; };
const cuts = (a, b, seg, extra = []) => {                     // even steps between all the given edges
  const e = [a, ...extra.filter(v => v > a + 1e-4 && v < b - 1e-4).sort((p, q) => p - q), b], out = [a];
  for (let i = 1; i < e.length; i++) { const l = e[i] - e[i - 1]; if (l < 1e-4) continue; const n = Math.max(1, Math.round(l / seg)); for (let k = 1; k <= n; k++) out.push(e[i - 1] + l * k / n); } return out;
};

// Faces of a bevelled box over (corner, axis) pairs, each turned so that it is seen from outside.
const BEVEL = (() => {
  const S = k => [k & 1 ? 1 : -1, k & 2 ? 1 : -1, k & 4 ? 1 : -1], P = ([k, a]) => S(k).map((s, i) => s * (i === a ? 1 : 0.8)), out = [], add = f => { const [a, b, c] = f.map(P), u = b.map((v, i) => v - a[i]), v = c.map((q, i) => q - a[i]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; out.push(n[0] * a[0] + n[1] * a[1] + n[2] * a[2] > 0 ? f : f.slice().reverse()); };
  for (let a = 0; a < 3; a++) { const b = 1 << (a + 1) % 3, c = 1 << (a + 2) % 3; for (const s of [0, 1 << a]) add([[s, a], [s | b, a], [s | b | c, a], [s | c, a]]); }
  for (let a = 0; a < 3; a++) { const b = (a + 1) % 3, c = (a + 2) % 3; for (const s of [0, 1 << b, 1 << c, 1 << b | 1 << c]) add([[s, b], [s | 1 << a, b], [s | 1 << a, c], [s, c]]); }
  for (let k = 0; k < 8; k++) add([[k, 0], [k, 1], [k, 2]]); return out;
})();
/** Draws into buckets, one per material. Local frames nest with at(). x right, y up, z towards the viewer. */
export class Pen {
  constructor(kit, { far = false } = {}) { this.kit = kit; this.far = far; this.buckets = new Map(); this.m = IDENT; this.lamps = []; this.skies = []; this.solids = []; this.shine = []; this.use('paint'); }
  use(name, tint = 0xffffff, rough = 1, emit = 0) {
    if (this.far && !FAR_KEEP.has(name)) { if (FAR_SKIP.has(name)) { this.b = new Bucket(); return this; } const a = lin(FAR_TINT[name] || 0xffffff), t = lin(tint); this.setTint([a[0] * t[0], a[1] * t[1], a[2] * t[2]], 1); name = 'paint'; }
    else this.setTint(lin(tint), rough);
    this.k = UVK[name] || 1; this.e = emit; if (!this.buckets.has(name)) this.buckets.set(name, new Bucket()); this.b = this.buckets.get(name); return this;
  }
  setTint(t, rough) { this.t = [Math.sqrt(t[0]) * 255 | 0, Math.sqrt(t[1]) * 255 | 0, Math.sqrt(t[2]) * 255 | 0, Math.min(255, rough * 255) | 0]; }
  at(x, y, z, yaw, fn, pitch = 0, roll = 0) {
    const old = this.m, c = Math.cos(yaw || 0), s = Math.sin(yaw || 0); let m = mul(old, [c, 0, s, x, 0, 1, 0, y, -s, 0, c, z]);
    if (pitch) { const a = Math.cos(pitch), b = Math.sin(pitch); m = mul(m, [1, 0, 0, 0, 0, a, -b, 0, 0, b, a, 0]); }
    if (roll) { const a = Math.cos(roll), b = Math.sin(roll); m = mul(m, [a, -b, 0, 0, b, a, 0, 0, 0, 0, 1, 0]); }
    this.m = m; fn(this); this.m = old; return this;
  }
  pt(x, y, z) { const m = this.m; return [m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11]]; }
  dir(x, y, z) { const m = this.m; return [m[0] * x + m[1] * y + m[2] * z, m[4] * x + m[5] * y + m[6] * z, m[8] * x + m[9] * y + m[10] * z]; }
  v(x, y, z, nx, ny, nz, u, w) {
    const b = this.b, m = this.m, p = b.pos, n = b.nor, t = b.tint; p.need(3); n.need(3); b.uv.need(2); t.need(4); b.emit.need(1);
    p.a[p.n++] = m[0] * x + m[1] * y + m[2] * z + m[3]; p.a[p.n++] = m[4] * x + m[5] * y + m[6] * z + m[7]; p.a[p.n++] = m[8] * x + m[9] * y + m[10] * z + m[11];
    n.a[n.n++] = m[0] * nx + m[1] * ny + m[2] * nz; n.a[n.n++] = m[4] * nx + m[5] * ny + m[6] * nz; n.a[n.n++] = m[8] * nx + m[9] * ny + m[10] * nz;
    b.uv.a[b.uv.n++] = u * this.k; b.uv.a[b.uv.n++] = w * this.k; t.a[t.n++] = this.t[0]; t.a[t.n++] = this.t[1]; t.a[t.n++] = this.t[2]; t.a[t.n++] = this.t[3]; b.emit.a[b.emit.n++] = this.e; return b.n++;
  }
  tri(a, b, c) { const i = this.b.idx; i.need(3); i.a[i.n++] = a; i.a[i.n++] = b; i.a[i.n++] = c; }
  quadI(a, b, c, d) { const i = this.b.idx; i.need(6); const q = i.a; q[i.n++] = a; q[i.n++] = b; q[i.n++] = c; q[i.n++] = a; q[i.n++] = c; q[i.n++] = d; }

  /** Parallelogram o + u a + v b, facing a x b, in nu x nv pieces. uv in metres unless `uv` = [u0, v0, u1, v1]. */
  grid(o, a, b, nu = 1, nv = 1, uv) {
    const la = len3(a), lb = len3(b), nx = (a[1] * b[2] - a[2] * b[1]) / (la * lb), ny = (a[2] * b[0] - a[0] * b[2]) / (la * lb), nz = (a[0] * b[1] - a[1] * b[0]) / (la * lb);
    const ou = (o[0] * a[0] + o[1] * a[1] + o[2] * a[2]) / la, ov = (o[0] * b[0] + o[1] * b[1] + o[2] * b[2]) / lb, i0 = this.b.n;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv; this.v(o[0] + a[0] * u + b[0] * v, o[1] + a[1] * u + b[1] * v, o[2] + a[2] * u + b[2] * v, nx, ny, nz, uv ? uv[0] + (uv[2] - uv[0]) * u : ou + la * u, uv ? uv[1] + (uv[3] - uv[1]) * v : ov + lb * v); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = i0 + j * (nu + 1) + i; this.quadI(k, k + 1, k + nu + 2, k + nu + 1); } return this;
  }
  /** Lattice of a flat face with rectangular holes. f(u, v) -> point, n = normal. */
  lattice(us, vs, holes, f, n, uvf) {
    const i0 = this.b.n, w = us.length; for (const v of vs) for (const u of us) { const p = f(u, v), t = uvf(u, v); this.v(p[0], p[1], p[2], n[0], n[1], n[2], t[0], t[1]); }
    for (let j = 0; j + 1 < vs.length; j++) for (let i = 0; i + 1 < w; i++) { const cu = (us[i] + us[i + 1]) / 2, cv = (vs[j] + vs[j + 1]) / 2; if (holes.some(h => cu > h[0] && cu < h[1] && cv > h[2] && cv < h[3])) continue; const k = i0 + j * w + i; this.quadI(k, k + 1, k + w + 1, k + w); }
    return this;
  }
  /** Upright wall from (x0,z0) to (x1,z1), facing left of the way when seen from above (along +x it faces +z). Holes: [u0, u1, y0, y1], u along the way. */
  wall(x0, z0, x1, z1, y0, y1, { holes = [], seg = 0.5, solid = true } = {}) {
    const L = hyp(x1 - x0, z1 - z0), dx = (x1 - x0) / L, dz = (z1 - z0) / L, o = x0 * dx + z0 * dz; seg *= this.far ? 6 : 1;
    this.lattice(cuts(0, L, seg, holes.flatMap(h => [h[0], h[1]])), cuts(y0, y1, seg, holes.flatMap(h => [h[2], h[3]])), holes, (u, v) => [x0 + dx * u, v, z0 + dz * u], [-dz, 0, dx], (u, v) => [o + u, v]);
    if (solid) { let u = 0; for (const h of holes.filter(h => h[2] < y0 + 0.5 && y0 < 0.5).sort((a, b) => a[0] - b[0])) { if (h[0] > u + 1e-3) this.solidWall(x0 + dx * u, z0 + dz * u, x0 + dx * h[0], z0 + dz * h[0], y0, y1); u = h[1]; } if (u < L - 1e-3) this.solidWall(x0 + dx * u, z0 + dz * u, x1, z1, y0, y1); }
    return this;
  }
  /** Level face: floor (up) or ceiling (down). Holes: [x0, x1, z0, z1]. */
  slab(x0, x1, z0, z1, y, up = true, { seg = 0.3, holes = [] } = {}) {
    seg *= this.far ? 8 : 1; const xs = cuts(x0, x1, seg, holes.flatMap(h => [h[0], h[1]])), zs = cuts(z0, z1, seg, holes.flatMap(h => [h[2], h[3]])); if (up) zs.reverse();
    return this.lattice(xs, zs, holes, (x, z) => [x, y, z], [0, up ? 1 : -1, 0], (x, z) => [x, z]);
  }
  /** Box standing on y, centred on x and z. skip: faces left out, of 'xXyYzZ' (lower case = negative side). */
  box(w, h, d, x = 0, y = 0, z = 0, { skip = 'y', seg = 0.8 } = {}) {
    const X = w / 2, Z = d / 2, s = v => Math.max(1, Math.round(v / seg / (this.far ? 6 : 1))), f = (k, o, a, b, nu, nv) => { if (!skip.includes(k)) this.grid(o, a, b, nu, nv); };
    f('Z', [x - X, y, z + Z], [w, 0, 0], [0, h, 0], s(w), s(h)); f('z', [x + X, y, z - Z], [-w, 0, 0], [0, h, 0], s(w), s(h)); f('X', [x + X, y, z + Z], [0, 0, -d], [0, h, 0], s(d), s(h)); f('x', [x - X, y, z - Z], [0, 0, d], [0, h, 0], s(d), s(h));
    f('Y', [x - X, y + h, z + Z], [w, 0, 0], [0, 0, -d], s(w), s(d)); f('y', [x - X, y, z - Z], [w, 0, 0], [0, 0, d], s(w), s(d)); return this;
  }
  /** Box with soft edges: 24 vertices, 44 triangles; the bevel is shaded round. */
  cbox(w, h, d, x = 0, y = 0, z = 0, r = 0.01) {
    if (this.far) return this.box(w, h, d, x, y, z); r = Math.min(r, w * 0.49, h * 0.49, d * 0.49); const X = w / 2, Y = h / 2, Z = d / 2, cy = y + Y, id = [];
    for (let k = 0; k < 8; k++) { const sx = k & 1 ? 1 : -1, sy = k & 2 ? 1 : -1, sz = k & 4 ? 1 : -1;
      const a = [x + sx * X, cy + sy * (Y - r), z + sz * (Z - r)], b = [x + sx * (X - r), cy + sy * Y, z + sz * (Z - r)], c = [x + sx * (X - r), cy + sy * (Y - r), z + sz * Z];
      id.push([this.v(...a, sx, 0, 0, a[2], a[1]), this.v(...b, 0, sy, 0, b[0], b[2]), this.v(...c, 0, 0, sz, c[0], c[1])]); }
    for (const f of BEVEL) f.length === 3 ? this.tri(id[f[0][0]][f[0][1]], id[f[1][0]][f[1][1]], id[f[2][0]][f[2][1]]) : this.quadI(...f.map(q => id[q[0]][q[1]])); return this;
  }
  /** Any three.js geometry, moved to (x, y, z). */
  geo(g, x = 0, y = 0, z = 0, us = 1) { const p = g.attributes.position, n = g.attributes.normal, t = g.attributes.uv, i0 = this.b.n; for (let i = 0; i < p.count; i++) this.v(p.getX(i) + x, p.getY(i) + y, p.getZ(i) + z, n.getX(i), n.getY(i), n.getZ(i), t ? t.getX(i) * us : 0, t ? t.getY(i) * us : 0);
    if (g.index) for (let i = 0; i < g.index.count; i += 3) this.tri(i0 + g.index.getX(i), i0 + g.index.getX(i + 1), i0 + g.index.getX(i + 2)); else for (let i = 0; i < p.count; i += 3) this.tri(i0 + i, i0 + i + 1, i0 + i + 2); return this; }
  /** Cushion: a box with a large round edge of radius r in n steps; 6 (2n + 2)^2 vertices. */
  pillow(w, h, d, x = 0, y = 0, z = 0, r = 0.05, n = 2) {
    if (this.far) return this.box(w, h, d, x, y, z); r = Math.min(r, w / 2.01, h / 2.01, d / 2.01); const H = [w / 2 - r, h / 2 - r, d / 2 - r], O = [x, y + h / 2, z], m = 2 * n + 2, T = []; for (let i = 0; i < m; i++) T.push(i <= n ? [-1, Math.tan((i / n - 1) * Math.PI / 4)] : [1, Math.tan((i - n - 1) / n * Math.PI / 4)]);
    const P = [0, 0, 0], N = [0, 0, 0]; for (let a = 0; a < 3; a++) for (const s of [-1, 1]) { const b = (a + 1) % 3, c = (a + 2) % 3, i0 = this.b.n;
      for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const u = T[i], v = T[j], l = 1 / Math.sqrt(1 + u[1] * u[1] + v[1] * v[1]); N[a] = s * l; N[b] = u[1] * l; N[c] = v[1] * l; P[a] = s * H[a] + r * N[a]; P[b] = u[0] * H[b] + r * N[b]; P[c] = v[0] * H[c] + r * N[c]; this.v(O[0] + P[0], O[1] + P[1], O[2] + P[2], N[0], N[1], N[2], a === 1 ? P[0] : a ? P[0] : P[2], a === 1 ? P[2] : P[1]); }
      for (let j = 0; j + 1 < m; j++) for (let i = 0; i + 1 < m; i++) { const k = i0 + j * m + i; s > 0 ? this.quadI(k, k + 1, k + m + 1, k + m) : this.quadI(k, k + m, k + m + 1, k + 1); } }
    return this;
  }
  /** Turned shape: profile [[r, y], ...] from below to above, seen from outside. */
  lathe(prof, n = 16, x = 0, y = 0, z = 0, smooth = true, a0 = 0, a1 = Math.PI * 2) {
    if (this.far) n = Math.min(n, 6); let len = 0;
    for (let k = 0; k + 1 < prof.length; k++) { const [r0, y0] = prof[k], [r1, y1] = prof[k + 1], l = hyp(r1 - r0, y1 - y0) || 1, N = [(y1 - y0) / l, (r0 - r1) / l]; if (l < 1e-6) continue; let na = N, nb = N;
      if (smooth) { const nn = (i) => { const [p, q] = [prof[i], prof[i + 1]]; if (!p || !q) return null; const L = hyp(q[0] - p[0], q[1] - p[1]) || 1; return [(q[1] - p[1]) / L, (p[0] - q[0]) / L]; }, mix = m => { if (!m || m[0] * N[0] + m[1] * N[1] < 0.5) return N; const a = [N[0] + m[0], N[1] + m[1]], L = Math.sqrt(a[0] * a[0] + a[1] * a[1]); return [a[0] / L, a[1] / L]; }; na = mix(nn(k - 1)); nb = mix(nn(k + 1)); }
      const i0 = this.b.n; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n, s = Math.sin(a), c = Math.cos(a), u = a * Math.max(r0, r1); this.v(x + s * r0, y + y0, z + c * r0, s * na[0], na[1], c * na[0], u, len); this.v(x + s * r1, y + y1, z + c * r1, s * nb[0], nb[1], c * nb[0], u, len + l); }
      for (let i = 0; i < n; i++) { const q = i0 + i * 2; if (r0 > 1e-5) { if (r1 > 1e-5) this.quadI(q, q + 2, q + 3, q + 1); else this.tri(q, q + 2, q + 1); } else this.tri(q, q + 3, q + 1); } len += l; } return this;
  }
  cyl(r0, r1, h, n = 12, x = 0, y = 0, z = 0, caps = 'tb') { const p = []; if (caps.includes('b')) p.push([0, 0]); p.push([r0, 0], [r1, h]); if (caps.includes('t')) p.push([0, h]); return this.lathe(p, n, x, y, z); }
  /** Pipe along a polyline. */
  tube(pts, r, n = 6, caps = true) {
    if (this.far) return this; const N = pts.length; let up = [0, 1, 0], rings = [], len = 0; const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], unit = a => { const l = len3(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    for (let i = 0; i < N; i++) { const a = i ? unit(sub(pts[i], pts[i - 1])) : null, b = i < N - 1 ? unit(sub(pts[i + 1], pts[i])) : null, t = unit(a && b ? [a[0] + b[0], a[1] + b[1], a[2] + b[2]] : a || b), k = a && b ? Math.min(2.5, 1 / Math.max(0.2, a[0] * t[0] + a[1] * t[1] + a[2] * t[2])) : 1; if (i) len += len3(sub(pts[i], pts[i - 1]));
      if (Math.abs(up[0] * t[0] + up[1] * t[1] + up[2] * t[2]) > 0.95) up = Math.abs(t[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0]; const s = unit(cross(t, up)), w = cross(s, t); up = w; rings.push(this.b.n);
      for (let j = 0; j <= n; j++) { const q = j / n * Math.PI * 2, c = Math.cos(q), e = Math.sin(q), nx = s[0] * c + w[0] * e, ny = s[1] * c + w[1] * e, nz = s[2] * c + w[2] * e; this.v(pts[i][0] + nx * r * k, pts[i][1] + ny * r * k, pts[i][2] + nz * r * k, nx, ny, nz, q * r, len); } }
    for (let i = 0; i + 1 < N; i++) for (let j = 0; j < n; j++) this.quadI(rings[i] + j, rings[i + 1] + j, rings[i + 1] + j + 1, rings[i] + j + 1);
    if (caps) for (const [i, s] of [[0, -1], [N - 1, 1]]) { const t = unit(sub(pts[i ? i : 1], pts[i ? i - 1 : 0])), c = this.v(...pts[i], t[0] * s, t[1] * s, t[2] * s, 0, 0); for (let j = 0; j < n; j++) s > 0 ? this.tri(c, rings[i] + j + 1, rings[i] + j) : this.tri(c, rings[i] + j, rings[i] + j + 1); } return this;
  }
  /** Flat outline [[x, y], ...] (counter-clockwise) with thickness d, from z to z + d. */
  prism(poly, d, z = 0, back = false) {
    const tris = THREE.ShapeUtils.triangulateShape(poly.map(p => new THREE.Vector2(p[0], p[1])), []); let i0 = this.b.n; for (const p of poly) this.v(p[0], p[1], z + d, 0, 0, 1, p[0], p[1]); for (const t of tris) this.tri(i0 + t[0], i0 + t[1], i0 + t[2]);
    if (back) { i0 = this.b.n; for (const p of poly) this.v(p[0], p[1], z, 0, 0, -1, p[0], p[1]); for (const t of tris) this.tri(i0 + t[0], i0 + t[2], i0 + t[1]); }
    for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; if (hyp(b[0] - a[0], b[1] - a[1]) > 1e-5) this.grid([a[0], a[1], z + d], [0, 0, -d], [b[0] - a[0], b[1] - a[1], 0]); } return this;
  }
  /** Part of a ring, level (up / down) or upright (seen from inside or outside). Angle a: 0 = -z, growing towards +x. */
  disc(cx, cz, r0, r1, a0, a1, y, up = true, seg = 0.35) { const na = Math.max(2, Math.ceil((a1 - a0) * r1 / seg)), nr = Math.max(1, Math.ceil((r1 - r0) / seg)), i0 = this.b.n;
    for (let j = 0; j <= nr; j++) for (let i = 0; i <= na; i++) { const a = a0 + (a1 - a0) * i / na, r = r0 + (r1 - r0) * j / nr, x = cx + Math.sin(a) * r, z = cz - Math.cos(a) * r; this.v(x, y, z, 0, up ? 1 : -1, 0, x, z); }
    for (let j = 0; j < nr; j++) for (let i = 0; i < na; i++) { const k = i0 + j * (na + 1) + i; up ? this.quadI(k, k + 1, k + na + 2, k + na + 1) : this.quadI(k, k + na + 1, k + na + 2, k + 1); } return this; }
  arc(cx, cz, r, a0, a1, y0, y1, inward = true, seg = 0.35, solid = false) { const na = Math.max(2, Math.ceil((a1 - a0) * r / seg)), nv = Math.max(1, Math.round((y1 - y0) / 0.5)), i0 = this.b.n, s = inward ? -1 : 1;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= na; i++) { const a = a0 + (a1 - a0) * i / na, y = y0 + (y1 - y0) * j / nv; this.v(cx + Math.sin(a) * r, y, cz - Math.cos(a) * r, Math.sin(a) * s, 0, -Math.cos(a) * s, a * r, y); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < na; i++) { const k = i0 + j * (na + 1) + i; inward ? this.quadI(k, k + 1, k + na + 2, k + na + 1) : this.quadI(k, k + na + 1, k + na + 2, k + 1); }
    if (solid) for (let i = 0; i < na; i++) { const a = a0 + (a1 - a0) * i / na, b = a0 + (a1 - a0) * (i + 1) / na; this.solidWall(cx + Math.sin(a) * r, cz - Math.cos(a) * r, cx + Math.sin(b) * r, cz - Math.cos(b) * r, y0, y1); } return this; }

  /** Picture from the atlas, centred, facing +z of the frame. glow > 0: a lit sign or screen. decal: cut out, on a surface. */
  pic(r, w, h, x = 0, y = 0, z = 0, { glow = 0, decal = false, tint = 0xffffff, nu = 1, nv = 1 } = {}) { if (this.far && !glow) return this; this.use(decal ? 'decal' : 'atlas', tint, 1, glow); return this.grid([x - w / 2, y - h / 2, z], [w, 0, 0], [0, h, 0], nu, nv, r); }
  /** Picture lying on the floor, top edge towards -z of the frame. */
  mark(r, w, d, x, z, y = 0.006, tint = 0xffffff) { if (this.far) return this; this.use('decal', tint); return this.grid([x - w / 2, y, z + d / 2], [w, 0, 0], [0, 0, -d], Math.ceil(w), Math.ceil(d), r); }
  /** Soft contact shadow on the floor below a thing of size w x d. */
  shade(w, d, x = 0, z = 0, a = 0.55, soft = 0.18, y = 0.004) {
    if (this.far) return this; this.use('shadow'); const xs = [-w / 2 - soft, -w / 2 + soft * 0.4, w / 2 - soft * 0.4, w / 2 + soft], zs = [d / 2 + soft, d / 2 - soft * 0.4, -d / 2 + soft * 0.4, -d / 2 - soft], i0 = this.b.n;
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { this.t[3] = i % 3 && j % 3 ? a * 255 | 0 : 0; this.v(x + xs[i], y, z + zs[j], 0, 1, 0, 0, 0); }
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { const k = i0 + j * 4 + i; (i === 0 && j === 0) || (i === 2 && j === 2) ? (this.tri(k, k + 1, k + 5), this.tri(k, k + 5, k + 4)) : (this.tri(k, k + 1, k + 4), this.tri(k + 1, k + 5, k + 4)); } return this;
  }

  /** A lamp: glowing face (w along x, d along z, looking down) and its light. I = light at 1 m. pow: beam, 1 = wide, 6 = spot. */
  lamp(x, y, z, { w = 0.6, d = 0.6, I = 6, col = NEUTRAL, pow = 1, emit = 2.6, face = true, reach = 9, dir = [0, -1, 0], shine = 1 } = {}) {
    const p = this.pt(x, y, z), n = this.dir(...dir), long = Math.max(w, d) > 1.4, half = long ? this.dir(w > d ? w / 2 : 0, 0, w > d ? 0 : d / 2) : [0, 0, 0];
    this.lamps.push({ p, n, half: long ? half : null, I, col, pow, reach, s2: long ? 0.12 : 0.05 + w * d * 0.3 }); if (shine) { const c = [[-w, -d], [w, -d], [w, d], [-w, d]].map(q => { const a = this.pt(x + q[0] / 2, y, z + q[1] / 2); return [a[0], a[2]]; }); this.shine.push({ c, a: shine }); }
    if (face) { const c = col.map(v => v / Math.max(...col)); this.use('glow', 0xffffff, 1, emit); this.setTint(c, 1); this.grid([x - w / 2, y, z - d / 2], [w, 0, 0], [0, 0, d], Math.ceil(w / 2), Math.ceil(d / 2)); } return this;
  }
  /** Round downlight with a trim ring. */
  spot(x, y, z, o = {}) { const r = o.r || 0.07; if (!this.far) { this.use('paint', 0xf0eee8, 0.4).lathe([[r * 1.25, 0], [r * 1.35, -0.012], [r, -0.012], [r * 0.9, 0.03]].reverse(), 10, x, y, z); this.use('glow', 0xffffff, 1, o.emit || 3.4); this.setTint(o.col || WARM, 1); this.disc(x, z, 0, r * 0.95, 0, Math.PI * 2, y - 0.004, false, 0.12); }
    return this.lamp(x, y - 0.02, z, { w: 0.18, d: 0.18, I: 5, pow: 3, col: WARM, ...o, face: false }); }
  /** Opening through which the sky (or the lit bowl) shines: centre, size, and the way the light goes. */
  sky(x, y, z, w, h, dir, I = 1) { this.skies.push({ p: this.pt(x, y, z), n: this.dir(...dir), a: w * h, I }); return this; }

  solidWall(x0, z0, x1, z1, y0, y1) { if (this.far) return this; const a = this.pt(x0, y0, z0), b = this.pt(x1, y1, z1); this.solids.push({ k: 'wall', a: [a[0], a[2]], b: [b[0], b[2]], y0: a[1], y1: b[1] }); return this; }
  /** Furniture as an obstacle: size, centre. */
  solid(w, d, h, x = 0, z = 0, y = 0) { if (this.far) return this; const c = [[-w, -d], [w, -d], [w, d], [-w, d]].map(q => { const a = this.pt(x + q[0] / 2, y, z + q[1] / 2); return [a[0], a[2]]; }), y0 = this.pt(0, y, 0)[1]; this.solids.push({ k: 'block', poly: c, y0, y1: y0 + h }); return this; }
  /** Walkable slope along x, from height y0 at x0 to y1 at x1 (x0 < x1). Frames must not be turned. */
  slope(x0, x1, z0, z1, y0, y1) { const a = this.pt(x0, y0, z0), b = this.pt(x1, y1, z1); this.solids.push({ k: 'ramp', a, b }); return this; }
  ground(x0, x1, z0, z1, y = 0) { if (this.far) return this; this.solids.push({ k: 'floor', poly: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(q => { const a = this.pt(q[0], y, q[1]); return [a[0], a[2]]; }), y: this.pt(0, y, 0)[1] }); return this; }
}
const UVK = { tile: 1.5, steel: 2.5 };                                    // finer pattern than the shared material has
// How the simple far version of a ring level translates materials.
const FAR_KEEP = new Set(['glow', 'atlas', 'paint']), FAR_SKIP = new Set(['decal', 'shadow', 'glass', 'chrome']);
const FAR_TINT = { concrete: 0x9b9a95, concreteWall: 0xa8a6a0, floor: 0x6f7376, tile: 0xd9dcdc, rubber: 0x23282b, carpet: 0x1d4450, plaster: 0xe6e3dc, wood: 0x8a5f39, leather: 0x1c2326, steel: 0x8b8f92, steelDark: 0x2b3034, steelPainted: 0xdadcdb, bronze: 0x7a5530, floorWood: 0x8a5f39 };

/** Hand the recorded obstacles to the visitor's world; map(x, z) -> [x, z] bends them along a ring. */
export function placeSolids(list, colliders, dy = 0, map = null) {
  const m = map || ((x, z) => [x, z]), line = (a, b, y0, y1) => { const n = map ? Math.max(1, Math.ceil(hyp(a[0] - b[0], a[1] - b[1]) / 2)) : 1; let p = m(a[0], a[1]); for (let i = 1; i <= n; i++) { const q = m(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n); colliders.wall(p[0], p[1], q[0], q[1], y0, y1); p = q; } };
  for (const s of list) {
    if (s.k === 'wall') line(s.a, s.b, s.y0 + dy, s.y1 + dy);
    else if (s.k === 'ramp') colliders.ramp(s.a[0], s.b[0], Math.min(s.a[2], s.b[2]), Math.max(s.a[2], s.b[2]), s.a[1] + dy, s.b[1] + dy, 'x');
    else if (s.k === 'floor') { let poly = s.poly; if (map) { poly = []; s.poly.forEach((a, i) => { const b = s.poly[(i + 1) % s.poly.length], n = Math.max(1, Math.ceil(hyp(a[0] - b[0], a[1] - b[1]) / 2)); for (let k = 0; k < n; k++) poly.push(m(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n)); }); } colliders.floor(poly, s.y + dy); }
    else { colliders.floor(s.poly.map(q => m(q[0], q[1])), s.y1 + dy); s.poly.forEach((a, i) => line(a, s.poly[(i + 1) % s.poly.length], s.y0 + dy, s.y1 + dy)); }
  }
}

// ---- light -------------------------------------------------------------------------------------------------------------
/** Bake lamps, ambient light and occlusion into the pen's vertices. `period`: the part repeats along x with this length. */
export const clock = { bake: 0, cells: 0, mesh: 0 };
export function bake(p, o) { const t = performance.now(); bakeInto(p, o); clock.bake += performance.now() - t; return p; }
function bakeInto(p, { cell = 0.16, period = 0, ambient = 0.36, tone = [1, 0.95, 0.88], occlusion = 1, bounce = 0.25 } = {}) {
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9; const lit = [...p.buckets].filter(([k]) => k !== 'shadow' && !k.startsWith('ext:'));
  for (const [k, b] of lit) if (k !== 'glow') { const a = b.pos.a; for (let i = 0; i < b.pos.n; i += 3) { if (a[i] < x0) x0 = a[i]; if (a[i] > x1) x1 = a[i]; if (a[i + 1] < y0) y0 = a[i + 1]; if (a[i + 1] > y1) y1 = a[i + 1]; if (a[i + 2] < z0) z0 = a[i + 2]; if (a[i + 2] > z1) z1 = a[i + 2]; } }
  if (x0 > x1) return p; const pad = 2; if (period) { x0 = -period / 2; x1 = period / 2; } else { x0 -= pad * cell; x1 += pad * cell; } y0 -= pad * cell; y1 += pad * cell; z0 -= pad * cell; z1 += pad * cell;
  const nx = Math.max(1, Math.round((x1 - x0) / cell)), cx = (x1 - x0) / nx, ny = Math.ceil((y1 - y0) / cell), nz = Math.ceil((z1 - z0) / cell), N = nx * ny * nz, occ = new Float32Array(N), wrap = i => period ? ((i % nx) + nx) % nx : i;
  for (const [k, b] of lit) { if (k === 'glow' || k === 'decal' || k === 'glass') continue; const a = b.pos.a, id = b.idx.a;          // surfaces into cells, weighted by area
    const weight = (k === 'chrome' ? 0.5 : 1) / (cell * cell), ic = 1 / cell, icx = 1 / cx, near2 = cell * cell, put = (x, y, z, w) => { const X = wrap(Math.floor((x - x0) * icx)); if (X >= 0 && X < nx) occ[(Math.floor((y - y0) * ic) * nz + Math.floor((z - z0) * ic)) * nx + X] += w; };
    for (let t = 0, tn = b.idx.n; t < tn; t += 3) { const i = id[t] * 3, j = id[t + 1] * 3, l = id[t + 2] * 3, ax = a[i], ay = a[i + 1], az = a[i + 2], ux = a[j] - ax, uy = a[j + 1] - ay, uz = a[j + 2] - az, vx = a[l] - ax, vy = a[l + 1] - ay, vz = a[l + 2] - az;
      const p = uy * vz - uz * vy, q = uz * vx - ux * vz, r = ux * vy - uy * vx, ar = Math.sqrt(p * p + q * q + r * r) / 2 * weight, m2 = Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz);
      if (m2 <= near2) { if (ar > 1e-5) put(ax + (ux + vx) / 3, ay + (uy + vy) / 3, az + (uz + vz) / 3, ar); continue; }
      const n = Math.ceil(Math.sqrt(m2) * ic), w = ar / (n * n); for (let g = 0; g < n; g++) for (let h = 0; h < 2 * (n - g) - 1; h++) { const o = h & 1 ? 2 / 3 : 1 / 3, F = (g + o) / n, G = ((h >> 1) + o) / n; put(ax + ux * F + vx * G, ay + uy * F + vy * G, az + uz * F + vz * G, w); } } }
  for (let i = 0; i < N; i++) if (occ[i] > 1) occ[i] = 1;
  const KS = [1, 3, 8], WS = [0.2, 0.2, 0.18], vols = []; let src = occ;
  for (const k of KS) { let v = src; const w = 2 * k + 1, sums = new Float32Array(Math.max(nx, ny, nz) + w + 1);       // running sums, axis by axis
    for (const [n, st, m1, s1, m2, s2, per] of [[nx, 1, ny * nz, nx, 1, 0, period], [nz, nx, ny, nx * nz, nx, 1, 0], [ny, nx * nz, nz, nx, nx, 1, 0]]) { const o = new Float32Array(N);
      for (let a = 0; a < m1; a++) for (let b = 0; b < m2; b++) { const base = a * s1 + b * s2; let sum = 0;
        if (per) for (let i = -k; i < n + k; i++) sums[i + k + 1] = sum += v[base + ((i + n * 8) % n) * st]; else { for (let i = 0; i <= k; i++) sums[i] = 0; for (let i = 0, q = base; i < n; i++, q += st) sums[i + k + 1] = sum += v[q]; for (let i = n; i < n + k; i++) sums[i + k + 1] = sum; }
        for (let i = 0, q = base; i < n; i++, q += st) o[q] = sums[i + w] - sums[i]; } v = o; }
    vols.push(v); }
  const lamps = p.lamps, skies = p.skies, all = period ? lamps.flatMap(l => [l, { ...l, p: [l.p[0] - period, l.p[1], l.p[2]] }, { ...l, p: [l.p[0] + period, l.p[1], l.p[2]] }]) : lamps, skyAll = period ? skies.flatMap(l => [l, { ...l, p: [l.p[0] - period, l.p[1], l.p[2]] }, { ...l, p: [l.p[0] + period, l.p[1], l.p[2]] }]) : skies;
  const B = 4, bx = Math.floor(x0 / B) - 1, bz = Math.floor(z0 / B) - 1, bw = Math.floor(x1 / B) - bx + 2, bh = Math.floor(z1 / B) - bz + 2, bins = Array.from({ length: bw * bh }, () => []); for (let li = 0; li < all.length; li++) { const l = all[li], hx = l.half ? Math.abs(l.half[0]) : 0, hz = l.half ? Math.abs(l.half[2]) : 0; for (let i = Math.floor((l.p[0] - hx - l.reach) / B); i <= Math.floor((l.p[0] + hx + l.reach) / B); i++) for (let j = Math.floor((l.p[2] - hz - l.reach) / B); j <= Math.floor((l.p[2] + hz + l.reach) / B); j++) if (i >= bx && i < bx + bw && j >= bz && j < bz + bh) bins[(j - bz) * bw + i - bx].push(li * 18); }
  const none = [], W = 18, LA = new Float64Array(all.length * W), SA = new Float64Array(skyAll.length * 8); all.forEach((l, i) => { const h = l.half || [0, 0, 0]; LA.set([...l.p, ...h, h[0] * h[0] + h[1] * h[1] + h[2] * h[2], ...l.n, l.I, ...l.col, l.reach * l.reach, l.s2 || 0, l.pow, 0], i * W); }); skyAll.forEach((l, i) => SA.set([...l.p, ...l.n, l.a, l.I], i * 8));
  const ao = (x, y, z, a, b, c) => { let f = 1;
    for (let q = 0; q < 3; q++) { const k = KS[q], r = (k + 1.25) * cell, v = vols[q], norm = 1 / ((2 * k + 1) * (2 * k + 1)), gx = (x + a * r - x0) / cx - 0.5, gy = (y + b * r - y0) / cell - 0.5, gz = (z + c * r - z0) / cell - 0.5; let i = Math.floor(gx), j = Math.floor(gy), l = Math.floor(gz); const fx = gx - i, fy = gy - j, fz = gz - l; let i1 = i + 1;
      if (period) { i = wrap(i); i1 = wrap(i1); } else { if (i < 0 || i1 >= nx) { i = Math.min(nx - 1, Math.max(0, i)); i1 = Math.min(nx - 1, Math.max(0, i1)); } } const j0 = Math.min(ny - 1, Math.max(0, j)), j1 = Math.min(ny - 1, Math.max(0, j + 1)), l0 = Math.min(nz - 1, Math.max(0, l)), l1 = Math.min(nz - 1, Math.max(0, l + 1)), A = (j0 * nz + l0) * nx, C = (j0 * nz + l1) * nx, D = (j1 * nz + l0) * nx, E = (j1 * nz + l1) * nx;
      const s = ((v[A + i] * (1 - fx) + v[A + i1] * fx) * (1 - fz) + (v[C + i] * (1 - fx) + v[C + i1] * fx) * fz) * (1 - fy) + ((v[D + i] * (1 - fx) + v[D + i1] * fx) * (1 - fz) + (v[E + i] * (1 - fx) + v[E + i1] * fx) * fz) * fy; f *= 1 - WS[q] * occlusion * Math.min(2.4, s * norm); } return f; };
  for (const [k, b] of lit) { const out = b.light = new Uint8Array(b.n * 4), P = b.pos.a, M = b.nor.a, em = b.emit.a;
    for (let i = 0; i < b.n; i++) { if (em[i] > 0) { out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = enc(em[i]); continue; }
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], a = M[i * 3], n = M[i * 3 + 1], c = M[i * 3 + 2], o = p.far ? 0.8 : ao(x, y, z, a, n, c), amb = ambient * (n > 0 ? 0.88 + 0.12 * n : 0.88 - bounce * n) * o; let R = amb * tone[0], G = amb * tone[1], Bl = amb * tone[2], S = 0; const od = 0.35 + 0.65 * o;
      const near = bins[(Math.floor(z / B) - bz) * bw + Math.floor(x / B) - bx] || none; for (let q = 0; q < near.length; q++) { const l = near[q], hh = LA[l + 6]; let vx = LA[l] - x, vy = LA[l + 1] - y, vz = LA[l + 2] - z; if (hh) { const h0 = LA[l + 3], h1 = LA[l + 4], h2 = LA[l + 5], t = Math.max(-1, Math.min(1, -(vx * h0 + vy * h1 + vz * h2) / hh)); vx += h0 * t; vy += h1 * t; vz += h2 * t; }
        const d2 = vx * vx + vy * vy + vz * vz, r2 = LA[l + 14]; if (d2 > r2) continue; const dot = a * vx + n * vy + c * vz; if (dot < 0 && dot * dot > 0.0144 * d2) continue; const d = Math.sqrt(d2) + 1e-4, wp = (dot / d + 0.12) / 1.12; if (wp <= 0) continue; let cl = -(LA[l + 7] * vx + LA[l + 8] * vy + LA[l + 9] * vz) / d; const pw = LA[l + 16]; if (pw > 1) { if (cl <= 0) continue; cl = pw === 2 ? cl * cl : pw === 3 ? cl * cl * cl : Math.pow(cl, pw); } else cl = Math.max(0, (cl + 0.2) / 1.2);
        const e = LA[l + 10] * wp * cl * (1 - d2 / r2) * od / (hh ? (d + 0.3) * 1.6 : d2 + LA[l + 15]); R += e * LA[l + 11]; G += e * LA[l + 12]; Bl += e * LA[l + 13]; }
      for (let l = 0; l < SA.length; l += 8) { const vx = SA[l] - x, vy = SA[l + 1] - y, vz = SA[l + 2] - z, d2 = vx * vx + vy * vy + vz * vz, d = Math.sqrt(d2) + 1e-4, cl = -(SA[l + 3] * vx + SA[l + 4] * vy + SA[l + 5] * vz) / d; if (cl <= 0) continue; const cp = Math.max(0, ((a * vx + n * vy + c * vz) / d + 0.25) / 1.25); S += SA[l + 7] * cp * cl * SA[l + 6] / (Math.PI * d2 + SA[l + 6]) * od; }
      out[i * 4] = enc(R); out[i * 4 + 1] = enc(G); out[i * 4 + 2] = enc(Bl); out[i * 4 + 3] = enc(S); } }
  return p;
}

/** Same light everywhere: for small lit signs that need no baking. */
export function flat(p, level = 0.8) { for (const b of p.buckets.values()) { b.light = new Uint8Array(b.n * 4); for (let i = 0; i < b.n; i++) { const v = enc(b.emit.a[i] || level); b.light[i * 4] = b.light[i * 4 + 1] = b.light[i * 4 + 2] = v; } } return p; }

// ---- materials ---------------------------------------------------------------------------------------------------------
const VERT = `attribute vec4 light; attribute vec4 tint; uniform vec3 uSky; varying vec3 vLight; varying vec4 vTint; varying vec3 vWp;\n`;
const VMAIN = `vTint = vec4(tint.rgb * tint.rgb, tint.a); vLight = ${LMAX.toFixed(1)} * (light.rgb * light.rgb + light.a * light.a * uSky);\n`;
const FRAG = `varying vec3 vLight; varying vec4 vTint; varying vec3 vWp;\n#ifdef INSIDE_FLOOR\nuniform sampler2D uCeil; uniform vec3 uBox0; uniform vec3 uBox1; uniform vec3 uCeilCol; uniform vec3 uLampCol; uniform vec3 uWallCol; uniform float uTexel;\n#endif\n`;
const LIGHTS = `
  vec3 geometryPosition = - vViewPosition; vec3 geometryNormal = normal; vec3 geometryViewDir = normalize( vViewPosition ); vec3 geometryClearcoatNormal = vec3( 0.0 );
  float dotNVms = saturate( dot( geometryNormal, geometryViewDir ) );
  material.dfg = textureLod( dfgLUT, vec2( material.roughness, dotNVms ), 0.0 ).rg;
  vec3 keyDir = ( viewMatrix * vec4( 0.33, 0.84, 0.43, 0.0 ) ).xyz;                     // lamps hang above: relief is lit from there
  float relief = clamp( 1.0 + 0.75 * dot( geometryNormal - nonPerturbedNormal, keyDir ), 0.45, 1.6 );
  vec3 irradiance = vLight * PI * relief; vec3 clearcoatRadiance = vec3( 0.0 );
  float lum = dot( vLight, vec3( 0.3, 0.55, 0.15 ) );
  #ifdef INSIDE_FLOOR
    vec3 eye = normalize( vWp - cameraPosition ), wn = normalize( mix( vec3( 0.0, 1.0, 0.0 ), inverseTransformDirection( geometryNormal, viewMatrix ), 0.3 ) );
    vec3 rd = reflect( eye, wn ); rd.y = max( rd.y, 0.03 ); rd.x += abs( rd.x ) < 1e-4 ? 1e-4 : 0.0; rd.z += abs( rd.z ) < 1e-4 ? 1e-4 : 0.0;
    vec3 tt = ( mix( uBox0, uBox1, step( vec3( 0.0 ), rd ) ) - vWp ) / rd; float ty = max( tt.y, 0.0 ), tw = max( min( tt.x, tt.z ), 0.0 );
    vec3 hc = vWp + rd * ty, hw = vWp + rd * min( ty, tw ); float lod = log2( 1.0 + ty * ( 0.08 + material.roughness * 0.55 ) * uTexel );
    float lampL = textureLod( uCeil, ( hc.xz - uBox0.xz ) / ( uBox1.xz - uBox0.xz ), lod ).r;
    vec3 radiance = mix( uWallCol * ( 0.45 + 0.75 * ( hw.y - uBox0.y ) / ( uBox1.y - uBox0.y ) ), uCeilCol + uLampCol * lampL, smoothstep( 0.86, 1.12, tw / max( ty, 1e-3 ) ) ) * clamp( 0.35 + lum * 0.75, 0.0, 1.25 );
  #else
    vec3 radiance = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness ) * clamp( lum * 1.1, 0.0, 1.8 );
  #endif
`;
const GLASS = `{ float sp = clamp( dot( totalSpecular, vec3( 0.45 ) ), 0.0, 0.22 ), na = max( diffuseColor.a, sp ); outgoingLight = ( totalDiffuse * diffuseColor.a + totalSpecular ) / max( na, 0.001 ); diffuseColor.a = na; }\n`;

export function makeKit(ctx) {
  const { M, quality } = ctx, uSky = { value: new THREE.Color(1, 1, 1) }, lib = new Map(), W = 128, H = 64, px = new Uint16Array(W * H * 4), half = THREE.DataUtils.toHalfFloat;
  // the small room that metal, glass and lacquer reflect: rows of lamps above, light walls, a dim floor
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const el = (j + 0.5) / H * Math.PI - Math.PI / 2, az = (i + 0.5) / W * Math.PI * 2, y = Math.sin(el), q = (j * W + i) * 4; let c = y > 0 ? [0.62 - 0.2 * y, 0.57 - 0.19 * y, 0.5 - 0.17 * y] : [0.3 + 0.28 * (1 + y * 3 > 0 ? 1 + y * 3 : 0), 0.27 + 0.25 * (1 + y * 3 > 0 ? 1 + y * 3 : 0), 0.23 + 0.22 * (1 + y * 3 > 0 ? 1 + y * 3 : 0)];
    if (y > 0.18) { const X = Math.cos(az) * Math.cos(el) / y, Z = Math.sin(az) * Math.cos(el) / y, a = Math.abs(((X + 60) % 1.6) - 0.8), b = Math.abs(((Z + 60) % 2.4) - 1.2); if (a < 0.16 && b < 0.85) c = [9, 8, 6.6]; } else { const g = Math.sin(az * 5 + 0.7), f = y < -0.35 ? 1 : 0.5 + 1.3 * Math.min(1, Math.max(0, g * 2 + 0.4)); c = c.map(v => v * f); }
    px[q] = half(c[0]); px[q + 1] = half(c[1]); px[q + 2] = half(c[2]); px[q + 3] = half(1); }
  const env = new THREE.DataTexture(px, W, H, THREE.RGBAFormat, THREE.HalfFloatType, THREE.EquirectangularReflectionMapping); env.magFilter = env.minFilter = THREE.LinearFilter; env.needsUpdate = true;
  const patch = m => { const own = m.userData.uniforms || {};
    m.onBeforeCompile = s => { s.uniforms.uSky = uSky; Object.assign(s.uniforms, own);
      s.vertexShader = VERT + s.vertexShader.replace('#include <color_vertex>', VMAIN).replace('#include <project_vertex>', '#include <project_vertex>\n vec4 iwp = vec4( transformed, 1.0 );\n#ifdef USE_INSTANCING\n iwp = instanceMatrix * iwp;\n#endif\n vWp = ( modelMatrix * iwp ).xyz;');
      s.fragmentShader = FRAG + s.fragmentShader.replace('#include <color_fragment>', m.isMeshBasicMaterial ? 'diffuseColor.rgb *= vTint.rgb * vLight;' : 'diffuseColor.rgb *= vTint.rgb;').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor *= vTint.a;')
        .replace('#include <lights_fragment_begin>', LIGHTS).replace('#include <lights_fragment_maps>', '').replace('#include <opaque_fragment>', (m.userData.glass ? GLASS : '') + '#include <opaque_fragment>'); };
    m.customProgramCacheKey = () => 'inside' + (m.userData.glass ? 'G' : '') + (m.isMeshBasicMaterial ? 'B' : ''); return m; };
  const from = (src, o = {}) => { const m = src.clone(); m.envMap = env; m.envMapIntensity = 1; Object.assign(m, o); return patch(m); };
  const plain = (o) => patch(new THREE.MeshStandardMaterial({ color: 0xffffff, envMap: env, ...o }));
  const make = {
    paint: () => plain({ roughness: 1 }), chrome: () => from(M.chrome), glow: () => patch(new THREE.MeshBasicMaterial()),
    glass: () => { const m = plain({ color: 0xc4dcdc, roughness: 0.04, transparent: true, opacity: 0.08, depthWrite: false, side: THREE.DoubleSide }); m.userData.glass = true; return m; },
    frost: () => { const m = plain({ color: 0xe8f0ee, roughness: 0.5, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }); m.userData.glass = true; return m; },
    shadow: () => { const m = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
      m.onBeforeCompile = s => { s.vertexShader = 'attribute vec4 tint; varying float vA;\n' + s.vertexShader.replace('#include <color_vertex>', 'vA = tint.a;'); s.fragmentShader = 'varying float vA;\n' + s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.a = vA * vA * ( 3.0 - 2.0 * vA );'); }; m.customProgramCacheKey = () => 'insideShadow'; return m; },
  };
  const kit = {
    ctx, geos: new Map(), uSky, env, atlases: [],
    /** Material by name; `floor` materials are made per room by floorMaterial(). */
    mat(name) { if (name.startsWith('ext:')) return M[name.slice(4)]; if (!lib.has(name)) { const m = make[name] ? make[name]() : from(M[name]); m.name = 'inside:' + name; if (name === 'bronze') { m.side = THREE.DoubleSide; m.color.setRGB(1.45, 1.55, 1.8); m.roughness = 0.62; m.normalScale = new THREE.Vector2(0.4, 0.4); } if (SOFT[name]) m.normalScale = new THREE.Vector2(SOFT[name], SOFT[name]); lib.set(name, m); } return lib.get(name); },
    /** A polished floor that mirrors the lamps of its own ceiling. */
    floorMaterial(src, box, shine, { ceil = [0.32, 0.3, 0.27], lamp = [6, 5.5, 4.8], wall = [0.5, 0.47, 0.42], px = 14, max = 768, rough = 1 } = {}) {
      const [x0, x1, y0, y1, z0, z1] = box, k = Math.min(px, max / Math.max(x1 - x0, z1 - z0)), w = Math.max(4, Math.round((x1 - x0) * k)), h = Math.max(4, Math.round((z1 - z0) * k)), d = new Uint8Array(w * h);
      for (const s of shine) { const X = s.c.map(c => (c[0] - x0) * k), Z = s.c.map(c => (c[1] - z0) * k), a0 = Math.floor(Math.min(...X)), a1 = Math.ceil(Math.max(...X)), b0 = Math.floor(Math.min(...Z)), b1 = Math.ceil(Math.max(...Z)), sg = Math.sign((X[1] - X[0]) * (Z[2] - Z[1]) - (Z[1] - Z[0]) * (X[2] - X[1])) || 1;
        for (let j = Math.max(0, b0); j < Math.min(h, b1); j++) for (let i = Math.max(0, a0); i < Math.min(w, a1); i++) { let c = 1; for (let e = 0; e < 4; e++) { const f = (e + 1) % 4, ex = X[f] - X[e], ez = Z[f] - Z[e]; c = Math.min(c, sg * (ex * (j + 0.5 - Z[e]) - ez * (i + 0.5 - X[e])) / (hyp(ex, ez) || 1) + 0.5); } if (c > 0) { const q = j * w + i; d[q] = Math.min(255, d[q] + 255 * c * s.a); } } }
      const t = new THREE.DataTexture(d, w, h, THREE.RedFormat); t.unpackAlignment = 1; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
      const m = (M[src] || M.floorPolished).clone(), v = a => ({ value: new THREE.Vector3(...a) }); m.envMap = env; m.roughness = rough; m.defines = { ...m.defines, INSIDE_FLOOR: 1 };
      m.userData.uniforms = { uCeil: { value: t }, uBox0: v([x0, y0, z0]), uBox1: v([x1, y1, z1]), uCeilCol: v(ceil), uLampCol: v(lamp), uWallCol: v(wall), uTexel: { value: k } }; m.name = 'inside:floor'; return patch(m);
    },
    atlas(w, h) { const a = new Atlas(w, h, quality); kit.atlases.push(a); const lit = patch(new THREE.MeshBasicMaterial({ map: a.texture })), cut = patch(new THREE.MeshBasicMaterial({ map: a.texture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 })); lit.name = 'inside:atlas'; cut.name = 'inside:decal'; a.materials = { atlas: lit, decal: cut }; return a; },
  };
  return kit;
}
const SOFT = { plaster: 0.25, carpet: 0.45, concrete: 0.7, wood: 0.7, rubber: 0.35, steelDark: 0.15, steelPainted: 0.4, steel: 0.3, tile: 0.7, leather: 0.5, floorPolished: 0.5 };
const ORDER = { shadow: 1, decal: 2, glass: 3, frost: 3 };
/** One mesh per material. parts: [{ pen, map?, dy }]; own: materials that belong to this room only (floor, atlas). */
export function toMeshes(kit, parts, own = {}) {
  const names = new Set(parts.flatMap(p => [...p.pen.buckets].filter(([, b]) => b.idx.n).map(([k]) => k))), out = [];
  for (const k of names) { let n = 0, m = 0; const L = parts.map(p => ({ ...p, b: p.pen.buckets.get(k) })).filter(p => p.b && p.b.idx.n); for (const { b } of L) { n += b.n; m += b.idx.n; }
    const pos = new Float32Array(n * 3), nor = new Int8Array(n * 4), uv = new Float32Array(n * 2), tint = new Uint8Array(n * 4), light = new Uint8Array(n * 4), idx = n < 65536 ? new Uint16Array(m) : new Uint32Array(m); let v = 0, i = 0;
    for (const { b, map, dy = 0 } of L) { const P = b.pos.a, Q = b.nor.a; uv.set(b.uv.done(), v * 2); tint.set(b.tint.done(), v * 4); if (b.light) light.set(b.light, v * 4);
      for (let j = 0; j < b.n; j++) { let x = P[j * 3], z = P[j * 3 + 2], a = Q[j * 3], c = Q[j * 3 + 2]; if (map) { const f = map(x, z); x = f[0]; z = f[1]; const s = a * f[2] - c * f[4], t = a * f[3] - c * f[5]; a = s; c = t; } const o = (v + j) * 3, q = (v + j) * 4; pos[o] = x; pos[o + 1] = P[j * 3 + 1] + dy; pos[o + 2] = z; nor[q] = Math.round(a * 127); nor[q + 1] = Math.round(Q[j * 3 + 1] * 127); nor[q + 2] = Math.round(c * 127); }
      const I = b.idx.a; for (let j = 0; j < b.idx.n; j++) idx[i++] = I[j] + v; v += b.n; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('tint', new THREE.BufferAttribute(tint, 4, true)); g.setAttribute('light', new THREE.BufferAttribute(light, 4, true)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, own[k] || kit.mat(k)); mesh.name = k; mesh.matrixAutoUpdate = false; mesh.renderOrder = ORDER[k] || 0; if (k.startsWith('ext:')) mesh.castShadow = mesh.receiveShadow = true; out.push(mesh); }
  return out;
}

/** Pictures and lettering on one sheet. */
export class Atlas {
  constructor(w, h, quality) { const k = this.k = quality === 'low' ? 0.5 : 1; this.w = w * k; this.h = h * k; this.canvas = document.createElement('canvas'); this.canvas.width = this.w; this.canvas.height = this.h; this.g = this.canvas.getContext('2d'); this.shelves = []; this.y = 2; this.seen = new Map(); this.texture = new THREE.CanvasTexture(this.canvas); this.texture.colorSpace = THREE.SRGBColorSpace; this.texture.anisotropy = 8; }
  /** Rectangle for `key`, w x h pixels, painted once by draw(g, w, h). Returns [u0, v0, u1, v1]. */
  get(key, w, h, draw) { if (this.seen.has(key)) return this.seen.get(key); const k = this.k, W = Math.ceil(w * k), H = Math.ceil(h * k);
    let s = this.shelves.filter(q => q.h >= H && q.h <= H * 1.3 + 4 && q.x + W + 4 <= this.w).sort((p, q) => p.h - q.h)[0]; if (!s) { if (this.y + H + 2 > this.h) { console.warn('inside: atlas is full, no room for ' + key); const r = [0, 0, 0.001, 0.001]; this.seen.set(key, r); return r; } s = { x: 2, y: this.y, h: H }; this.y += H + 4; this.shelves.push(s); }
    const g = this.g; g.save(); g.translate(s.x, s.y); g.beginPath(); g.rect(-1, -1, W + 2, H + 2); g.clip(); g.scale(k, k); draw(g, w, h); g.restore();
    const e = 0.75, r = [(s.x + e) / this.w, 1 - (s.y + H - e) / this.h, (s.x + W - e) / this.w, 1 - (s.y + e) / this.h]; s.x += W + 4; this.seen.set(key, r); return r; }
}
