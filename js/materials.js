// The shared material library. Every surface is painted here from noise: colour, roughness and relief.
// World scale: a texture covers `size` metres; geometry uses uv in metres (see `metreUV`), so nothing is stretched.
import * as THREE from '../vendor/three/three.module.js';
import { rng } from './util.js';
import { COLORS } from './plan.js';

/** Tileable value noise, summed over octaves, in 0..1. */
function noiseField(n, seed, base, octaves, gain = 0.5) {
  const out = new Float32Array(n * n); let amp = 1, sum = 0;
  for (let o = 0; o < octaves; o++) {
    const f = base << o, r = rng(seed + o * 101), g = new Float32Array(f * f).map(() => r());
    for (let y = 0; y < n; y++) { const v = y / n * f, j = Math.floor(v), b = v - j, sb = b * b * (3 - 2 * b);
      for (let x = 0; x < n; x++) { const u = x / n * f, i = Math.floor(u), a = u - i, sa = a * a * (3 - 2 * a), i1 = (i + 1) % f, j1 = (j + 1) % f;
        const p = g[j * f + i] * (1 - sa) + g[j * f + i1] * sa, q = g[j1 * f + i] * (1 - sa) + g[j1 * f + i1] * sa; out[y * n + x] += amp * (p * (1 - sb) + q * sb); } }
    sum += amp; amp *= gain;
  }
  return out.map(v => v / sum);
}
function toTexture(n, fill, srgb, aniso) {
  const data = new Uint8Array(n * n * 4); for (let i = 0; i < n * n; i++) { const c = fill(i % n, Math.floor(i / n), i); data[i * 4] = c[0]; data[i * 4 + 1] = c[1]; data[i * 4 + 2] = c[2]; data[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(data, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
}
const byte = v => Math.max(0, Math.min(255, Math.round(v)));

/** Give a geometry uv in metres, projected along the main axis of each face. For flat-shaded, non-indexed or box geometry. */
export function metreUV(g) {
  const p = g.attributes.position, m = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), ax = Math.abs(m.getX(i)), ay = Math.abs(m.getY(i)), az = Math.abs(m.getZ(i));
    if (ay >= ax && ay >= az) { uv[i * 2] = x; uv[i * 2 + 1] = z; } else if (ax >= az) { uv[i * 2] = z; uv[i * 2 + 1] = y; } else { uv[i * 2] = x; uv[i * 2 + 1] = y; } }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g;
}

export function makeMaterials(renderer, quality = 'medium') {
  const n = quality === 'low' ? 256 : 512, aniso = Math.min(quality === 'low' ? 2 : 8, renderer.capabilities.getMaxAnisotropy()), M = {};
  // spec: color, size (m), height(x, y) -> 0..1, tint(h, x, y) -> factor on the colour, rough [min, max], relief
  const surface = (name, { color, size, height, tint = () => 1, rough, relief = 1, ...rest }) => {
    const h = new Float32Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) h[y * n + x] = height(x, y);
    const c = new THREE.Color(color).convertLinearToSRGB(), rgb = [c.r * 255, c.g * 255, c.b * 255], k = relief * n / (size * 512) * 2.2, at = (x, y) => h[((y + n) % n) * n + (x + n) % n];
    const map = toTexture(n, (x, y, i) => { const f = tint(h[i], x, y); return rgb.map(v => byte(v * f)); }, true, aniso);
    const normalMap = toTexture(n, (x, y) => { const dx = (at(x - 1, y) - at(x + 1, y)) * k * 8, dy = (at(x, y - 1) - at(x, y + 1)) * k * 8, l = Math.hypot(dx, dy, 1); return [byte(127.5 + 127.5 * dx / l), byte(127.5 + 127.5 * dy / l), byte(127.5 + 127.5 / l)]; }, false, aniso);
    const roughnessMap = toTexture(n, (x, y, i) => { const v = byte(255 * (rough[0] + (rough[1] - rough[0]) * h[i])); return [v, v, v]; }, false, aniso);
    for (const t of [map, normalMap, roughnessMap]) t.repeat.set(1 / size, 1 / size);
    M[name] = new THREE.MeshStandardMaterial({ map, normalMap, roughnessMap, roughness: 1, metalness: 0, ...rest }); M[name].name = name;
  };
  const cloud = noiseField(n, 11, 4, 6), fine = noiseField(n, 23, 64, 3), blot = noiseField(n, 37, 3, 3), I = (x, y) => y * n + x;
  const groove = (v, period, w) => { const q = v % period, e = Math.min(q, period - q); return e < w ? e / w : 1; };

  surface('concrete', { color: COLORS.concrete, size: 3, relief: 0.5, rough: [0.72, 0.98], height: (x, y) => 0.55 * cloud[I(x, y)] + 0.45 * fine[I(x, y)], tint: (h, x, y) => 0.8 + 0.34 * cloud[I(x, y)] + 0.1 * (fine[I(x, y)] - 0.5) });
  // fair-faced wall: boards of 1 x 2 m with joints and tie holes
  surface('concreteWall', { color: 0xa8a6a0, size: 4, relief: 0.9, rough: [0.6, 0.95], height: (x, y) => { const gx = groove(x, n / 2, n / 260), gy = groove(y, n / 4, n / 260), hx = (x % (n / 2)) - n / 8, hy = (y % (n / 4)) - n / 8, hole = Math.hypot(hx, hy) < n / 150 ? 0.35 : 1; return (0.75 + 0.25 * cloud[I(x, y)]) * Math.min(gx, gy) * hole; }, tint: (h, x, y) => (0.8 + 0.3 * blot[I(x, y)]) * (h < 0.5 ? 0.6 : 1) });
  surface('floorPolished', { color: 0x6f7376, size: 4, relief: 0.12, rough: [0.18, 0.42], height: (x, y) => 0.7 * cloud[I(x, y)] + 0.3 * fine[I(x, y)], tint: (h, x, y) => 0.85 + 0.25 * cloud[I(x, y)] + 0.08 * fine[I(x, y)] });
  surface('tile', { color: 0xd9dcdc, size: 1.2, relief: 0.7, rough: [0.7, 0.14], height: (x, y) => Math.min(groove(x, n / 4, n / 90), groove(y, n / 4, n / 90)), tint: (h, x, y) => h < 0.6 ? 0.62 : 0.96 + 0.05 * blot[I(x, y)] });
  surface('rubber', { color: 0x23282b, size: 1, relief: 0.6, rough: [0.8, 1], height: (x, y) => fine[I(x, y)], tint: h => 0.75 + 0.5 * h });
  surface('carpet', { color: 0x1d4450, size: 0.8, relief: 1.1, rough: [0.92, 1], height: (x, y) => 0.6 * fine[I(x, y)] + 0.4 * (0.5 + 0.5 * Math.sin(x / n * 2 * Math.PI * 64) * Math.sin(y / n * 2 * Math.PI * 64)), tint: h => 0.65 + 0.6 * h });
  surface('plaster', { color: 0xe6e3dc, size: 2.5, relief: 0.2, rough: [0.78, 0.95], height: (x, y) => 0.4 * cloud[I(x, y)] + 0.6 * fine[I(x, y)], tint: (h, x, y) => 0.95 + 0.06 * cloud[I(x, y)] });
  // straight grain: long streaks along y, a slow drift, and a board joint every 30 cm
  const grain = (x, y) => { const v = blot[I(x, y)], s = fine[I(x, (y >> 4) % n)]; return 0.5 + 0.22 * Math.sin((x / n * 22 + v * 0.9) * 2 * Math.PI) + 0.42 * (s - 0.5) + 0.2 * (cloud[I(x, y)] - 0.5); };
  surface('wood', { color: 0x9c6b3f, size: 1.2, relief: 0.25, rough: [0.38, 0.62], height: (x, y) => grain(x, y) * groove(x, n / 4, n / 200), tint: h => 0.66 + 0.5 * h });
  surface('leather', { color: 0x1c2326, size: 0.6, relief: 0.22, rough: [0.62, 0.42], height: (x, y) => 0.75 * fine[I(x, y)] + 0.25 * cloud[I(x, y)], tint: (h, x, y) => 0.86 + 0.2 * cloud[I(x, y)] });
  surface('steel', { color: 0xb4b8bb, size: 1.5, relief: 0.08, rough: [0.28, 0.5], metalness: 0.95, height: (x, y) => 0.8 * fine[I((x >> 4) % n, y)] + 0.2 * cloud[I(x, y)], tint: h => 0.9 + 0.16 * h });
  surface('steelPainted', { color: 0xdadcdb, size: 2, relief: 0.03, rough: [0.4, 0.6], metalness: 0.15, height: (x, y) => fine[I(x, y)], tint: (h, x, y) => 0.94 + 0.08 * cloud[I(x, y)] });
  surface('steelDark', { color: 0x2b3034, size: 2, relief: 0.03, rough: [0.45, 0.7], metalness: 0.6, height: (x, y) => fine[I(x, y)], tint: (h, x, y) => 0.85 + 0.3 * cloud[I(x, y)] });
  surface('bronze', { color: COLORS.bronze, size: 5, relief: 0.12, rough: [0.26, 0.6], metalness: 0.9, side: THREE.DoubleSide, height: (x, y) => 0.6 * cloud[I(x, y)] + 0.4 * fine[I((x >> 3) % n, y)], tint: (h, x, y) => 0.72 + 0.5 * blot[I(x, y)] });
  surface('asphalt', { color: 0x4a4c4e, size: 2.5, relief: 1, rough: [0.85, 1], height: (x, y) => 0.8 * fine[I(x, y)] + 0.2 * cloud[I(x, y)], tint: h => 0.6 + 0.7 * h });

  const plain = (name, p, T = THREE.MeshStandardMaterial) => { M[name] = new T(p); M[name].name = name; };
  plain('seat', { color: 0xffffff, roughness: 0.42, metalness: 0 });                       // tinted per instance
  plain('chrome', { color: 0xe8eaec, roughness: 0.12, metalness: 1 });
  plain('black', { color: 0x0b0d0f, roughness: 0.5 });
  plain('fabricTeal', { color: COLORS.seat, roughness: 0.95 });
  plain('fabricAmber', { color: COLORS.accent, roughness: 0.95 });
  plain('white', { color: 0xf2f2ef, roughness: 0.55 });
  plain('glass', { color: 0xbfd6d8, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.6 });
  plain('glassDark', { color: 0x0c1214, roughness: 0.06, metalness: 0.4, envMapIntensity: 1.4 });
  plain('lampWarm', { color: 0x000000, emissive: COLORS.warm, emissiveIntensity: 4 });
  plain('lampCool', { color: 0x000000, emissive: COLORS.cool, emissiveIntensity: 4 });
  plain('lampAccent', { color: 0x000000, emissive: COLORS.accent, emissiveIntensity: 2.5 });
  return M;
}
