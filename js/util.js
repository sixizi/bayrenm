// Small shared helpers for the builders. Everything here is deterministic.
import * as THREE from '../vendor/three/three.module.js';
import { mergeGeometries } from '../vendor/three/addons/utils/BufferGeometryUtils.js';

/** Seeded random numbers in [0,1) (mulberry32). */
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Texture painted by `draw(g, w, h)`. opts: { srgb = true, repeat: [u, v], aniso = 8 } */
export function canvasTexture(w, h, draw, { srgb = true, repeat, aniso = 8 } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}

/** Axis-aligned box as geometry, centred on x and z, standing on y. */
export function box(w, h, d, x = 0, y = 0, z = 0) { return new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z); }

/** Merge [{ geometry, material, matrix? }] into one mesh per material. The input geometries are used up. */
export function mergeStatic(list, { cast = false, receive = true } = {}) {
  const by = new Map(), out = [];
  for (const { geometry, material, matrix } of list) {
    let g = geometry.index ? geometry.toNonIndexed() : geometry; if (matrix) g.applyMatrix4(matrix);
    if (!by.has(material)) by.set(material, []); by.get(material).push(g);
  }
  for (const [material, gs] of by) {
    const keep = ['position', 'normal', 'uv', ...(gs.every(g => g.attributes.color) ? ['color'] : [])];
    for (const g of gs) for (const k of Object.keys(g.attributes)) if (!keep.includes(k)) g.deleteAttribute(k);
    const m = new THREE.Mesh(mergeGeometries(gs, false), material); m.castShadow = cast; m.receiveShadow = receive;
    m.matrixAutoUpdate = false; for (const g of gs) g.dispose(); out.push(m);
  }
  return out;
}

/** What the visitor stands on and bumps into. Kept in a grid, so that a query looks at a few things only. */
export class Colliders {
  constructor(cell = 4) { this.cell = cell; this.floors = new Map(); this.walls = new Map(); this.count = 0; }
  #put(map, x0, x1, z0, z1, item) { const c = this.cell; this.count++;
    for (let i = Math.floor(x0 / c); i <= Math.floor(x1 / c); i++) for (let j = Math.floor(z0 / c); j <= Math.floor(z1 / c); j++) { const k = i + ',' + j; if (!map.has(k)) map.set(k, []); map.get(k).push(item); } }
  #at(map, x, z) { return map.get(Math.floor(x / this.cell) + ',' + Math.floor(z / this.cell)) || []; }
  floor(poly, y) { const xs = poly.map(p => p[0]), zs = poly.map(p => p[1]); this.#put(this.floors, Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs), { poly, at: () => y }); }
  ramp(x0, x1, z0, z1, y0, y1, axis = 'x') { const at = (x, z) => y0 + (y1 - y0) * Math.min(1, Math.max(0, axis === 'x' ? (x - x0) / (x1 - x0) : (z - z0) / (z1 - z0)));
    this.#put(this.floors, x0, x1, z0, z1, { poly: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], at }); }
  wall(x0, z0, x1, z1, y0, y1) { this.#put(this.walls, Math.min(x0, x1) - 1, Math.max(x0, x1) + 1, Math.min(z0, z1) - 1, Math.max(z0, z1) + 1, { x0, z0, x1, z1, y0, y1 }); }
  block(x0, x1, y0, y1, z0, z1) { this.floor([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], y1); this.wall(x0, z0, x1, z0, y0, y1); this.wall(x1, z0, x1, z1, y0, y1); this.wall(x1, z1, x0, z1, y0, y1); this.wall(x0, z1, x0, z0, y0, y1); }
  /** Highest floor at (x, z) not above `max`; -Infinity if there is none. */
  floorAt(x, z, max) { let best = -Infinity; for (const f of this.#at(this.floors, x, z)) { const y = f.at(x, z); if (y <= max && y > best && inside(f.poly, x, z)) best = y; } return best; }
  /** Push a circle out of the walls that stand between y0 and y1. Changes and returns p. */
  resolve(p, r, y0, y1) {
    for (let pass = 0; pass < 3; pass++) { let hit = false;
      for (const w of this.#at(this.walls, p.x, p.z)) { if (w.y1 <= y0 || w.y0 >= y1) continue;
        const dx = w.x1 - w.x0, dz = w.z1 - w.z0, l = dx * dx + dz * dz || 1, t = Math.min(1, Math.max(0, ((p.x - w.x0) * dx + (p.z - w.z0) * dz) / l));
        const ex = p.x - w.x0 - t * dx, ez = p.z - w.z0 - t * dz, q = Math.hypot(ex, ez);
        if (q < r && q > 1e-6) { p.x += ex / q * (r - q); p.z += ez / q * (r - q); hit = true; } }
      if (!hit) break; }
    return p;
  }
}
function inside(poly, x, z) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [ax, az] = poly[i], [bx, bz] = poly[j]; if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) c = !c; } return c; }
