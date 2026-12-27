// The shell: facade of folded bronze fins, ridge roof, ground-floor foyer ring, forecourt, hills. An original design:
// the fins fold along a line that rises and falls round the building like a mountain ridge; the light lines between
// them end at that fold, so at night the ridge is drawn in light; the entrances are cut out as a ridge as well.
//
// Everything is placed on "stations": lines square to the ring. A point is (station, a = metres along the ring, d, y).
import { FRONT, FACADE, ROOF, LEVELS, COLORS, ring, ringLength, depthAt, roofHeight } from './plan.js';
import { rng, canvasTexture } from './util.js';
import { ModeFade, tileNoise } from './sky.js';

const R0 = FRONT.r, SX = FRONT.hx - R0, SZ = FRONT.hz - R0, TAU = Math.PI * 2, FINS = FACADE.fins, BAY = ringLength(FACADE.d) / FINS;
const GLASS = FACADE.d - 1.8, COLUMN = FACADE.d - 2.4, FOYER = { d: LEVELS.players.d[1], h: 5, door: 6, doorH: 4.2 };
const CORE = { x: 10.2, d: 52.3 };                              // outline of the stair tower of js/inside/core.js, which stands in the foyer on the main side
const SOLID = 24;                                             // roof: translucent inside this depth, solid outside
const GATE = 84, EDGE = FACADE.d + 120;                       // ticket gates; end of the forecourt
const STOREYS = [0, 5.2, LEVELS.concourse.y, (LEVELS.concourse.y + LEVELS.boxes.y) / 2, LEVELS.boxes.y, (LEVELS.boxes.y + LEVELS.skywalk.y) / 2, LEVELS.skywalk.y];
// Outline of the entrance: [metres along the facade, height].
const PORTAL = [[-15.5, 0], [-6.6, 7.2], [-4.4, 6.2], [1.6, 11.6], [8.4, 5.6], [10.2, 6.4], [15.5, 0]];
const portalY = a => { for (let i = 1; i < PORTAL.length; i++) { const [a0, y0] = PORTAL[i - 1], [a1, y1] = PORTAL[i]; if (a >= a0 && a <= a1) return y0 + (y1 - y0) * (a - a0) / (a1 - a0); } return 0; };

/** Sharp peaks with hollow flanks, 0..1, once round the building for t in 0..1. */
const ridge = t => { const a = t * TAU, c = x => 1 - Math.abs(Math.sin(x)); return 0.5 * c(3.5 * a + 0.4) + 0.3 * c(6.5 * a + 1.1) + 0.2 * c(14.5 * a + 2); };
const foldY = t => 12 + 27 * ridge(t), crest = t => 0.7 + 6.4 * ridge(t + 0.13);
const lerp = (a, b, k) => a + (b - a) * k, clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), smooth = (a, b, v) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };

/** The line square to the ring through ring(d0, t). */
function station(t, d0 = FACADE.d) {
  const p = ring(d0, t), r = R0 + d0; let s = (((t % 1) + 1) % 1) * ringLength(d0), L = 0, A = 0;
  for (const seg of [SX, 0, 2 * SZ, 0, 2 * SX, 0, 2 * SZ, 0, SX]) { const len = seg || r * Math.PI / 2, part = Math.min(s, len); if (seg) L += part; else A += part / r; s -= part; if (s <= 0) break; }
  return { cx: p.x - p.nx * r, cz: p.z - p.nz * r, nx: p.nx, nz: p.nz, tx: -p.nz, tz: p.nx, L, A, t };
}
const at = (s, a, d, y) => [s.cx + s.nx * (R0 + d) + s.tx * a, y, s.cz + s.nz * (R0 + d) + s.tz * a];
const tAt = (s, d) => (s.L + s.A * (R0 + d)) / ringLength(d);
const roofY = (s, d) => roofHeight(tAt(s, d), d);
const stations = (n, d0) => Array.from({ length: n }, (_, i) => station(i / n, d0));
const HALF = stations(FINS * 2), half = k => HALF[((k % (FINS * 2)) + FINS * 2) % (FINS * 2)];      // even: middle of a bay, odd: a fin
const AXES = [0, 1, 2, 3].map(q => q * FINS / 2);                                                  // half-indices of the four entrances
/** Metres from the nearest entrance axis for half-index k, with sign. */
const fromAxis = k => { const q = FINS / 2, m = ((k % q) + q) % q; return (m > q / 2 ? m - q : m) * BAY / 2; };

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Collects triangles. uv in metres; `l` is a baked light level 0..1 per corner, `w` its warmth: both look up one small table. */
class Soup {
  constructor() { this.p = []; this.n = []; this.u = []; this.l = []; this.c = []; this.i = []; this.colour = [1, 1, 1]; this.count = 0; }
  vert(p, n, u, v, l = 0, w = 0) { this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.u.push(u, v); this.l.push(l, w); this.c.push(this.colour[0], this.colour[1], this.colour[2]); return this.count++; }
  tris(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  /** Flat quad, counter-clockwise from the front. uv: [u0, v0, u1, v1]; l: levels of a, b, c, d */
  quad(a, b, c, d, uv, l, w = 0) {
    const e = sub(b, a), f = sub(d, a), n = unit(cross(e, f)); let [u0, v0, u1, v1] = uv || [0.1, 0.1, 0.1 + Math.hypot(...e), 0.1 + Math.hypot(...f)];                    // 0.1: past the joint at the edge of the bronze texture
    const i = this.vert(a, n, u0, v0, l?.[0], w); this.vert(b, n, u1, v0, l?.[1], w); this.vert(c, n, u1, v1, l?.[2], w); this.vert(d, n, u0, v1, l?.[3], w); this.tris(i, i + 1, i + 2, i + 3);
  }
  /** Box from its middle and three half axes. skip: string of faces to leave out, of 'xXyYzZ' (capital = positive side). */
  box(c, x, y, z, skip = '', l = 0, w = 0) {
    if (dot(cross(x, y), z) < 0) { z = [-z[0], -z[1], -z[2]]; skip = skip.replace(/z/i, m => m === 'z' ? 'Z' : 'z'); }
    const P = (i, j, k) => add(add(add(c, x, i), y, j), z, k), L = [l, l, l, l];
    if (!skip.includes('X')) this.quad(P(1, -1, 1), P(1, -1, -1), P(1, 1, -1), P(1, 1, 1), null, L, w); if (!skip.includes('x')) this.quad(P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1), null, L, w);
    if (!skip.includes('Y')) this.quad(P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), P(-1, 1, -1), null, L, w); if (!skip.includes('y')) this.quad(P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1), null, L, w);
    if (!skip.includes('Z')) this.quad(P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1), null, L, w); if (!skip.includes('z')) this.quad(P(1, -1, -1), P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1), null, L, w);
  }
  /** Box in the frame of a station. */
  sbox(s, a0, a1, d0, d1, y0, y1, skip, l, w) { this.box(at(s, (a0 + a1) / 2, (d0 + d1) / 2, (y0 + y1) / 2), [s.tx * (a1 - a0) / 2, 0, s.tz * (a1 - a0) / 2], [0, (y1 - y0) / 2, 0], [s.nx * (d1 - d0) / 2, 0, s.nz * (d1 - d0) / 2], skip, l, w); }
  /** Bar of rectangular section w x h between two points. */
  bar(a, b, w, h, up = [0, 1, 0], skip = 'zZ', l, warm) { const e = sub(b, a), side = unit(cross(up, e)), v = unit(cross(e, side)); this.box(add(a, e, 0.5), side.map(q => q * w / 2), v.map(q => q * h / 2), e.map(q => q / 2), skip, l, warm); }
  /** Round tube along points, smooth. */
  tube(pts, r, n = 6, closed = false, r1 = r) {
    const m = pts.length, first = this.count; let len = 0;
    for (let i = 0; i <= m - (closed ? 0 : 1); i++) {
      const p = pts[i % m], e = unit(sub(closed || i < m - 1 ? pts[(i + 1) % m] : p, closed || i > 0 ? pts[(i - 1 + m) % m] : p)), ref = Math.abs(e[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], u = unit(cross(ref, e)), v = cross(e, u), q = lerp(r, r1, i / Math.max(1, m - 1));
      if (i) len += Math.hypot(...sub(p, pts[i - 1]));
      for (let k = 0; k <= n; k++) { const a = k / n * TAU, c = Math.cos(a), s = Math.sin(a), nn = [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s]; this.vert(add(p, nn, q), nn, a * q, len); }
      if (i) for (let k = 0; k < n; k++) { const b = first + i * (n + 1) + k, a = b - n - 1; this.tris(a, a + 1, b + 1, b); }
    }
  }
  /** Sweep a profile [[d, y], ...] along stations; y is added to base(station, d). Its left side when going outwards is up.
   *  uv: 'metre' (along, across) or 'world' (x, z). level(d, y, s) gives baked light. */
  sweep(sts, profile, { closed = true, base = () => 0, uv = 'metre', level, warm = 0, pitch = BAY, shade } = {}) {
    const m = sts.length, n = profile.length;
    for (let e = 0; e + 1 < n; e++) {
      const [d0, h0] = profile[e], [d1, h1] = profile[e + 1]; if (d0 === null || d1 === null) continue; const first = this.count;
      if (shade) this.colour = shade(e);
      for (let i = 0; i <= m - (closed ? 0 : 1); i++) {
        const s = sts[i % m], y0 = base(s, d0) + h0, y1 = base(s, d1) + h1, dd = d1 - d0, dy = y1 - y0, l = Math.hypot(dd, dy) || 1, nn = [-s.nx * dy / l, dd / l, -s.nz * dy / l], a = at(s, 0, d0, y0), b = at(s, 0, d1, y1), U = i * pitch;
        if (uv === 'world') { this.vert(a, nn, a[0], a[2], level?.(d0, y0, s), warm); this.vert(b, nn, b[0], b[2], level?.(d1, y1, s), warm); }
        else { this.vert(a, nn, U, Math.abs(dd) > Math.abs(dy) ? d0 : h0, level?.(d0, y0, s), warm); this.vert(b, nn, U, Math.abs(dd) > Math.abs(dy) ? d1 : h1, level?.(d1, y1, s), warm); }
        if (i) { const k = first + i * 2; this.tris(k - 2, k, k + 1, k - 1); }
      }
    }
    if (shade) this.colour = [1, 1, 1];
  }
  /** light(x, y, z, nx, ny, nz) -> [level, warmth] replaces the levels given so far. */
  geometry(THREE, { light, colours = false, world = 0 } = {}) {
    if (light) for (let i = 0; i < this.count; i++) { const j = i * 3, [l, w] = light(this.p[j], this.p[j + 1], this.p[j + 2], this.n[j], this.n[j + 1], this.n[j + 2]); this.l[i * 2] = l; this.l[i * 2 + 1] = w; }
    if (world) for (let i = 0; i < this.count; i++) { this.l[i * 2] = this.p[i * 3] / world + 0.5; this.l[i * 2 + 1] = 0.5 - this.p[i * 3 + 2] / world; }
    const g = new THREE.BufferGeometry(), f = (a, n) => new THREE.BufferAttribute(new Float32Array(a), n);
    g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('uv', f(this.u, 2)); g.setAttribute('uv1', f(this.l, 2)); if (colours) g.setAttribute('color', f(this.c, 3));
    g.setIndex(this.count > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.i), 1) : new THREE.BufferAttribute(new Uint16Array(this.i), 1)); return g;
  }
}

/** Colour, relief and roughness from one height function, tileable, `size` metres wide. */
function paint(THREE, n, size, height, tint, rough, relief, aniso) {
  const h = new Float32Array(n * n), A = new Uint8Array(n * n * 4), B = new Uint8Array(n * n * 4), C = new Uint8Array(n * n * 4), b = v => Math.max(0, Math.min(255, Math.round(v)));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) h[y * n + x] = height(x, y);
  const q = (x, y) => h[((y + n) % n) * n + (x + n) % n], k = relief * n / size / 60;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x, j = i * 4, c = tint(h[i], x, y), dx = (q(x - 1, y) - q(x + 1, y)) * k, dy = (q(x, y - 1) - q(x, y + 1)) * k, l = Math.hypot(dx, dy, 1), r = b(255 * lerp(rough[0], rough[1], h[i]));
    A[j] = b(c[0]); A[j + 1] = b(c[1]); A[j + 2] = b(c[2]); B[j] = b(127.5 + 127.5 * dx / l); B[j + 1] = b(127.5 + 127.5 * dy / l); B[j + 2] = b(127.5 + 127.5 / l); C[j] = C[j + 1] = C[j + 2] = r; A[j + 3] = B[j + 3] = C[j + 3] = 255; }
  const tex = (data, srgb) => { const t = new THREE.DataTexture(data, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(1 / size, 1 / size); t.needsUpdate = true; return t; };
  return { map: tex(A, true), normalMap: tex(B), roughnessMap: tex(C), roughness: 1, metalness: 0 };
}

export function buildShell(ctx) {
  const { THREE, M, quality, colliders, state } = ctx, low = quality === 'low', group = new THREE.Group(); group.name = 'shell';
  const roof = new THREE.Group(), rig = new THREE.Group(), facade = new THREE.Group(), forecourt = new THREE.Group(), land = new THREE.Group(); roof.name = 'roof'; facade.name = 'facade'; forecourt.name = 'forecourt'; land.name = 'land'; group.add(roof, rig, facade, forecourt, land); rig.name = 'rig';
  const fade = new ModeFade(state.mode), glowing = [], aniso = M.concrete.map.anisotropy;
  /** Register a strength that follows day / dusk / night. */
  const follow = (target, key, day, dusk, night) => { glowing.push([target, key, { day, dusk, night }]); };

  // --- materials that the shared library does not have: baked light, interiors behind glass, paving, leaves
  // One table for all baked light: across = level, down = cool to warm.
  const lut = canvasTexture(256, 8, (g, w, h) => { for (let y = 0; y < h; y++) { const k = y / (h - 1), grad = g.createLinearGradient(0, 0, w, 0), c = [lerp(232, 255, k), lerp(240, 190, k), lerp(255, 120, k)]; for (let i = 0; i <= 8; i++) grad.addColorStop(i / 8, `rgb(${c.map(v => Math.round(v * i / 8))})`); g.fillStyle = grad; g.fillRect(0, h - 1 - y, w, 1); } }, { srgb: false, aniso: 1 });
  lut.channel = 1; lut.generateMipmaps = false; lut.minFilter = THREE.LinearFilter;
  const lit = (base, day, dusk, night, more = {}) => { const m = base.clone(); m.lightMap = lut; Object.assign(m, more); follow(m, 'lightMapIntensity', day, dusk, night); return m; };
  const lamp = (colour, day, dusk, night, more = {}) => { const m = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.3, emissive: colour, ...more }); follow(m, 'emissiveIntensity', day, dusk, night); return m; };
  const nA = tileNoise(256, 401, 4, 5), nB = tileNoise(256, 431, 32, 3), nC = tileNoise(256, 461, 3, 3), N = (f, x, y) => f[(y & 255) * 256 + (x & 255)];

  const plate = (x, y) => (y % 256 < 1.5 ? 0 : 1) * (0.55 + 0.3 * N(nB, x, (y >> 4) * 7) + 0.15 * N(nA, x, y));
  const bronzeMap = paint(THREE, 256, 5.4, plate, (h, x, y) => { const f = (0.8 + 0.22 * (N(nC, x, y) - 0.5) + 0.34 * (h - 0.6)) * (h < 0.1 ? 0.5 : 1); return [208 * f, 143 * f, 88 * f]; }, [0.5, 0.34], 0.5, aniso);
  const bronze = M.bronze.clone(); Object.assign(bronze, bronzeMap, { metalness: 0.62, emissive: new THREE.Color(0xffdcb4), emissiveMap: lut, vertexColors: true }); follow(bronze, 'emissiveIntensity', 0, 1.5, 1.9);
  bronze.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= diffuseColor.rgb;'); };       // the glow falls on the metal, so it takes its colour and grain
  const steel = lit(M.steelPainted, 0.5, 0.9, 1.5), shade = canvasTexture(4, 4, (g, w) => { g.fillStyle = '#404040'; g.fillRect(0, 0, w, w); }, { srgb: false, aniso: 1 }), closed = { aoMap: shade };        // a quarter of the open sky gets in
  const foyerFloor = lit(M.floorPolished, 9, 12, 13, closed), foyerCeiling = lit(M.plaster, 5, 6, 6.5, closed), foyerWall = lit(M.wood, 5, 6, 6.5, closed);
  const lines = lamp(0xffa64d, 0.03, 2.3, 2.6), strips = lamp(COLORS.warm, 2.5, 3.5, 3.5), lens = lamp(0xf2f6ff, 0.12, 7, 13), heads = lamp(0xffd7a1, 0.05, 5, 7);
  const ribs = (x, n) => { const q = (x / n * 8) % 1; return q < 0.42 ? 1 : q < 0.52 ? 1 - (q - 0.42) * 10 : q < 0.9 ? 0 : (q - 0.9) * 10; };          // trapezoidal sheet, 8 ribs to a bay
  const deckMap = paint(THREE, 256, BAY, (x, y) => 0.86 * ribs(x, 256) + 0.14 * N(nB, x, y), (h, x, y) => { const f = 0.74 + 0.2 * h + 0.14 * (N(nA, x, y) - 0.5); return [196 * f, 195 * f, 190 * f]; }, [0.5, 0.66], 5, aniso);
  const deck = new THREE.MeshStandardMaterial({ ...deckMap, metalness: 0.25, lightMap: lut }); follow(deck, 'lightMapIntensity', 0.85, 1.0, 1.55);
  const sheetMap = canvasTexture(256, 256, (g, w, h) => { const r = rng(8); g.fillStyle = '#e9eff0'; g.fillRect(0, 0, w, h); for (let i = 0; i < 64; i++) { g.fillStyle = `rgba(120,140,146,${0.03 + 0.05 * r()})`; g.fillRect(i * 4, 0, 1.2, h); }
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.fillStyle = `rgba(90,110,116,${0.12 * r()})`; g.fillRect(i * 64, j * 64, 64, 64); } g.strokeStyle = 'rgba(60,76,82,.55)'; g.lineWidth = 3; for (let i = 0; i <= 4; i++) { g.strokeRect(i * 64, -4, 64, h + 8); g.strokeRect(-4, i * 64, w + 8, 64); } }, { repeat: [1 / (BAY * 2), 1 / 11.2], aniso });
  const sheet = new THREE.MeshStandardMaterial({ map: sheetMap, emissiveMap: sheetMap, emissive: 0xffffff, roughness: 0.25, transparent: true, opacity: 0.66, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }); follow(sheet, 'emissiveIntensity', 0.62, 0.2, 0.035);
  const slabs = (x, y) => { const row = Math.floor(y / 32), q = (x + (row % 2) * 32 + 512) % 64, e = Math.min(q, 64 - q, y % 32, 32 - y % 32); return e < 0.9 ? 0 : 0.7 + 0.3 * N(nB, x, y); };
  const pavingMap = paint(THREE, 256, 3.2, slabs, (h, x, y) => { const row = Math.floor(y / 32), col = Math.floor((x + (row % 2) * 32) / 64) % 4, f = (0.86 + 0.22 * ((row * 7 + col * 5) % 8) / 8 + 0.2 * (N(nC, x, y) - 0.5) + 0.22 * (N(nB, x, y) - 0.5)) * (h < 0.1 ? 0.74 : 1); return [158 * f, 153 * f, 145 * f]; }, [0.94, 0.72], 0.35, aniso);
  const grassMap = paint(THREE, 256, 3.4, (x, y) => 0.75 * N(nB, x, y) + 0.25 * N(nA, x, y), (h, x, y) => { const f = 0.45 + 0.75 * h + 0.35 * (N(nC, x, y) - 0.5); return [102 * f, 134 * f, 62 * f]; }, [0.95, 1], 1.3, aniso);

  const W = 500;                                                                      // metres across the baked light of the ground
  const pools = [], groundLight = canvasTexture(1024, 1024, () => {}, { srgb: false, aniso: 4 }); groundLight.channel = 1;
  const paving = new THREE.MeshStandardMaterial({ ...pavingMap, vertexColors: true, lightMap: groundLight }), grass = new THREE.MeshStandardMaterial({ ...grassMap, vertexColors: true, lightMap: groundLight }), concrete = M.concrete.clone(); concrete.lightMap = groundLight;
  follow(paving, 'lightMapIntensity', 0, 2.4, 3.4); follow(grass, 'lightMapIntensity', 0, 2.4, 3.4); follow(concrete, 'lightMapIntensity', 0, 2.4, 3.4);

  const glass = M.glass.clone(); glass.forceSinglePass = true;                        // three draws see-through double-sided things twice otherwise
  // Glass seen from outside: dark, with the storeys behind it traced per pixel (ceiling with light strips, floor, back wall).
  const glow = { value: 0 }, rooms = new THREE.MeshStandardMaterial({ color: 0x1a2226, roughness: 0.07, metalness: 0.55 }); follow(glow, 'value', 0.1, 0.62, 0.7);
  rooms.onBeforeCompile = s => { s.uniforms.glow = glow;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 room; varying vec4 vRoom; varying vec3 vRay;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvec3 away = position - cameraPosition; vRoom = room; vRay = vec3(dot(away, vec3(-normal.z, 0.0, normal.x)), away.y, -dot(away, normal));');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform float glow; varying vec4 vRoom; varying vec3 vRay;
      float pick(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
      vec3 interior() { vec3 r = normalize(vRay); float ry = abs(r.y) < 1e-4 ? 1e-4 : r.y, h = vRoom.z, ty = (ry > 0.0 ? h - vRoom.y : -vRoom.y) / ry, tz = 6.0 / max(r.z, 0.02), t = min(ty, tz); vec3 q = vec3(vRoom.x + r.x * t, vRoom.y + ry * t, r.z * t);
        float cell = floor(q.x / 10.94), storey = floor(vRoom.w + 0.5), on = 0.3 + 0.7 * step(0.25, pick(vec2(cell, storey))), warm = pick(vec2(cell, storey + 3.0)); vec3 tone = mix(vec3(1.0, 0.62, 0.31), vec3(1.0, 0.8, 0.56), warm), c;
        if (tz < ty) { float door = step(0.86, fract(q.x / 5.47 + warm)) * step(q.y, 2.4), post = smoothstep(0.05, 0.03, abs(fract(q.x / 2.735) - 0.5)); c = tone * (0.16 + 0.42 * q.y / h) * (1.0 - 0.7 * door) * (1.0 - 0.35 * post); }
        else if (ry > 0.0) { float w = fwidth(q.z) + 0.02, s = abs(fract(q.z / 2.0) - 0.5) * 2.0; c = tone * (0.24 + 2.6 * (1.0 - smoothstep(0.09, 0.13 + w, s)) * (1.0 - smoothstep(0.3, 1.2, w))); }
        else c = tone * 0.13;
        return c * on; }`).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += interior() * glow;'); };

  const leafMap = canvasTexture(256, 256, (g, w) => { const r = rng(77); for (let i = 0; i < 230; i++) { const a = r() * TAU, q = Math.sqrt(r()) * w * 0.42, x = w / 2 + q * Math.cos(a), y = w / 2 + q * Math.sin(a), v = 0.62 + 0.5 * r(); g.save(); g.translate(x, y); g.rotate(r() * TAU); g.fillStyle = `rgb(${Math.round(112 * v)},${Math.round(142 * v)},${Math.round(66 * v)})`; g.beginPath(); g.ellipse(0, 0, 13, 6.2, 0, 0, TAU); g.fill(); g.strokeStyle = 'rgba(50,70,28,.5)'; g.beginPath(); g.moveTo(-12, 0); g.lineTo(12, 0); g.stroke(); g.restore(); } }, { aniso: 2 });
  const leaves = new THREE.MeshStandardMaterial({ map: leafMap, alphaTest: 0.38, side: THREE.DoubleSide, roughness: 0.85, emissive: 0xffc27a, emissiveMap: leafMap }); follow(leaves, 'emissiveIntensity', 0.0, 0.05, 0.11);
  leaves.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;'); };       // both sides of a leaf card are lit like the crown

  const S = {}; for (const k of ['fins', 'steel', 'rig', 'iron', 'dark', 'deck', 'sheet', 'lines', 'lens', 'strips', 'glassIn', 'pv', 'floor', 'ceiling', 'wall', 'concrete', 'ground', 'grass']) S[k] = new Soup();
  const UP = [0, 1, 0];

  // --- facade --------------------------------------------------------------------------------------------------------
  const tone = rng(21), GLOW = [[1, 1], [1, 0.34], [0.12, 0.12], [0.1, 0.5], [0.8, 0.8]];           // lit by the line beside it: edge, face, nose, other face, edge
  for (let i = 0; i < FINS; i++) {
    const k = i * 2 + 1, s = half(k), a = fromAxis(k), y0 = Math.abs(a) < 15.5 ? portalY(a) + 0.12 : 0, yf = foldY(s.t), ye = roofY(s, ROOF.outer), yt = ye + crest(s.t), v = 0.88 + 0.2 * tone();
    const slope = (crest(s.t + 1 / FINS) - crest(s.t - 1 / FINS)) / (2 * BAY), low0 = { din: FACADE.d + 0.15, dep: 0.7, w: 0.8, k: -0.1 }, fold = { din: FACADE.d - 1.3, dep: FACADE.foldDepth, w: 1.5, k: 0.42 }, eave = { din: ROOF.outer + 0.1, dep: 1.4, w: 1.2, k: -0.3 }, tip = { din: ROOF.outer + 0.62, dep: 0.8, w: 1.5, k: -0.12 };
    const mix = (p, q, f) => ({ din: lerp(p.din, q.din, f), dep: lerp(p.dep, q.dep, f), w: lerp(p.w, q.w, f), k: lerp(p.k, q.k, f) });
    const rows = [[y0, mix(low0, fold, y0 / yf), 1], [lerp(y0, yf, 0.5), mix(low0, fold, lerp(y0, yf, 0.5) / yf), 1], [yf, fold, 0.75], [lerp(yf, ye, 0.3), mix(fold, eave, 0.3), 0.12], [ye, eave, 0], [yt, tip, 0]];
    const cut = rows.map(([y, f, g], ri) => { const pts = [[f.w / 2 - 0.06, -0.16], [f.w / 2, 0], [f.k + 0.035, f.dep], [f.k - 0.035, f.dep], [-f.w / 2, 0], [-f.w / 2 + 0.06, -0.16]]; let u = 0; return pts.map(([x, d], j) => { if (j) u += Math.hypot(x - pts[j - 1][0], d - pts[j - 1][1]); return { p: at(s, x, f.din + d, ri === 5 ? y - x * slope : ri || !y0 ? y : portalY(a + x) + 0.2), u, y }; }); });
    for (let r = 0; r + 1 < rows.length; r++) for (let j = 0; j < 5; j++) { const [g0, g1] = GLOW[j], c = v * [0.96, 1.12, 0.74, 0.84, 1.04][r]; S.fins.colour = [c, c, c];                                 // lighter below the fold, darker above: the ridge reads from afar
      const A = cut[r][j], B = cut[r][j + 1], C = cut[r + 1][j + 1], D = cut[r + 1][j]; S.fins.quad(A.p, B.p, C.p, D.p, [i * 0.7 + A.u, A.y, i * 0.7 + B.u, D.y], [g0 * rows[r][2], g1 * rows[r][2], g1 * rows[r + 1][2], g0 * rows[r + 1][2]], 0.55); }
  }
  S.fins.colour = [1, 1, 1];
  const top = s => roofY(s, GLASS) - 0.34, roomP = [], roomN = [], roomR = [], roomI = [];
  for (let i = 0; i < FINS; i++) {
    const k = i * 2, s0 = half(k - 1), s1 = half(k + 1), sm = half(k), u = i * BAY, a = fromAxis(k), door = Math.abs(a) < 6;
    // clear glass on the ground floor, seen from both sides; doors at the entrances
    S.glassIn.quad(at(s1, 0, GLASS, door ? 2.9 : 0.1), at(s0, 0, GLASS, door ? 2.9 : 0.1), at(s0, 0, GLASS, 4.8), at(s1, 0, GLASS, 4.8));
    for (let f = 1; f < STOREYS.length; f++) {
      const y0 = STOREYS[f], t0 = STOREYS[f + 1] ?? top(s0), t1 = STOREYS[f + 1] ?? top(s1), b = roomP.length / 3;
      for (const [s, y, U, h] of [[s1, y0, u + BAY, t1 - y0], [s0, y0, u, t0 - y0], [s0, t0, u, t0 - y0], [s1, t1, u + BAY, t1 - y0]]) { roomP.push(...at(s, 0, GLASS, y)); roomN.push(s.nx, 0, s.nz); roomR.push(U, y - y0, h, f); }
      roomI.push(b, b + 1, b + 2, b, b + 2, b + 3);
      S.glassIn.quad(at(s0, 0, GLASS - 0.05, y0), at(s1, 0, GLASS - 0.05, y0), at(s1, 0, GLASS - 0.05, t1), at(s0, 0, GLASS - 0.05, t0));
    }
    S.dark.sbox(s1, -0.05, 0.05, GLASS - 0.12, GLASS + 0.1, 0, top(s1), 'yY');                  // mullion behind the fin
    const y0 = Math.abs(a) < 15.5 ? Math.max(0.35, portalY(a) + 0.5) : 0.35;
    S.lines.sbox(sm, -0.035, 0.035, GLASS + 0.02, GLASS + 0.1, y0, foldY(sm.t), '');
    if (door) for (const [s, e] of [[s0, 1], [s1, -1]]) {                                      // door leaves, standing open inwards
      const x = 0.12 * e; S.dark.sbox(s, x - 0.025, x + 0.025, GLASS - 1.25, GLASS - 0.15, 0.02, 0.14); S.dark.sbox(s, x - 0.025, x + 0.025, GLASS - 1.25, GLASS - 0.15, 2.76, 2.86);
      S.dark.sbox(s, x - 0.025, x + 0.025, GLASS - 1.25, GLASS - 1.17, 0.14, 2.76); S.iron.tube([at(s, x + 0.07 * e, GLASS - 1.08, 0.75), at(s, x + 0.07 * e, GLASS - 1.08, 1.75)], 0.018, 5);
      S.glassIn.quad(at(s, x, GLASS - 1.17, 0.14), at(s, x, GLASS - 0.15, 0.14), at(s, x, GLASS - 0.15, 2.76), at(s, x, GLASS - 1.17, 2.76));
    }
  }
  const EVEN = HALF.filter((_, k) => k % 2 === 0), QUARTER = HALF.filter((_, k) => k % 4 === 0);
  for (const y of STOREYS.slice(2)) S.dark.sweep(QUARTER, [[GLASS - 1.2, -0.42], [GLASS - 1.2, -0.02], [GLASS + 0.14, -0.02], [GLASS + 0.14, -0.42], [GLASS - 1.2, -0.42]], { base: () => y });
  S.dark.sweep(EVEN, [[GLASS - 0.12, 4.8], [GLASS - 0.12, 5.22], [GLASS + 0.14, 5.22], [GLASS + 0.14, 4.8], [GLASS - 0.12, 4.8]]);
  for (let k = -5; k < FINS / 2 * 4; k += 2) if (Math.abs(fromAxis(k + 1)) < 6) { const s0 = half(k), s1 = half(k + 2); S.dark.bar(at(s0, 0, GLASS, 2.92), at(s1, 0, GLASS, 2.92), 0.16, 0.1); } else { const s0 = half(k), s1 = half(k + 2); S.dark.bar(at(s0, 0, GLASS, 0.05), at(s1, 0, GLASS, 0.05), 0.2, 0.1); }

  for (const k of AXES) { const s = half(k);                                                     // the ridge-shaped reveals of the entrances
    for (let i = 1; i < PORTAL.length; i++) { const [a0, y0] = PORTAL[i - 1], [a1, y1] = PORTAL[i], p = (a, y, d) => at(s, a, d, y), d0 = GLASS + 0.12, d1 = FACADE.d + 2.5, n = 6;
      for (let j = 0; j < n; j++) { const e0 = lerp(d0, d1, j / n), e1 = lerp(d0, d1, (j + 1) / n), fold = q => (q % 2 ? 0.07 : 0), g = q => [0.95, 0.75, 0.5, 0.3, 0.18, 0.1, 0.05][q];
        S.fins.quad(p(a1, y1 + fold(j), e0), p(a0, y0 + fold(j), e0), p(a0, y0 + fold(j + 1), e1), p(a1, y1 + fold(j + 1), e1), null, [g(j), g(j), g(j + 1), g(j + 1)], 0.6); }
      S.fins.quad(p(a1, y1 - 0.02, d1), p(a0, y0 - 0.02, d1), p(a0, y0 + 0.34, d1), p(a1, y1 + 0.34, d1), null, [0.1, 0.1, 0.1, 0.1], 0.5);
      S.fins.quad(p(a0, y0 + 0.34, d0), p(a1, y1 + 0.34, d0), p(a1, y1 + 0.34, d1), p(a0, y0 + 0.34, d1), null, [0.4, 0.4, 0.05, 0.05], 0.5);
      S.lines.bar(p(a0, y0 - 0.1, GLASS + 0.3), p(a1, y1 - 0.1, GLASS + 0.3), 0.07, 0.05); } }

  // --- ground-floor foyer ring: the glass front to the players' ring ---------------------------------------------------
  const hall = (d, y) => 0.55 + 0.3 * Math.cos((d - 50) / 4 * TAU) * (y > 2 ? 1 : 0.4) - 0.2 * smooth(58, 62, d);
  const round = x => { const t = x / ringLength(FACADE.d), i = Math.ceil(x / (2 * BAY)); return [station(t), ...QUARTER.slice(i, QUARTER.length - i + 1), station(1 - t)]; };       // the ring without |a| < x on the main side
  const F0 = FOYER.d + 0.6, floorL = { uv: 'world', level: d => 0.8 * hall(d, 0) + 0.1, warm: 0.45 }, ceilL = { level: d => 0.45 * hall(d, 5) + 0.12, warm: 0.5 };
  for (const [sts, ds, closed] of [[round(CORE.x), [F0, 48.5, 50, 51.2, CORE.d], false], [QUARTER, [CORE.d, 54, 56, 58, 60, GLASS + 0.14], true]]) {
    S.floor.sweep(sts, ds.map(d => [d, 0]), { ...floorL, closed }); S.ceiling.sweep(sts, ds.map(d => [Math.min(d, GLASS), FOYER.h]).reverse(), { ...ceilL, closed }); S.concrete.sweep(sts, [ds[0], Math.min(ds[ds.length - 1], GLASS - 0.1)].map(d => [d, 5.2]), { uv: 'world', closed }); }
  for (const d of [50, 54, 58]) S.strips.sweep(d < CORE.d ? round(CORE.x + 0.3) : QUARTER, [[d + 0.06, 4.985], [d - 0.06, 4.985]], { closed: d > CORE.d });
  const panel = (s0, a0, s1, a1, y0, y1) => { const u = (s0.t * FINS) * BAY, l = Math.hypot(...sub(at(s0, a0, FOYER.d + 0.65, 0), at(s1, a1, FOYER.d + 0.65, 0))); S.wall.quad(at(s1, a1, FOYER.d + 0.65, y0), at(s0, a0, FOYER.d + 0.65, y0), at(s0, a0, FOYER.d + 0.65, y1), at(s1, a1, FOYER.d + 0.65, y1), [u + l, y0, u, y1], [y0, y0, y1, y1].map(y => 0.25 + 0.6 * (y / 5) ** 2), 0.3);
    S.wall.quad(at(s0, a0, FOYER.d + 0.35, y0), at(s1, a1, FOYER.d + 0.35, y0), at(s1, a1, FOYER.d + 0.35, y1), at(s0, a0, FOYER.d + 0.35, y1), [u, y0, u + l, y1], [0.3, 0.3, 0.3, 0.3], 0.3); };
  for (let k = 0; k < FINS * 2; k += 2) { const a = fromAxis(k), b = a + BAY, s0 = half(k), s1 = half(k + 2), main = k < FINS / 4 || k > FINS * 7 / 4, D = main ? CORE.x : FOYER.door;
    if (Math.abs(fromAxis(k + 1)) > D + BAY) panel(s0, 0, s1, 0, 0, FOYER.h);
    else { const ax = half(k - Math.round(a * 2 / BAY)); if (b > D) panel(ax, Math.max(a, D), ax, b, 0, FOYER.h); if (a < -D) panel(ax, a, ax, Math.min(b, -D), 0, FOYER.h); if (!main && b > -D && a < D) panel(ax, Math.max(a, -D), ax, Math.min(b, D), FOYER.doorH, FOYER.h); } }
  for (const k of AXES.slice(1)) { const s = half(k), D = FOYER.door; S.fins.colour = [0.8, 0.8, 0.8]; for (const e of [-1, 1]) S.fins.sbox(s, e * D - 0.14, e * D + 0.14, FOYER.d + 0.2, FOYER.d + 0.85, 0, FOYER.doorH + 0.14, 'yY', 0.22, 0.5); S.fins.sbox(s, -D - 0.14, D + 0.14, FOYER.d + 0.2, FOYER.d + 0.85, FOYER.doorH - 0.14, FOYER.doorH + 0.14, '', 0.22, 0.5); }
  // Only the main stand has rooms behind this wall; on the other three sides stand closed bronze doors.
  for (const k of AXES.slice(1)) { const s = half(k), D = FOYER.door - 0.14, H = FOYER.doorH - 0.14, d = FOYER.d + 0.56, n = 6, w = 2 * D / n;
    for (let i = 0; i < n; i++) { const a = -D + i * w, c = i % 2 ? 0.94 : 1; S.fins.colour = [c, c, c]; S.fins.quad(at(s, a + w - 0.012, d, 0.02), at(s, a + 0.012, d, 0.02), at(s, a + 0.012, d, H), at(s, a + w - 0.012, d, H), null, [0.3, 0.3, 0.5, 0.5], 0.5);
      for (let j = 1; j < 6; j++) S.fins.sbox(s, a + j * w / 6 - 0.03, a + j * w / 6 + 0.03, d, d + 0.045, 0.3, H - 0.25, 'z', 0.34, 0.5); const h = a + (i % 2 ? 0.14 : w - 0.14); S.iron.tube([at(s, h, d + 0.09, 0.8), at(s, h, d + 0.09, 1.5)], 0.02, 6); }
    S.dark.quad(at(s, D, d - 0.03, 0), at(s, -D, d - 0.03, 0), at(s, -D, d - 0.03, H), at(s, D, d - 0.03, H)); }
  S.fins.colour = [1, 1, 1];

  // --- roof ----------------------------------------------------------------------------------------------------------
  const inner = ROOF.inner, outer = ROOF.outer, span = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));
  const washed = (x, y, z, nx, ny) => { const d = depthAt(x, z); return [clamp((0.3 + 0.7 * Math.max(0, -ny)) * (0.95 - 0.62 * smooth(4, 60, d)) + 0.12), 0.12 + 0.55 * smooth(18, 60, d)]; };   // light thrown back by pitch and stands
  const flat = d => span(d[0], d[1], d[2]).map(v => [v, 0]);
  S.deck.sweep(EVEN, flat([SOLID, outer + 0.3, 14]), { base: roofY });                                                         // upper skin
  S.deck.sweep(EVEN, flat([outer + 0.3, SOLID, 14]), { base: (s, d) => roofY(s, d) - 0.3 });                                   // lower skin, seen from the stands
  S.sheet.sweep(EVEN, flat([inner + 0.7, SOLID, 7]), { base: (s, d) => roofY(s, d) - 0.06 });
  const roofBox = (soup, sts, d0, d1, h0, h1) => soup.sweep(sts, [[d0, h0], [d0, h1], [d1, h1], [d1, h0], [d0, h0]], { base: (s, d) => roofY(s, (d0 + d1) / 2) });
  roofBox(S.rig, QUARTER, SOLID - 0.35, SOLID + 0.25, -0.62, 0.12);                                                            // gutters: between the skins, and at the eave
  roofBox(S.dark, EVEN, outer + 0.1, outer + 0.5, -0.75, 0.25);
  // inner edge: bronze fascia, light line, tension ring of two ropes with struts
  S.fins.colour = [0.92, 0.92, 0.92]; S.fins.sweep(EVEN, [[inner + 0.75, -0.95], [inner, -0.75], [inner, 0.22], [inner + 0.75, 0.22], [inner + 0.75, -0.95]], { base: s => roofY(s, inner), level: () => 0.12, warm: 0.4 }); S.fins.colour = [1, 1, 1];
  S.lines.sweep(EVEN, [[inner + 0.32, -0.93], [inner + 0.22, -0.9]], { base: s => roofY(s, inner) });
  const ringTube = (soup, d, h, r, n, sts = QUARTER) => soup.tube(sts.map(s => at(s, 0, d, roofY(s, d) + h)), r, n, true);
  ringTube(S.steel, inner + 1.1, -0.62, 0.2, 8); ringTube(S.steel, inner + 1.5, -1.95, 0.26, 8); ringTube(S.steel, inner + 2.7, -0.62, 0.13, 6);
  for (let k = 0; k < FINS * 2; k += 8) { const s = half(k), s1 = half(k + 4), s2 = half(k + 8), p = (q, d, h) => at(q, 0, d, roofY(q, d) + h), lo = p(s1, inner + 1.5, -1.95); for (const q of [p(s, inner + 1.1, -0.62), p(s2, inner + 1.1, -0.62), p(s, inner + 2.7, -0.62), p(s2, inner + 2.7, -0.62)]) S.steel.tube([q, lo], 0.055, 4); S.steel.tube([p(s, inner + 1.1, -0.62), p(s, inner + 2.7, -0.62)], 0.05, 4); }
  // trusses: two upper chords, one lower, three-dimensional lacing; half-way between them a lighter flat truss
  const depth = d => 1.35 + (ROOF.thickness - 0.95 - 1.35) * smooth(inner, 40, d), wide = d => lerp(0.42, 1.0, clamp((d - inner) / 50)), sides = low ? 4 : 5;
  const nodes = span(inner + 1.5, COLUMN, 14), Yt = (s, d) => roofY(s, d) - 0.66, TR = FINS * 2 / ROOF.trusses;
  for (let j = 0; j < ROOF.trusses; j++) {
    const s = half(j * TR + TR / 2), L = nodes.map(d => at(s, -wide(d), d, Yt(s, d))), R = nodes.map(d => at(s, wide(d), d, Yt(s, d))), B = nodes.map(d => at(s, 0, d, Yt(s, d) - depth(d)));
    S.steel.tube(L, 0.115, sides); S.steel.tube(R, 0.115, sides); S.steel.tube(B, 0.17, sides);
    for (let i = 0; i < nodes.length; i++) { S.steel.tube([L[i], R[i]], 0.05, 3); S.steel.tube([L[i], B[i]], 0.06, 4); S.steel.tube([R[i], B[i]], 0.06, 4); if (i) { S.steel.tube([L[i], B[i - 1]], 0.055, 3); S.steel.tube([R[i], B[i - 1]], 0.055, 3); } }
    const q = half(j * TR), U = nodes.map(d => at(q, 0, d, Yt(q, d))), V = nodes.map(d => at(q, 0, d, Yt(q, d) - depth(d) * 0.52));
    for (let i = 1; i < nodes.length; i++) { S.steel.bar(U[i - 1], U[i], 0.2, 0.22); S.steel.tube([V[i - 1], V[i]], 0.075, 5); S.steel.tube([i % 2 ? U[i - 1] : V[i - 1], i % 2 ? V[i] : U[i]], 0.045, 4); }
    // columns: one foot, two legs, up to the ring beam
    const foot = d => at(s, 0, d, 0), y = 0.95; for (const e of [-1, 1]) { const h = half(j * TR + TR / 2 + e * 4); S.iron.tube([foot(COLUMN), at(h, 0, COLUMN, roofY(h, COLUMN) - 2.2)], 0.3, low ? 6 : 10, false, 0.24); }
    S.concrete.sbox(s, -0.6, 0.6, COLUMN - 0.5, COLUMN + 0.5, 0, 0.5, 'y'); S.iron.tube([at(s, 0, 54, 0), at(s, 0, 54, FOYER.h)], 0.32, low ? 8 : 14);
    const c = at(s, 0, 54, 0); colliders.block(c[0] - 0.3, c[0] + 0.3, 0, FOYER.h, c[2] - 0.3, c[2] + 0.3); const f = at(s, 0, COLUMN, 0); colliders.block(f[0] - 0.5, f[0] + 0.5, 0, FOYER.h, f[2] - 0.5, f[2] + 0.5);
  }
  roofBox(S.steel, QUARTER, COLUMN - 0.45, COLUMN + 0.45, -2.6, -1.2);                                                        // ring beam on the columns
  const purlins = low ? 9 : 17; for (let i = 0; i < purlins; i++) { const d = lerp(inner + 3.4, COLUMN - 1.6, i / (purlins - 1)); S.steel.sweep(QUARTER, [[d + 0.07, -0.3], [d + 0.07, -0.55], [d - 0.07, -0.55], [d - 0.07, -0.3]], { base: roofY }); }
  for (let k = 0; k < FINS * 2; k += 2) { const s = half(k), ds = span(inner + 0.8, SOLID - 0.4, 4); for (let i = 1; i < ds.length; i++) S.steel.bar(at(s, 0, ds[i - 1], roofY(s, ds[i - 1]) - 0.17), at(s, 0, ds[i], roofY(s, ds[i]) - 0.17), 0.07, 0.2, UP, 'zZY'); }
  for (let j = 0; j < ROOF.trusses; j++) for (const [d0, d1] of [[8, 20], [28, 40], [44, 56]]) for (const e of [0, 1]) { const k = j * TR + e * TR / 2, a = half(k), b = half(k + TR / 2), p = (s, d) => at(s, 0, d, roofY(s, d) - 0.6); S.steel.tube([p(a, d0), p(b, d1)], 0.03, 3); S.steel.tube([p(b, d0), p(a, d1)], 0.03, 3); }
  // catwalk under the trusses, with rails
  const walk = [inner + 5.6, inner + 6.7], walkY = (s) => roofY(s, walk[0]) - 3.15;
  S.rig.sweep(QUARTER, [[walk[0], -0.12], [walk[0], 0], [walk[1], 0], [walk[1], -0.12], [walk[0], -0.12]], { base: walkY });
  for (const d of walk) { for (const h of [0.55, 1.1]) S.steel.tube(QUARTER.map(s => at(s, 0, d, walkY(s) + h)), 0.025, 3, true); for (const s of QUARTER) S.steel.tube([at(s, 0, d, walkY(s)), at(s, 0, d, walkY(s) + 1.1)], 0.022, 3); }
  for (let k = 0; k < FINS * 2; k += 8) { const s = half(k); for (const d of walk) S.steel.tube([at(s, 0, d, walkY(s) + 1.1), at(s, 0, d, roofY(s, d) - 0.5)], 0.03, 4); }
  // flood light banks and line arrays of loudspeakers under the edge
  const BANKS = 44; for (let i = 0; i < BANKS; i++) {
    const s = station((i + 0.5) / BANKS, 6), d = inner + 3.6, y = roofY(s, d) - 2.55, e = 0.92, T = [s.tx, 0, s.tz], F = [-s.nx * Math.cos(e), -Math.sin(e), -s.nz * Math.cos(e)], V = [-s.nx * Math.sin(e), Math.cos(e), -s.nz * Math.sin(e)], c = at(s, 0, d, y), k = (v, q) => v.map(z => z * q);
    for (let q = -3; q < 3; q++) for (const r of [-0.5, 0.5]) { const m = add(add(c, T, (q + 0.5) * 0.7), V, r * 0.74); S.rig.box(m, k(T, 0.31), k(V, 0.32), k(F, 0.11), ''); const f = add(m, F, 0.122), t = k(T, 0.27), v = k(V, 0.28), sg = dot(cross(t, v), F) > 0 ? 1 : -1; S.lens.quad(add(add(f, t, -sg), v, -1), add(add(f, t, sg), v, -1), add(add(f, t, sg), v, 1), add(add(f, t, -sg), v, 1), [0, 0, 1, 1]); }
    for (const r of [-0.78, 0, 0.78]) S.steel.bar(add(add(add(c, V, r), F, -0.17), T, -2.2), add(add(add(c, V, r), F, -0.17), T, 2.2), 0.07, 0.07, UP, '');
    for (const a of [-1.9, 1.9]) S.steel.tube([add(add(c, T, a), F, -0.17), at(s, a, d + 0.9, roofY(s, d) - 0.5)], 0.045, 4);
    if (i % 2 === 0) { const h = station((i + 1) / BANKS, 6); let p = at(h, 0, inner + 3.2, roofY(h, inner + 3.2) - 1.7), tilt = 0.08; S.steel.tube([add(p, UP, 1.2), p], 0.04, 4);
      for (let b = 0; b < 9; b++) { tilt += 0.085; const f = [-h.nx * Math.cos(tilt), -Math.sin(tilt), -h.nz * Math.cos(tilt)], v = [-h.nx * Math.sin(tilt), Math.cos(tilt), -h.nz * Math.sin(tilt)]; p = add(p, v, -0.36); S.rig.box(p, [h.tx * 0.55, 0, h.tz * 0.55], v.map(z => z * 0.165), f.map(z => z * 0.27)); } }
  }
  // sun panels on the upper skin, one field to a bay, more of them on the sunny side
  for (let j = 0; j < ROOF.trusses; j++) { if (half(j * TR + TR).nz < -0.75) continue; for (let r = 0; r < 5; r++) for (let q = 1; q < 7; q++) { const k = j * TR + TR / 2 + q * 2, d0 = 32 + r * 4.6, d1 = d0 + 4.2, p = (s, a, d) => at(s, a, d, roofY(s, d) + 0.28), s0 = half(k), s1 = half(k + 2); S.pv.quad(p(s0, 0.1, d0), p(s1, -0.1, d0), p(s1, -0.1, d1), p(s0, 0.1, d1), [0, 0, 1, 2]); } }

  // --- forecourt -----------------------------------------------------------------------------------------------------
  const bands = [GLASS + 0.14, 67.5, 68.3, 76, 76.6, 88, 88.6, 100, 100.6, 116, 116.6, 126, 126.6, 137, 137.6, 153, 153.6, 168, 168.6, EDGE + 0.5], darkStone = [0.56, 0.55, 0.55], lightStone = [1.04, 1.03, 1.0];
  S.ground.sweep(QUARTER, bands.map(d => [d, 0]), { uv: 'world', shade: e => e === 0 ? [0.8, 0.79, 0.78] : e % 2 ? darkStone : lightStone });
  const range = (k0, k1, step = 4) => { const out = []; for (let k = k0; k < k1; k += step) out.push(half(k)); out.push(half(k1)); return out; };
  const beds = [], bed = (k0, k1, d0, d1) => { beds.push([k0, k1, d0, d1]); const sts = range(k0, k1), y = 0.14;
    S.grass.sweep(sts, span(d0 + 0.2, d1 - 0.2, 2).map(d => [d, y]), { closed: false, uv: 'world' }); S.concrete.sweep(sts, [[d0, 0], [d0, y + 0.02], [d0 + 0.2, y + 0.02], [d0 + 0.2, y], [null], [d1 - 0.2, y], [d1 - 0.2, y + 0.02], [d1, y + 0.02], [d1, 0]].map(p => p[0] === null ? [null, 0] : p), { closed: false });
    for (const [s, e] of [[sts[0], -1], [sts[sts.length - 1], 1]]) S.concrete.sbox(s, e > 0 ? 0 : -0.2, e > 0 ? 0.2 : 0, d0, d1, 0, y + 0.02, 'y');
    for (let i = 1; i < sts.length; i++) { const c = [at(sts[i - 1], 0, d0, 0), at(sts[i], 0, d0, 0), at(sts[i], 0, d1, 0), at(sts[i - 1], 0, d1, 0)]; colliders.floor(c.map(p => [p[0], p[2]]), y); } };
  const Q = FINS / 2; for (let q = 0; q < 4; q++) { const o = q * Q; bed(o + 12, o + 68, 102, 114); bed(o + 76, o + 132, 102, 114); bed(o + 12, o + 44, 139, 151); bed(o + 100, o + 132, 139, 151); bed(o + 54, o + 90, 142, 154); }
  // hedge along the edge, bollards where the four paths leave
  S.grass.colour = [0.42, 0.5, 0.4]; for (let q = 0; q < 4; q++) { const sts = range(q * Q + 8, q * Q + Q - 8); S.grass.sweep(sts, [[EDGE - 1.6, 0], [EDGE - 1.5, 1.15], [EDGE - 0.4, 1.15], [EDGE - 0.3, 0]], { closed: false }); for (const [s, e] of [[sts[0], 0.02], [sts[sts.length - 1], -0.02]]) S.grass.sbox(s, Math.min(e, 0), Math.max(e, 0), EDGE - 1.55, EDGE - 0.35, 0, 1.13, 'y');
    for (let a = -10; a <= 10; a += 1.25) S.iron.tube([at(half(q * Q), a, EDGE - 1, 0), at(half(q * Q), a, EDGE - 1, 0.95), at(half(q * Q), a, EDGE - 1, 0.97)], 0.085, 8, false, 0.07); } S.grass.colour = [1, 1, 1];

  /** Instances from [{ p: [x, y, z], yaw, s, c }]. */
  const place = (parent, geometry, material, list, quarters = false) => {
    if (quarters) { for (const i of [0, 1, 2, 3]) place(parent, geometry, material, list.filter(e => (e.p[0] > 0) + 2 * (e.p[2] > 0) === i)); return null; }                         // four sets, so that the view can leave some out
     const m = new THREE.InstancedMesh(geometry, material, list.length), o = new THREE.Object3D(), c = new THREE.Color(); list.forEach((e, i) => { o.position.set(...e.p); o.rotation.set(0, e.yaw || 0, 0); if (e.s?.length) o.scale.set(...e.s); else o.scale.setScalar(e.s || 1); o.updateMatrix(); m.setMatrixAt(i, o.matrix); if (e.c) m.setColorAt(i, c.setRGB(...e.c)); }); m.computeBoundingSphere(); m.matrixAutoUpdate = false; m.receiveShadow = true; parent.add(m); return m; };
  const outward = s => Math.atan2(s.nx, s.nz), blobs = [], blob = (p, rx, rz = rx, yaw = 0) => blobs.push({ p: [p[0], (p[1] || 0) + 0.03, p[2]], yaw, s: [rx, 1, rz] });
  const fence = (pts, y0, y1) => pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; colliders.wall(p[0], p[2], q[0], q[2], y0, y1); });

  // trees
  const rt = rng(51), trees = [], tree = (s, a, d, y) => { if (Math.abs(rt()) < 0.04) return; const p = at(s, a + (rt() - 0.5) * 1.4, d + (rt() - 0.5) * 1.2, y), k = 0.82 + 0.45 * rt(), g = 0.8 + 0.35 * rt(), w = rt(); trees.push({ p, yaw: rt() * TAU, s: [k * (0.92 + 0.16 * rt()), k * (0.92 + 0.25 * rt()), k], c: [g * (0.9 + 0.35 * w), g, g * (0.95 - 0.2 * w)] }); blob(p, 2.9 * k); colliders.block(p[0] - 0.18, p[0] + 0.18, 0, 4, p[2] - 0.18, p[2] + 0.18); };
  for (const [k0, k1, d0, d1] of beds) { const w = d0 > 110 ? 11 : 8, len = (k1 - k0) * BAY / 2; for (let row = 0; row < 2; row++) for (let k = k0 + 2 + row * w / 2; k < k1 - 1; k += w * (half(Math.round(k)).A !== half(Math.round(k) + 1).A ? 0.62 : 1)) tree(half(Math.round(k)), 0, lerp(d0, d1, row ? 0.75 : 0.25), 0.14); }
  for (let i = 0; i < 100; i++) { const s = station((i + 0.5) / 100, 175); if (Math.min(Math.abs(s.cx + s.nx * 189), Math.abs(s.cz + s.nz * 189)) > 16) tree(s, 0, 175, 0); }
  { const wood = new Soup(), crown = new Soup(), r = rng(52), cards = low ? 26 : 42; wood.tube([[0, 0, 0], [0.05, 1.5, 0.02], [0.1, 4.4, 0.05]], 0.17, 6, false, 0.06);
    for (let i = 0; i < 4; i++) { const a = i * 1.7 + 0.4, q = 1.2 + 0.4 * r(); wood.tube([[0, 2.2 + i * 0.35, 0], [Math.cos(a) * q * 0.6, 3.2 + i * 0.4, Math.sin(a) * q * 0.6], [Math.cos(a) * q * 1.1, 4.4 + i * 0.35, Math.sin(a) * q * 1.1]], 0.07, 3, false, 0.02); }
    for (let i = 0; i < cards; i++) { const y = 1 - 2 * (i + 0.5) / cards, a = i * 2.39996, q = Math.sqrt(1 - y * y), f = 0.62 + 0.36 * r(), o = [q * Math.cos(a), y, q * Math.sin(a)], c = [o[0] * 2.25 * f, 5.0 + o[1] * 2.2 * f, o[2] * 2.25 * f], size = 0.95 + 0.4 * r();
      const f2 = unit(add(o, [r() - 0.5, r() - 0.5, r() - 0.5], 1.15)), u = unit(cross(f2, unit([r() - 0.5, r() - 0.5, r() - 0.5]))), v = cross(f2, u), nn = unit([o[0], o[1] * 0.8 + 0.35, o[2]]), b = crown.count;
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([i2, j2]) => { const p = add(add(c, u, i2 * size), v, j2 * size); crown.vert(p, unit(add(nn, unit(sub(p, [0, 4.6, 0])), 0.8)), (i2 + 1) / 2, (j2 + 1) / 2); }); crown.tris(b, b + 1, b + 2, b + 3); }
    const bark = M.concrete.clone(); bark.color = new THREE.Color(0x7a6650); const tint = trees.map(t => ({ ...t, c: null }));
    place(forecourt, wood.geometry(THREE), bark, tint, true); place(forecourt, crown.geometry(THREE), leaves, trees, true); }

  // lamps: a mast with a flat ring head; every second one along the paths carries a banner in the colours of the house
  const lamps = [], posts = []; for (const [d, n] of [[79, 32], [122, 36], [160, 40]]) for (let i = 0; i < n; i++) posts.push([station((i + 0.5) / n, d), 0, d]);
  for (const k of AXES) for (const d of [98, 110, 134, 146, 172]) for (const a of [-9.5, 9.5]) posts.push([half(k), a, d]);                // an avenue to every entrance
  for (const [s, a, d] of posts) { const p = at(s, a, d, 0); lamps.push({ p, yaw: outward(s) }); pools.push([p[0], p[2], d > 150 ? 25 : 20]); blob(p, 0.6); colliders.block(p[0] - 0.12, p[0] + 0.12, 0, 4, p[2] - 0.12, p[2] + 0.12); }
  { const mast = new Soup(), head = new Soup(); mast.tube([[0, 0, 0], [0, 0.5, 0], [0, 0.52, 0]], 0.13, 8, false, 0.12); mast.tube([[0, 0.5, 0], [0, 7.2, 0]], 0.075, 8, false, 0.05); mast.tube([[0, 7.18, 0], [0, 7.2, 0]], 0.62, 14, false, 0.62);
    mast.tube([[0, 7.2, 0], [0, 7.26, 0]], 0.62, 14, false, 0.02); const b = head.count; head.vert([0, 7.185, 0], [0, -1, 0], 0, 0); for (let i = 0; i <= 14; i++) head.vert([0.56 * Math.cos(i / 14 * TAU), 7.185, 0.56 * Math.sin(i / 14 * TAU)], [0, -1, 0], 0, 0); for (let i = 0; i < 14; i++) head.i.push(b, b + 1 + i, b + 2 + i);
    place(forecourt, mast.geometry(THREE), M.steelDark, lamps); place(forecourt, head.geometry(THREE), heads, lamps); }
  const banner = canvasTexture(128, 320, (g, w, h) => { const c = '#' + COLORS.seat.toString(16).padStart(6, '0'), a = '#' + COLORS.accent.toString(16); g.fillStyle = c; g.fillRect(0, 0, w, h); const line = (y0, seed, col, fill) => { const r = rng(seed); g.beginPath(); g.moveTo(-4, y0); for (let x = 0; x <= w; x += 16) g.lineTo(x, y0 - 34 * (1 - Math.abs(Math.sin(x / 30 + seed))) - 8 * r()); g.lineTo(w + 4, h); g.lineTo(-4, h); g.closePath(); g.fillStyle = fill; g.fill(); g.strokeStyle = col; g.lineWidth = 3; g.stroke(); };
    g.fillStyle = a; g.beginPath(); g.arc(w * 0.6, h * 0.55, 25, 0, TAU); g.fill(); line(h * 0.66, 3, '#f3e4c4', '#0d3f4c'); line(h * 0.78, 5, '#d8c79f', '#0a323d'); line(h * 0.9, 8, a, '#072731'); g.fillStyle = '#f6efe0'; g.font = `600 50px "Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif`; g.textAlign = 'center'; g.fillText('云', w / 2, 66); g.fillText('脊', w / 2, 126); });
  { const g = new Soup(); g.quad([0.1, 3.2, 0], [1.0, 3.2, 0], [1.0, 5.6, 0], [0.1, 5.6, 0], [0, 0, 1, 1]); g.tube([[0.05, 5.62, 0], [1.02, 5.62, 0]], 0.015, 4); g.tube([[0.05, 3.18, 0], [1.02, 3.18, 0]], 0.015, 4); const m = new THREE.MeshStandardMaterial({ map: banner, side: THREE.DoubleSide, roughness: 0.9, emissiveMap: banner, emissive: 0xffffff }); follow(m, 'emissiveIntensity', 0, 0.25, 0.3); place(forecourt, g.geometry(THREE), m, lamps.filter((_, i) => i % 2 === 0)); }

  // benches along the first beds, facing the building
  const benches = []; for (const [k0, k1, d0] of beds) if (d0 === 102) for (let k = k0 + 5; k < k1 - 2; k += 9) benches.push({ s: half(k), d: d0 - 0.95 });
  { const wood = new Soup(), iron = new Soup(), Z = [0, 0, 1]; for (const z of [-0.2, -0.05, 0.1]) wood.box([0, 0.45, z], [0.95, 0, 0], [0, 0.022, 0], [0, 0, 0.062]); for (const y of [0.62, 0.77]) wood.box([0, y, 0.215 + (y - 0.6) * 0.25], [0.95, 0, 0], [0, 0.06, 0], [0, 0, 0.018]);
    for (const x of [-0.7, 0.7]) { iron.box([x, 0.21, -0.05], [0.03, 0, 0], [0, 0.21, 0], [0, 0, 0.2]); iron.box([x, 0.62, 0.25], [0.025, 0, 0], [0, 0.24, 0.06], [0, 0, 0.02]); }
    const list = benches.map(({ s, d }) => ({ p: at(s, 0, d, 0), yaw: outward(s) })); place(forecourt, wood.geometry(THREE), M.wood, list); place(forecourt, iron.geometry(THREE), M.steelDark, list);
    for (const { s, d } of benches) { blob(at(s, 0, d, 0), 1.5, 0.75, outward(s)); fence([at(s, -0.95, d - 0.27, 0), at(s, 0.95, d - 0.27, 0), at(s, 0.95, d + 0.3, 0), at(s, -0.95, d + 0.3, 0)], 0, 0.9); } }

  // bicycle stands: rows of hoops, some taken
  const hoops = [], bikes = [], rb = rng(61); for (let q = 0; q < 4; q++) for (const k of [22, 122]) { const s = half(q * Q + k), n = 11; for (let i = 0; i < n; i++) { const a = (i - (n - 1) / 2) * 0.95; hoops.push({ p: at(s, a, 94, 0), yaw: outward(s) }); if (rb() < 0.5) bikes.push({ p: at(s, a + 0.17, 94 + (rb() - 0.5) * 0.3, 0), yaw: outward(s) + (rb() < 0.5 ? Math.PI : 0) + (rb() - 0.5) * 0.08, c: [[0.75, 0.28, 0.16], [0.16, 0.42, 0.48], [0.85, 0.84, 0.8], [0.12, 0.13, 0.15], [0.86, 0.6, 0.2]][Math.floor(rb() * 5)] }); }
    blob(at(s, 0, 94, 0), n * 0.55, 1.5, outward(s)); fence([at(s, -n * 0.5, 93.2, 0), at(s, n * 0.5, 93.2, 0), at(s, n * 0.5, 94.8, 0), at(s, -n * 0.5, 94.8, 0)], 0, 1); }
  { const g = new Soup(); g.tube([[0, 0, -0.4], [0, 0.62, -0.4], [0, 0.78, -0.27], [0, 0.78, 0.27], [0, 0.62, 0.4], [0, 0, 0.4]], 0.028, 6); place(forecourt, g.geometry(THREE), M.steel, hoops);
    if (!low) { const b = new Soup(), wheel = z => Array.from({ length: 14 }, (_, i) => [0, 0.34 + 0.32 * Math.sin(i / 14 * TAU), z + 0.32 * Math.cos(i / 14 * TAU)]); b.colour = [0.1, 0.1, 0.1]; for (const z of [-0.52, 0.52]) { b.tube(wheel(z), 0.02, 4, true); for (let i = 0; i < 4; i++) { const a = i * TAU / 8; b.bar([0, 0.34 - 0.3 * Math.sin(a), z - 0.3 * Math.cos(a)], [0, 0.34 + 0.3 * Math.sin(a), z + 0.3 * Math.cos(a)], 0.006, 0.006, [1, 0, 0]); } }
      b.box([0, 0.96, -0.2], [0.07, 0, 0], [0, 0.03, 0], [0, 0, 0.13]); b.tube([[-0.28, 1.02, 0.3], [0, 1.04, 0.4], [0.28, 1.02, 0.3]], 0.015, 4); b.tube([[0, 0.86, 0.36], [0, 1.04, 0.4]], 0.014, 4); b.colour = [1, 1, 1];
      const J = { bb: [0, 0.3, -0.06], seat: [0, 0.92, -0.2], head: [0, 0.88, 0.36], fork: [0, 0.68, 0.41], rear: [0, 0.34, -0.52], front: [0, 0.34, 0.52] }; for (const [p, q2, r] of [['bb', 'seat', 0.026], ['bb', 'fork', 0.032], ['seat', 'head', 0.026], ['bb', 'rear', 0.017], ['seat', 'rear', 0.015], ['head', 'front', 0.022]]) b.tube([J[p], J[q2]], r, 5);
      place(forecourt, b.geometry(THREE, { colours: true }), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.2 }), bikes); } }

  // ticket gates on the four paths: pedestals with open lanes under a folded canopy
  for (const k of AXES) { const s = half(k), n = 10, w = 1.3, half0 = (n - 1) * w / 2, ridgeY = [3.55, 4.15, 3.7, 4.75, 3.9, 4.4, 3.6];
    for (let i = 0; i < n; i++) { const a = i * w - half0; S.iron.sbox(s, a - 0.13, a + 0.13, GATE - 0.65, GATE + 0.65, 0.06, 0.98, 'yY'); S.dark.sbox(s, a - 0.15, a + 0.15, GATE - 0.68, GATE + 0.68, 0.98, 1.03); S.dark.sbox(s, a - 0.11, a + 0.11, GATE - 0.62, GATE + 0.62, 0, 0.06, 'yY'); S.lines.sbox(s, a - 0.06, a + 0.06, GATE + 0.4, GATE + 0.52, 1.03, 1.036, 'y');
      if (i < n - 1) S.iron.tube([at(s, a + 0.13, GATE - 0.1, 0.8), at(s, a + 0.36, GATE - 0.1, 0.78)], 0.018, 5); fence([at(s, a - 0.15, GATE - 0.68, 0), at(s, a + 0.15, GATE - 0.68, 0), at(s, a + 0.15, GATE + 0.68, 0), at(s, a - 0.15, GATE + 0.68, 0)], 0, 1.03); blob(at(s, a, GATE, 0), 0.45, 1, outward(s)); }
    const X = ridgeY.map((_, i) => lerp(-half0 - 1.6, half0 + 1.6, i / (ridgeY.length - 1))), g0 = [0.16, 0.16, 0.16, 0.16];
    for (let i = 1; i < X.length; i++) { const p = (j, d, y) => at(s, X[j], d, ridgeY[j] + y), d0 = GATE - 2.3, d1 = GATE + 2.3; S.fins.quad(p(i, d0, 0), p(i - 1, d0, 0), p(i - 1, d1, 0), p(i, d1, 0), null, [0.5, 0.5, 0.5, 0.5], 0.5); S.fins.quad(p(i - 1, d0, 0.14), p(i, d0, 0.14), p(i, d1, 0.14), p(i - 1, d1, 0.14)); S.fins.quad(p(i, d1, 0), p(i - 1, d1, 0), p(i - 1, d1, 0.14), p(i, d1, 0.14), null, g0); S.fins.quad(p(i - 1, d0, 0), p(i, d0, 0), p(i, d0, 0.14), p(i - 1, d0, 0.14), null, g0); S.lines.bar(p(i - 1, GATE, -0.03), p(i, GATE, -0.03), 0.08, 0.04); }
    for (const e of [-1, 1]) { S.fins.sbox(s, e * (half0 + 1.6) - 0.02, e * (half0 + 1.6) + 0.02, GATE - 2.3, GATE + 2.3, (e < 0 ? ridgeY[0] : ridgeY[6]), (e < 0 ? ridgeY[0] : ridgeY[6]) + 0.14); for (const d of [GATE - 1.5, GATE + 1.5]) { const a = e * (half0 + 0.9), q = at(s, a, d, 0); S.iron.tube([q, at(s, a, d, 3.75)], 0.09, 10); colliders.block(q[0] - 0.1, q[0] + 0.1, 0, 3, q[2] - 0.1, q[2] + 0.1); }
      for (let i = 0; i < 8; i++) { const a = e * (half0 + 1.7 + i * 1.2); S.iron.tube([at(s, a, GATE, 0), at(s, a, GATE, 1.15)], 0.03, 5); if (i) for (const y of [0.35, 0.75, 1.12]) S.iron.tube([at(s, a, GATE, y), at(s, a - e * 1.2, GATE, y)], 0.018, 4); } const f0 = at(s, e * (half0 + 1.7), GATE, 0), f1 = at(s, e * (half0 + 10.1), GATE, 0); colliders.wall(f0[0], f0[2], f1[0], f1[2], 0, 1.15); }
    pools.push([...[0, 2].map(i => at(s, -4, GATE, 0)[i]), 9], [...[0, 2].map(i => at(s, 4, GATE, 0)[i]), 9]); }

  // sitting steps on the four corners, open to climb
  for (const [ex, ez] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const cx = ex * (SX + (R0 + 128) * Math.SQRT1_2), cz = ez * (SZ + (R0 + 128) * Math.SQRT1_2); for (let i = 0; i < 6; i++) { const hx = 9 - i * 0.95, hz = 6.2 - i * 0.75, ox = -ex * i * 0.35, oz = -ez * i * 0.25, y = 0.28 * i; S.concrete.box([cx + ox, y + 0.14, cz + oz], [hx, 0, 0], [0, 0.14, 0], [0, 0, hz], 'y'); colliders.floor([[cx + ox - hx, cz + oz - hz], [cx + ox + hx, cz + oz - hz], [cx + ox + hx, cz + oz + hz], [cx + ox - hx, cz + oz + hz]], y + 0.28); if (i) S.strips.box([cx + ox, y + 0.02, cz + oz], [hx + 0.012, 0, 0], [0, 0.012, 0], [0, 0, hz + 0.012], 'yY'); } blobs.push({ p: [cx, 0.03, cz], s: [11, 1, 8] }); }

  // signs: name over each entrance, letter on each gate
  const signs = canvasTexture(1024, 512, (g, w) => { const f = '"Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif'; g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `600 150px ${f}`; g.fillText('云脊竞技场', w / 2, 108); g.font = `500 44px ${f}`; g.fillText('C L O U D R I D G E   A R E N A', w / 2, 222); g.font = `600 130px ${f}`; ['A', 'B', 'C', 'D'].forEach((c, i) => { g.font = `600 130px ${f}`; g.fillText(c, 80 + i * 256, 370); g.font = `500 58px ${f}`; g.fillText('入口', 180 + i * 256, 382); }); }, { srgb: false });
  { const g = new Soup(); AXES.forEach((k, i) => { const s = half(k), q = (a0, a1, d, y0, y1, uv) => g.quad(at(s, a1, d, y0), at(s, a0, d, y0), at(s, a0, d, y1), at(s, a1, d, y1), uv); q(-1.0, 4.6, GLASS + 0.42, 7.15, 8.45, [0, 0.52, 1, 1]); q(-1.3, 1.3, GATE + 2.36, 3.05, 4.05, [i * 0.25, 0.12, (i + 1) * 0.25, 0.44]); });
    const m = new THREE.MeshStandardMaterial({ color: 0xf4ead6, alphaMap: signs, transparent: true, depthWrite: false, emissive: 0xffe2b4, roughness: 0.5 }); follow(m, 'emissiveIntensity', 0.35, 1.6, 1.8); facade.add(new THREE.Mesh(g.geometry(THREE), m)); }

  // --- baked light of lamps and facade on the ground -------------------------------------------------------------------
  { const c = groundLight.image, g = c.getContext('2d'), k = c.width / W, X = x => (x / W + 0.5) * c.width, Z = z => (z / W + 0.5) * c.height; g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.globalCompositeOperation = 'lighter';
    const spot = (x, z, r, col, a) => { const q = g.createRadialGradient(X(x), Z(z), 0, X(x), Z(z), r * k); for (const [p, v] of [[0, 1], [0.2, 0.82], [0.45, 0.42], [0.7, 0.13], [1, 0]]) q.addColorStop(p, `rgba(${col},${v * a})`); g.fillStyle = q; g.fillRect(X(x) - r * k, Z(z) - r * k, 2 * r * k, 2 * r * k); };
    for (const [x, z, r] of pools) spot(x, z, r, '255,205,140', 0.6); for (const q of AXES) { const p = at(half(q), 0, 66, 0); spot(p[0], p[2], 24, '255,190,120', 0.6); }
    for (const [w, a] of [[26, 0.05], [16, 0.07], [9, 0.1], [4, 0.14]]) { g.strokeStyle = `rgba(255,170,95,${a})`; g.lineWidth = w * k; g.beginPath(); for (let i = 0; i <= 160; i++) { const p = ring(FACADE.d, i / 160); g[i ? 'lineTo' : 'moveTo'](X(p.x), Z(p.z)); } g.closePath(); g.stroke(); } groundLight.needsUpdate = true; }

  // soft dark under trees and furniture, which the shadow map does not reach
  const dim = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, depthWrite: false, opacity: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, alphaMap: canvasTexture(64, 64, (g, w) => { const q = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); q.addColorStop(0, '#fff'); q.addColorStop(0.45, '#999'); q.addColorStop(1, '#000'); g.fillStyle = q; g.fillRect(0, 0, w, w); }, { srgb: false, aniso: 1 }) });
  follow(dim, 'opacity', 0.62, 0.5, 0.4); place(forecourt, new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), dim, blobs).receiveShadow = false;

  // --- land beyond the forecourt ----------------------------------------------------------------------------------------
  const value = (x, z, f, o) => { const u = x / f + 40, v = z / f + 40, i = Math.floor(u), j = Math.floor(v), a = smooth(0, 1, u - i), b = smooth(0, 1, v - j), q = (p, r) => N(nA, (i + p) * 13 + o, (j + r) * 17 + o * 3); return lerp(lerp(q(0, 0), q(1, 0), a), lerp(q(0, 1), q(1, 1), a), b); };
  const hill = (x, z) => { const d = depthAt(x, z), e = smooth(EDGE + 6, 720, d), v = 1 - Math.abs(2 * value(x, z, 210, 5) - 1) * 1.6; return -0.12 + 5 * smooth(EDGE + 10, 320, d) * value(x, z, 90, 2) + e * (30 + 95 * value(x, z, 330, 1) * clamp(v + 0.35) + 16 * value(x, z, 70, 3)); };
  { const ds = [EDGE - 0.6, 188, 196, 208, 225, 250, 285, 330, 385, 450, 520, 600, 690, 790], n = 160, sts = stations(n, 330), p = [], c = [], u = [], idx = []; ds.forEach((d, j) => sts.forEach((s, i) => { const [x, , z] = at(s, 0, d, 0), y = j ? hill(x, z) : -0.05, wood = smooth(0.44, 0.52, value(x, z, 120, 7)) * smooth(205, 250, d); p.push(x, y, z); u.push(x / 4.6, z / 4.6); c.push(lerp(1.02, 0.3, wood), lerp(0.98, 0.42, wood), lerp(0.8, 0.36, wood)); if (j) { const a = (j - 1) * n + i, b = (j - 1) * n + (i + 1) % n; idx.push(a, b, b + n, a, b + n, a + n); } }));
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(idx); g.computeVertexNormals(); const m = grass.clone(); m.lightMap = null; m.normalMap = null; land.add(new THREE.Mesh(g, m));
    const r = rng(71), near = [], far = []; for (let i = 0; i < (low ? 1500 : 4200); i++) { const s = station(r(), 330), d = 197 + 450 * r() ** 1.25, [x, , z] = at(s, 0, d, 0), inWood = value(x, z, 120, 7) > 0.47; if (!inWood && r() < 0.93) continue; const k = (inWood ? 4.2 : 3) + 3.2 * r(), v = 0.6 + 0.6 * r(); (d < 240 ? near : far).push({ p: [x, hill(x, z) + k * 0.6, z], yaw: r() * 6, s: [k, k * (0.95 + 0.45 * r()), k], c: [0.085 * v, 0.125 * v, 0.045 * v] }); }
    const ball = n => { const g = new THREE.IcosahedronGeometry(1, n), q = g.attributes.position; for (let i = 0; i < q.count; i++) { const v = [q.getX(i), q.getY(i), q.getZ(i)], h = 1 + 0.22 * Math.sin(v[0] * 5 + v[1] * 3) * Math.cos(v[2] * 4 + v[1]); q.setXYZ(i, v[0] * h, v[1] * h, v[2] * h); g.attributes.normal.setXYZ(i, ...unit([v[0], v[1] + 0.25, v[2]])); } return g; }, bush = new THREE.MeshStandardMaterial({ roughness: 1 }); place(land, ball(1), bush, near); place(land, ball(0), bush, far, true); }

  // --- meshes --------------------------------------------------------------------------------------------------------
  // `parts` cuts a ring into sectors with a common vertex buffer, so that the view leaves out what is behind it.
  const mesh = (parent, soup, material, { cast = false, parts = 1, receive = true, ...opts } = {}) => {
    const whole = soup.geometry(THREE, opts), name = Object.keys(S).find(k => S[k] === soup), idx = soup.i, P = soup.p, cuts = Array.from({ length: parts }, () => []);
    if (parts > 1) for (let i = 0; i < idx.length; i += 3) cuts[Math.floor((Math.atan2(P[idx[i] * 3 + 2], P[idx[i] * 3]) / TAU + 1) * parts) % parts].push(idx[i], idx[i + 1], idx[i + 2]);
    for (const cut of cuts) {
      let g = whole;
      if (parts > 1) { g = new THREE.BufferGeometry(); for (const k in whole.attributes) g.setAttribute(k, whole.attributes[k]); g.setIndex(new THREE.BufferAttribute(new Uint32Array(cut), 1));
        const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const i of cut) for (let q = 0; q < 3; q++) { const v = P[i * 3 + q]; if (v < lo[q]) lo[q] = v; if (v > hi[q]) hi[q] = v; } g.boundingBox = new THREE.Box3(new THREE.Vector3(...lo), new THREE.Vector3(...hi)); g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere()); }
      const m = new THREE.Mesh(g, material); m.name = name; m.castShadow = cast; m.receiveShadow = receive; m.matrixAutoUpdate = false; parent.add(m);
    } };
  const bounce = (x, y, z, nx, ny, nz) => { const d = depthAt(x, z); return y < 20 ? [d < GLASS ? (y < 5.1 ? 0.6 : 0.05) : Math.abs(d - GATE) < 3 ? 0.3 : 0.04, 0.6] : washed(x, y, z, nx, ny, nz); };
  mesh(rig, S.steel, steel, { cast: true, light: washed, parts: 6 }); mesh(rig, S.rig, M.steelDark, { parts: 3 }); mesh(rig, S.sheet, sheet); mesh(rig, S.lens, lens); mesh(rig, S.pv, M.glassDark);
  mesh(roof, S.deck, deck, { cast: true, light: (x, y, z, nx, ny, nz) => ny > 0 ? [0, 0] : washed(x, y, z, nx, ny, nz) });
  mesh(facade, S.fins, bronze, { cast: true, colours: true }); mesh(facade, S.glassIn, glass, { receive: false }); mesh(facade, S.lines, lines); mesh(facade, S.dark, M.steelDark, { parts: 3 }); mesh(facade, S.iron, steel, { light: bounce });
  mesh(forecourt, S.strips, strips); mesh(forecourt, S.floor, foyerFloor); mesh(forecourt, S.ceiling, foyerCeiling); mesh(forecourt, S.wall, foyerWall); mesh(forecourt, S.concrete, concrete, { world: W });
  { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(roomP, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(roomN, 3)); g.setAttribute('room', new THREE.Float32BufferAttribute(roomR, 4)); g.setIndex(roomI); const m = new THREE.Mesh(g, rooms); m.receiveShadow = true; facade.add(m); }
  mesh(forecourt, S.ground, paving, { colours: true, world: W }); mesh(forecourt, S.grass, grass, { colours: true, world: W });

  // --- colliders -----------------------------------------------------------------------------------------------------
  const ringWall = (d, k0, k1, y0, y1, step = 4) => { for (let k = k0; k < k1; k += step) { const a = at(half(k), 0, d, 0), b = at(half(Math.min(k1, k + step)), 0, d, 0); colliders.wall(a[0], a[2], b[0], b[2], y0, y1); } };
  for (let k = 0; k < FINS * 2; k += 8) for (const [d0, d1] of [[46, 66], [66, 105], [105, 145], [145, EDGE + 1]]) colliders.floor([at(half(k), 0, d0, 0), at(half(k + 8), 0, d0, 0), at(half(k + 8), 0, d1, 0), at(half(k), 0, d1, 0)].map(p => [p[0], p[2]]), 0);
  ringWall(EDGE - 1.7, 0, FINS * 2, 0, 4);
  const line = (s, a0, d0, a1, d1, y0, y1) => { const p = at(s, a0, d0, 0), q = at(s, a1, d1, 0); colliders.wall(p[0], p[2], q[0], q[2], y0, y1); };
  for (const k of AXES) { const s = half(k);
    ringWall(GLASS, k + 5, k + Q - 5, 0, 60); ringWall(FACADE.d + 0.9, k + 12, k + Q - 12, 0, 60);
    for (const e of [-1, 1]) { line(s, e * 13.3, GLASS, e * 13.3, FACADE.d + 2.4, 0, 3); line(s, e * 13.3, FACADE.d + 2.4, e * 16.5, FACADE.d + 2.4, 0, 3); line(s, e * 16.5, FACADE.d + 2.4, e * 16.5, FACADE.d + 0.9, 0, 3); }
    for (let i = -5; i <= 5; i += 2) line(s, i * BAY / 2, GLASS, i * BAY / 2, GLASS - 1.25, 0, 2.9);
    const gap = k === AXES[0] ? CORE.x : 0, j = Math.ceil(gap * 2 / BAY); for (const d of [FOYER.d + 0.35, FOYER.d + 0.65]) { ringWall(d, k + j, k + Q - (k === AXES[3] ? Math.ceil(CORE.x * 2 / BAY) : 0), 0, FOYER.h); if (gap) for (const e of [-1, 1]) line(s, e * gap, d, e * j * BAY / 2, d, 0, FOYER.h); } }

  const zones = AXES.map((k, i) => { const s = half(k), a = at(s, -13, GLASS, 0), b = at(s, 13, i ? FOYER.d + 0.5 : CORE.d + 0.2, 0); return { id: 'entrance-' + 'abcd'[i], name: 'ABCD'[i] + ' 入口门厅', box: [Math.min(a[0], b[0]), Math.max(a[0], b[0]), 0, FOYER.h, Math.min(a[2], b[2]), Math.max(a[2], b[2])], indoor: false, reverb: 0.45 }; });
  function update(dt, st) {
    if (fade.step(dt, st.mode)) for (const [target, key, v] of glowing) target[key] = fade.mix(v);
    // Leave out what the building itself hides from where the visitor stands: from the pitch, the lower rows and the upper tier
    // the ground outside; from outside and from the foyer the inner side of the roof.
    const p = st.playerPos; if (!p) return; const d = depthAt(p.x, p.z);
    forecourt.visible = p.y > 47 || d > 55.5 || (d > 23 && p.y < 29.5);
    const seen = p.y > 46 || !(d > GLASS + 0.3 || (d > FOYER.d + 0.4 && p.y < FOYER.h)); if (seen && !rig.visible) st.shadowDirty = true; rig.visible = seen;       // its shadow has to be drawn again: see sky.js
  }
  update(0, state);
  return { group, update, zones, parts: { roof, rig, facade, forecourt, land } };
}
