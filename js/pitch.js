// The field of play and all that stands around it: turf, markings, goals, flags, dugouts, LED boards, two video screens.
// The ground is ONE surface: grass, paint, artificial run-off and drain are drawn by its shader from exact measures, so nothing
// can z-fight and lines are filtered by their true coverage of a pixel. Near the visitor real blades stand on it.
import * as THREE from '../vendor/three/three.module.js';
import { rng, canvasTexture, mergeStatic, box } from './util.js';
import { metreUV } from './materials.js';
import { PITCH, FRONT, COLORS, DUGOUTS, ROOF, ring, ringLength, roofHeight } from './plan.js';
import { GOAL, BOARDS, BOARD } from './ball.js';

const HX = PITCH.length / 2, HZ = PITCH.width / 2, FONT = "'Microsoft YaHei','PingFang SC','Noto Sans SC','Source Han Sans SC',sans-serif";
const GRASS = { x: 55.0, z: 36.6 };                                    // natural grass ends here, artificial turf goes on
const V3 = (x, y, z) => new THREE.Vector3(x, y, z), clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

// ------------------------------------------------------------------------------------------------------------------ textures
function dataTexture(n, data, { srgb = false, aniso = 4 } = {}) {
  const t = new THREE.DataTexture(data, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = aniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
}

/** Four independent tileable noises (rgba), each with mean 0.5 and the same spread. */
function noiseTexture(n) {
  const data = new Uint8Array(n * n * 4);
  [[4, 4], [6, 4], [16, 3], [64, 2]].forEach(([base, octaves], ch) => {
    const f = new Float32Array(n * n); let amp = 1;
    for (let o = 0; o < octaves; o++, amp *= 0.55) {
      const m = base << o, r = rng(900 + ch * 31 + o), g = Float32Array.from({ length: m * m }, () => r());
      for (let y = 0; y < n; y++) { const v = y / n * m, j = Math.floor(v), b = v - j, sb = b * b * (3 - 2 * b), j1 = (j + 1) % m;
        for (let x = 0; x < n; x++) { const u = x / n * m, i = Math.floor(u), a = u - i, sa = a * a * (3 - 2 * a), i1 = (i + 1) % m;
          const p = g[j * m + i] + (g[j * m + i1] - g[j * m + i]) * sa, q = g[j1 * m + i] + (g[j1 * m + i1] - g[j1 * m + i]) * sa; f[y * n + x] += amp * (p + (q - p) * sb); } }
    }
    let mean = 0, dev = 0; for (const v of f) mean += v; mean /= n * n; for (const v of f) dev += (v - mean) ** 2; dev = Math.sqrt(dev / n / n);
    for (let i = 0; i < n * n; i++) data[i * 4 + ch] = clamp(127.5 + (f[i] - mean) / dev * 46, 0, 255);
  });
  return dataTexture(n, data);
}

/** Turf seen from above, `size` metres wide: some 25,000 blades laid over each other. r = light, g = dry blade, b a = lean of the normal. */
function bladeTexture(n, size, aniso) {
  const L = new Float32Array(n * n).fill(0.12), D = new Uint8Array(n * n), X = new Int8Array(n * n), Z = new Int8Array(n * n), r = rng(4711), px = n / size, count = Math.round(21000 * size * size), mask = n - 1;
  for (let i = 0; i < count; i++) {
    const level = i / count, a = r() * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), len = (0.018 + 0.03 * r()) * px, half = (0.0011 + 0.0011 * r()) * px, bow = (r() - 0.5) * 0.5;
    const x0 = r() * n, y0 = r() * n, light = (0.3 + 0.62 * level) * (0.72 + 0.56 * r()), dry = r() < 0.06 ? 150 + 100 * r() : 60 * r(), side = r() < 0.5 ? -1 : 1, step = Math.max(1, half * 0.9);
    for (let t = 0; t < len; t += 0.8) {
      const k = t / len, w = half * (1 - k * k * 0.85), off = bow * t * k, cx = x0 + c * t - s * off, cy = y0 + s * t + c * off, up = light * (0.55 + 0.6 * k);
      for (let q = -w; q <= w; q += Math.min(1, step)) { const j = ((Math.round(cy + c * q) & mask) * n) + (Math.round(cx - s * q) & mask), e = q / (w + 0.01) * side;
        L[j] = up * (1 + 0.22 * e); D[j] = dry; X[j] = 90 * (c * 0.45 - s * e * 0.8); Z[j] = 90 * (s * 0.45 + c * e * 0.8); }
    }
  }
  // take out what is larger than a hand, or the repeat would show from the stands
  const m = 16, cell = n / m, low = new Float32Array(m * m); for (let i = 0; i < n * n; i++) low[Math.floor(Math.floor(i / n) / cell) * m + Math.floor((i % n) / cell)] += L[i] / cell / cell;
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) { const v = (y + 0.5) / cell - 0.5, j = Math.floor(v), b = v - j, j0 = ((j + m) % m) * m, j1 = ((j + 1) % m) * m;
    for (let x = 0; x < n; x++) { const u = (x + 0.5) / cell - 0.5, i = Math.floor(u), a = u - i, i0 = (i + m) % m, i1 = (i + 1) % m, q = y * n + x;
      const mean = (low[j0 + i0] * (1 - a) + low[j0 + i1] * a) * (1 - b) + (low[j1 + i0] * (1 - a) + low[j1 + i1] * a) * b;
      data[q * 4] = clamp(127.5 * L[q] / mean, 0, 255); data[q * 4 + 1] = D[q]; data[q * 4 + 2] = 128 + X[q]; data[q * 4 + 3] = 128 + Z[q]; } }
  return dataTexture(n, data, { aniso });
}

/** Net of 12 cm meshes, four to the tile: white everywhere, so that filtering never darkens it; alpha = cord. */
function netTexture(n, aniso) {
  const data = new Uint8Array(n * n * 4), cell = n / 4, half = cell * 0.024;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x / cell, v = y / cell, dx = Math.abs(u - Math.round(u) + 0.02 * Math.sin(v * 2 * Math.PI)) * cell, dy = Math.abs(v - Math.round(v) + 0.025 * Math.sin(u * 2 * Math.PI)) * cell, d = Math.min(dx, dy);
    const kx = (u - Math.round(u)) * cell, ky = (v - Math.round(v)) * cell, knot = Math.max(Math.abs(kx + ky), Math.abs(kx - ky)) * 0.62 - half * 0.9, a = clamp(half - Math.min(d, knot) + 0.5), twist = dx < dy ? y : x;
    const i = (y * n + x) * 4, l = 205 + 40 * Math.sin((twist + (dx < dy ? kx : ky) * 1.5) / cell * Math.PI * 14); data[i] = data[i + 1] = data[i + 2] = l; data[i + 3] = 255 * a;
  }
  return dataTexture(n, data, { srgb: true, aniso });
}

// ---- drawings. The marks are invented for this arena: three ridge lines over a rising disc; a headland over two waves.
function ridge(g, x, y, w, h, seed = 0) { const k = [0, 0.55, 0.3, 1, 0.42, 0.7, 0.12]; g.beginPath(); k.forEach((v, i) => g[i ? 'lineTo' : 'moveTo'](x + w * i / 6, y - h * k[(i + seed) % 7])); }
function crestHome(g, cx, cy, s) {
  g.save(); g.translate(cx, cy); g.scale(s / 100, s / 100); g.beginPath(); g.moveTo(-42, -46); g.lineTo(42, -46); g.lineTo(42, 14); g.quadraticCurveTo(38, 38, 0, 52); g.quadraticCurveTo(-38, 38, -42, 14); g.closePath();
  g.fillStyle = '#0f4c5c'; g.fill(); g.lineWidth = 5; g.strokeStyle = '#e09f3e'; g.stroke(); g.clip(); g.fillStyle = '#e09f3e'; g.beginPath(); g.arc(8, -12, 17, 0, 7); g.fill();
  [['#1b7185', 4], ['#0b3743', 16], ['#e8efe9', 29]].forEach(([c, y], i) => { ridge(g, -46, y + 8, 92, 30 - i * 5, i * 2); g.lineTo(46, 60); g.lineTo(-46, 60); g.closePath(); g.fillStyle = c; g.fill(); }); g.restore();
}
function crestAway(g, cx, cy, s) {
  g.save(); g.translate(cx, cy); g.scale(s / 100, s / 100); g.beginPath(); g.ellipse(0, 0, 42, 49, 0, 0, 7); g.fillStyle = '#efeadb'; g.fill(); g.lineWidth = 5; g.strokeStyle = '#4a5661'; g.stroke(); g.clip();
  g.fillStyle = '#4a5661'; g.beginPath(); g.moveTo(-50, -14); g.quadraticCurveTo(-14, -34, 6, -12); g.quadraticCurveTo(12, 0, 24, 8); g.lineTo(-50, 8); g.closePath(); g.fill();
  g.strokeStyle = '#4a5661'; g.lineWidth = 6; for (const y of [20, 34]) { g.beginPath(); for (let x = -50; x <= 50; x += 2) g[x > -50 ? 'lineTo' : 'moveTo'](x, y + 4 * Math.sin(x / 8)); g.stroke(); } g.restore();
}
const text = (g, s, x, y, size, color, align = 'left', weight = 700) => { g.font = `${weight} ${size}px ${FONT}`; g.fillStyle = color; g.textAlign = align; g.textBaseline = 'middle'; g.fillText(s, x, y); };

const AD_ROWS = 5, AD_LENGTH = 14.4;                                    // metres of board per row of the atlas
/** Five invented adverts, one per row; each row closes on itself sideways. */
function drawAdverts(g, W, H) {
  const h = H / AD_ROWS, row = (i, draw) => { g.save(); g.beginPath(); g.rect(0, i * h, W, h); g.clip(); g.translate(0, i * h); draw(); g.restore(); }, half = W / 2, both = f => { for (const x of [0, half]) { g.save(); g.translate(x, 0); f(x / half); g.restore(); } };
  row(0, () => { g.fillStyle = '#0b3d4a'; g.fillRect(0, 0, W, h); both(() => { [['#11586a', 0.95, 0], ['#0d4a59', 0.6, 3]].forEach(([c, k, s]) => { ridge(g, 0, h, half, h * k, s); g.lineTo(half, h); g.lineTo(0, h); g.closePath(); g.fillStyle = c; g.fill(); });
    crestHome(g, half * 0.2, h * 0.5, h * 0.8); text(g, '云脊', half * 0.27, h * 0.53, h * 0.72, '#f5f1e4'); text(g, '同一道山脊', half * 0.56, h * 0.55, h * 0.36, '#f0b04e', 'left', 500); }); });
  row(1, () => { g.fillStyle = '#eef3ea'; g.fillRect(0, 0, W, h); g.lineWidth = h * 0.05; for (let k = 0; k < 7; k++) { g.strokeStyle = ['#bcd6c4', '#8fbfa6', '#d9e4d3'][k % 3]; g.beginPath(); for (let x = 0; x <= W; x += 8) g[x ? 'lineTo' : 'moveTo'](x, h * (0.12 + k * 0.13) + h * 0.12 * Math.sin(x / W * 2 * Math.PI * 4 + k * 0.5)); g.stroke(); }
    both(() => { g.fillStyle = '#eef3ea'; g.fillRect(half * 0.27, h * 0.08, half * 0.46, h * 0.84); text(g, '山 风', half * 0.5, h * 0.53, h * 0.74, '#1d5a46', 'center', 800); }); });
  row(2, () => { const a = g.createLinearGradient(0, 0, 0, h); a.addColorStop(0, '#f7b733'); a.addColorStop(1, '#e8743b'); g.fillStyle = a; g.fillRect(0, 0, W, h);
    both(() => { g.save(); g.translate(half * 0.17, h * 0.92); g.fillStyle = '#fff4d6'; g.beginPath(); g.arc(0, 0, h * 0.42, Math.PI, 0); g.fill(); g.strokeStyle = '#fff4d6'; g.lineWidth = h * 0.05; for (let k = 1; k < 8; k++) { const q = Math.PI * k / 8; g.beginPath(); g.moveTo(-Math.cos(q) * h * 0.52, -Math.sin(q) * h * 0.52); g.lineTo(-Math.cos(q) * h * 0.74, -Math.sin(q) * h * 0.74); g.stroke(); } g.restore();
      text(g, '晨光能源', half * 0.3, h * 0.53, h * 0.7, '#4a1c0a', 'left', 800); }); });
  row(3, () => { g.fillStyle = '#2b1a12'; g.fillRect(0, 0, W, h); both(() => { g.fillStyle = '#6b4127'; g.beginPath(); g.moveTo(0, h); g.lineTo(half * 0.3, h * 0.2); g.lineTo(half * 0.42, h); g.fill(); g.fillStyle = '#efe2cc'; g.beginPath(); g.moveTo(half * 0.3, h * 0.2); g.lineTo(half * 0.235, h * 0.42); g.lineTo(half * 0.29, h * 0.36); g.lineTo(half * 0.33, h * 0.44); g.closePath(); g.fill();
    text(g, '北坡咖啡', half * 0.46, h * 0.53, h * 0.68, '#f3e3c7', 'left', 700); g.strokeStyle = '#d98e4a'; g.lineWidth = h * 0.04; for (const k of [0, 1, 2]) { g.beginPath(); g.moveTo(half * (0.875 + k * 0.022), h * 0.8); g.bezierCurveTo(half * (0.89 + k * 0.022), h * 0.6, half * (0.86 + k * 0.022), h * 0.42, half * (0.875 + k * 0.022), h * 0.2); g.stroke(); } }); });
  row(4, () => { g.fillStyle = '#16264d'; g.fillRect(0, 0, W, h); both(() => { g.fillStyle = '#f2f4f6'; g.beginPath(); g.moveTo(half * 0.15, h * 0.12); g.quadraticCurveTo(half * 0.215, h * 0.4, half * 0.2, h * 0.7); g.lineTo(half * 0.15, h * 0.7); g.fill(); g.fillStyle = '#d4574e'; g.beginPath(); g.moveTo(half * 0.142, h * 0.24); g.quadraticCurveTo(half * 0.11, h * 0.5, half * 0.1, h * 0.7); g.lineTo(half * 0.142, h * 0.7); g.fill();
    text(g, '远帆航运', half * 0.27, h * 0.5, h * 0.7, '#f2f4f6'); }); g.strokeStyle = '#3f64b4'; g.lineWidth = h * 0.06; for (const y of [0.84, 0.95]) { g.beginPath(); for (let x = 0; x <= W; x += 6) g[x ? 'lineTo' : 'moveTo'](x, h * y + h * 0.035 * Math.sin(x / W * 2 * Math.PI * 24 + y * 30)); g.stroke(); } });
}

/** Small printed things in one atlas of 4 x 4 fields: [column, row, columns, rows]. */
const SIGN = { flag: [0, 0, 1, 1], home: [1, 0, 1, 1], away: [2, 0, 1, 1], sub: [3, 0, 1, 1], barHome: [0, 1, 4, 0.5], barAway: [0, 1.5, 4, 0.5], table: [0, 2, 3, 1], monitor: [3, 2, 1, 1] };
function drawSigns(g, W) {
  const c = W / 4; g.fillStyle = '#0f4c5c'; g.fillRect(0, 0, W, W);
  g.fillStyle = '#e09f3e'; g.fillRect(0, 0, c, c); g.fillStyle = '#0f4c5c'; g.beginPath(); g.moveTo(0, c); g.lineTo(c * 0.3, c * 0.42); g.lineTo(c * 0.45, c * 0.62); g.lineTo(c * 0.68, c * 0.24); g.lineTo(c, c * 0.8); g.lineTo(c, c); g.fill();
  crestHome(g, c * 1.5, c * 0.5, c * 0.86); g.fillStyle = '#4a5661'; g.fillRect(c * 2, 0, c, c); crestAway(g, c * 2.5, c * 0.5, c * 0.86);
  g.fillStyle = '#0c1013'; g.fillRect(c * 3, 0, c, c); text(g, '9', c * 3.27, c * 0.54, c * 0.62, '#ffb347', 'center', 800); text(g, '17', c * 3.71, c * 0.54, c * 0.52, '#5fe0c8', 'center', 800);
  g.fillStyle = '#0d4452'; g.fillRect(0, c, W, c / 2); text(g, '云脊 FC', c * 2, c * 1.26, c * 0.34, '#f0b04e', 'center'); text(g, '主 队', c * 0.7, c * 1.26, c * 0.26, '#e8efe9', 'center', 500); text(g, '主 队', c * 3.3, c * 1.26, c * 0.26, '#e8efe9', 'center', 500);
  g.fillStyle = '#efeadb'; g.fillRect(0, c * 1.5, W, c / 2); text(g, '海岬联', c * 2, c * 1.76, c * 0.34, '#4a5661', 'center'); text(g, '客 队', c * 0.7, c * 1.76, c * 0.26, '#4a5661', 'center', 500); text(g, '客 队', c * 3.3, c * 1.76, c * 0.26, '#4a5661', 'center', 500);
  g.fillStyle = '#0f4c5c'; g.fillRect(0, c * 2, c * 3, c); crestHome(g, c * 0.5, c * 2.5, c * 0.72); text(g, '第四官员', c * 1.02, c * 2.52, c * 0.38, '#f5f1e4');
  g.fillStyle = '#0a1216'; g.fillRect(c * 3, c * 2, c, c); g.fillStyle = '#2f7d4a'; g.fillRect(c * 3.08, c * 2.2, c * 0.84, c * 0.5); g.strokeStyle = '#dfe8df'; g.lineWidth = 2; g.strokeRect(c * 3.14, c * 2.26, c * 0.72, c * 0.38); g.beginPath(); g.moveTo(c * 3.5, c * 2.26); g.lineTo(c * 3.5, c * 2.64); g.stroke();
}
function signUV(g, name) { const [x, y, w, h] = SIGN[name], a = g.attributes.uv, e = 0.004; for (let i = 0; i < a.count; i++) a.setXY(i, (x + e * 4 + a.getX(i) * (w - e * 8)) / 4, 1 - (y + e * 4 + (1 - a.getY(i)) * (h - e * 8)) / 4); return g; }

/** The big screens: score, clock and a line of news. */
function drawScore(g, W, H, s) {
  const k = H / 384; g.save(); g.scale(k, k); const w = W / k; g.fillStyle = '#06222b'; g.fillRect(0, 0, w, 384);
  [['#0a3340', 0.62, 0], ['#0c3f4e', 0.42, 3], ['#0f4c5c', 0.24, 1]].forEach(([c, q, seed]) => { ridge(g, 0, 330, w, 330 * q, seed); g.lineTo(w, 330); g.lineTo(0, 330); g.closePath(); g.fillStyle = c; g.fill(); });
  g.fillStyle = '#e09f3e'; g.fillRect(0, 330, w, 54); g.fillRect(0, 0, w, 5);
  if (s.goal) { text(g, '进 球 !', w / 2, 128, 150, s.blink ? '#ffcf70' : '#fff6e0', 'center', 800); text(g, `云脊 FC  ${s.score[0]} : ${s.score[1]}  海岬联`, w / 2, 268, 58, '#f5f1e4', 'center'); }
  else {
    crestHome(g, 118, 150, 164); crestAway(g, w - 118, 150, 164); text(g, '云脊 FC', 118, 272, 44, '#f5f1e4', 'center'); text(g, '海岬联', w - 118, 272, 44, '#f5f1e4', 'center');
    g.fillStyle = 'rgba(3,14,18,.72)'; g.fillRect(262, 40, w - 524, 172); text(g, String(s.score[0]), w / 2 - 128, 131, 176, '#ffffff', 'center', 800); text(g, String(s.score[1]), w / 2 + 128, 131, 176, '#ffffff', 'center', 800); text(g, ':', w / 2, 116, 130, '#e09f3e', 'center', 800);
    text(g, s.half, w / 2 - 34, 271, 34, '#9fc7cf', 'right', 500); text(g, s.clock, w / 2 - 14, 272, 66, '#ffcf70', 'left', 700);
  }
  text(g, s.news, w / 2, 359, 32, '#1c2a2e', 'center', 700); g.restore();
}

// --------------------------------------------------------------------------------------------------------------------- turf
const f1 = v => (Number.isInteger(v) ? v + '.0' : String(v));
/** Shared by the ground (per pixel) and the blades (per root): where paint lies, which way the mower bent the grass, its colour. */
const TURF = /* glsl */`
uniform sampler2D tNoise;
const vec2 F = vec2(${f1(HX)}, ${f1(HZ)}), GRASS = vec2(${f1(GRASS.x)}, ${f1(GRASS.z)});
// share of a pixel of width w at x that lies in a..b
float cov(float x, float a, float b, float w) { return clamp((min(x + .5 * w, b) - max(x - .5 * w, a)) / w, 0., 1.); }
float area(vec2 p, vec2 a, vec2 b, vec2 w) { return cov(p.x, a.x, b.x, w.x) * cov(p.y, a.y, b.y, w.y); }
float frame(vec2 p, vec2 a, vec2 b, vec2 w) { return area(p, a, b, w) - area(p, a + .12, b - .12, w); }
float arc(vec2 v, float r, vec2 w) { float l = length(v); vec2 g = abs(v) / max(l, 1e-4); return cov(l, r - .12, r, dot(g, w)); }
float dotAt(vec2 v, float r, vec2 w) { float l = length(v), k = max(w.x, w.y); return clamp((r - l) / k + .5, 0., 1.) * min(1., 4. * r * r / (w.x * w.y)); }
float paintAt(vec2 p, vec2 w) {
  vec2 a = abs(p), q = vec2(F.x - a.x, p.y);                                       // q: from the goal line inwards
  if (a.x > F.x + 1. || a.y > F.y + 3.) return 0.;
  float s = frame(p, -F, F, w), on = step(a.y, F.y);
  s = max(s, cov(p.x, -.06, .06, w.x) * on);                                       // halfway line, circle, spot
  s = max(s, max(arc(p, 9.15, w), dotAt(p, .12, w)));
  s = max(s, frame(q, vec2(0., -20.16), vec2(16.5, 20.16), w));                    // penalty area, goal area
  s = max(s, frame(q, vec2(0., -9.16), vec2(5.5, 9.16), w));
  vec2 m = q - vec2(11., 0.); s = max(s, dotAt(m, .12, w));                        // penalty mark, its arc outside the area
  s = max(s, arc(m, 9.15, w) * cov(q.x, 16.5, 99., w.x));
  vec2 c = F - a; s = max(s, arc(c, 1., w) * step(0., c.x) * step(0., c.y));       // corner arcs
  s = max(s, area(vec2(c.x, c.y), vec2(-.42, 10.09), vec2(-.12, 10.21), w));       // marks 9.15 m from the corner arc
  s = max(s, area(vec2(c.x, c.y), vec2(10.09, -.42), vec2(10.21, -.12), w));
  float dash = step(fract(p.x / .6), .5);                                          // technical areas, 1 m from the touch line
  if (p.y < -F.y) s = max(s, .85 * max(area(vec2(a.x, p.y), vec2(${f1(DUGOUTS[0].x - DUGOUTS[0].w / 2 - 1)}, -35.06), vec2(${f1(DUGOUTS[0].x + DUGOUTS[0].w / 2 + 1)}, -35.), w) * mix(dash, .5, clamp(w.x * 2., 0., 1.)), 0.));
  return s;
}
// the mower goes to and fro: bands across the field in step with the penalty area, and a weaker pass lengthwise
vec2 bendAt(vec2 p, vec2 w, float wob) {
  float q = F.x - abs(p.x) + wob * .10, wide = 5.5, i, f;
  if (q < 16.5) { f = q / 5.5; i = floor(f); } else { wide = 6.; f = (q - 16.5) / 6.; i = floor(f) + 3.; }
  float s = mod(i + step(p.x, 0.), 2.) * 2. - 1.; s *= clamp((.5 - abs(fract(f) - .5)) * wide / max(.07, w.x), 0., 1.);
  float g = (p.y + F.y + wob * .10) / ${f1(HZ * 2 / 12)}, t = mod(floor(g), 2.) * 2. - 1.; t *= clamp((.5 - abs(fract(g) - .5)) * ${f1(HZ * 2 / 12)} / max(.07, w.y), 0., 1.);
  return vec2(.42 * t, s);
}
float wearAt(vec2 p, vec4 n) {
  vec2 q = vec2(F.x - abs(p.x), p.y);
  float mouth = 1. - length((q - vec2(1.1, 0.)) / vec2(3.1, 3.9)), spot = 1. - length((q - vec2(11., 0.)) / vec2(1.1, .8)), mid = 1. - length(p / vec2(1.7, 1.4));
  float run = (1. - abs(abs(p.y) - F.y - .75) / .45) * step(abs(p.x), F.x) * .3, w = max(max(mouth * 1.05, spot * .55), max(mid * .45, run));
  return smoothstep(.12, .95, w + (n.b - .5) * .55 + (n.a - .5) * .45 * step(.01, w)) * step(0., w);
}
// colour of the standing grass: tips turned away from the eye show their lit length, tips turned to it show the shade between
vec3 turfAt(vec2 p, vec2 bend, vec3 toEye, vec4 n1, vec4 n2, vec4 n3, float wear) {
  float lean = -dot(bend, toEye.xz), macro = .5 * (n1.r - .5) + .42 * (n2.g - .5) + .30 * (n3.b - .5);
  vec3 c = mix(vec3(.024, .070, .0150), vec3(.084, .163, .0360), clamp(.47 + .34 * lean + .46 * macro, 0., 1.2));
  c = mix(c, vec3(.112, .138, .044), clamp((n1.g - .5) * .45 + (n2.r - .5) * .40 + (n3.g - .5) * .3, 0., .32));     // drier patches
  return mix(c, vec3(.138, .118, .062) * (.75 + .5 * n3.a), wear * .72);
}
const mat2 R1 = mat2(.8, .6, -.6, .8), R2 = mat2(.28, .96, -.96, .28);
`;

function groundMaterial(u) {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff }); m.name = 'turf';
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = (modelMatrix * vec4(position, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vP; uniform sampler2D tBlade; uniform vec3 uGlow; vec3 bent = vec3(0., 1., 0.);
${TURF}
const vec3 FRONT = vec3(${f1(FRONT.hx - FRONT.r)}, ${f1(FRONT.hz - FRONT.r)}, ${f1(FRONT.r)});`).replace('#include <color_fragment>', /* glsl */`
  vec2 p = vP.xz, gx = dFdx(p), gy = dFdy(p), w = max(sqrt(gx * gx + gy * gy), vec2(.004));
  vec3 toEye = cameraPosition - vP; float dist = length(toEye); toEye /= dist;
  vec4 n1 = texture2D(tNoise, p * .0143), n2 = texture2D(tNoise, R1 * p * .0531), n3 = texture2D(tNoise, R2 * p * .263), n4 = texture2D(tNoise, R1 * p * 1.31);
  vec4 b1 = texture2D(tBlade, p * .91), b2 = texture2D(tBlade, R2 * p * .57);
  float pick = smoothstep(.42, .58, n3.r); vec4 bl = mix(b1, b2, pick);
  vec2 lean2 = pick > .5 ? (bl.ba - .5) * mat2(.28, -.96, .96, .28) : bl.ba - .5;
  vec3 c; float edge = min(GRASS.x - abs(p.x), GRASS.y - abs(p.y)) + (n4.b - .5) * .05;
  if (edge > 0.) {
    float wear = wearAt(p, vec4(n2.r, n2.g, n3.b, n4.b)); vec2 bend = bendAt(p, w, (n4.a - .5) * 2. + (n4.g - .5) * 2.);
    c = turfAt(p, bend, toEye, n1, n2, n3, wear);
    c *= 1. + .34 * (n4.b - .5) + .30 * (n4.r - .5);                               // tufts the size of a hand
    float light = bl.r * 2.; c *= mix(1., light, .8);
    c = mix(c, vec3(.165, .155, .070) * light, smoothstep(.45, .9, bl.g) * .55);     // dry blades
    vec2 soft = p + (vec2(n4.a, n4.b) - .5) * .022 + lean2 * .012;                 // the roller paints blades, not a line
    float white = paintAt(soft, max(w, vec2(.012))); white *= clamp(.50 + .62 * light - .25 * (1. - n4.a), 0., 1.);
    c = mix(c, vec3(.74, .76, .70) * (.62 + .38 * light), white * .93);
    c *= smoothstep(0., .05, edge) * .5 + .5;
    bent = normalize(vec3(lean2.x * .8 + bend.x * .12, 1., lean2.y * .8 + bend.y * .12));
  } else {
    // artificial turf: short, even, blue-green, laid in rolls of 4 m, with rubber crumb between the fibres
    vec2 e = abs(p) - FRONT.xy; float d = (e.x > 0. && e.y > 0. ? length(e) : max(e.x, e.y)) - FRONT.z, wd = max(w.x, w.y);
    c = vec3(.021, .062, .040) * (1. + .22 * (n2.g - .5) + .3 * (n4.b - .5)) * mix(1., bl.r * 2., .62);
    float roll = abs(fract(p.x / 4. + .5) - .5) * 4.; c *= 1. - .3 * cov(roll, -1., .012, w.x) + .05 * (mod(floor(p.x / 4. + .5), 2.) - .5);
    // the way out of the tunnel: a teal runner with amber edges
    float way = cov(abs(p.x), -9., 1.7, w.x) * step(p.y, 0.), rim = cov(abs(p.x), 1.52, 1.62, w.x) * step(p.y, 0.);
    c = mix(c, vec3(.010, .052, .070) * (.8 + .4 * bl.r) * (1. + .3 * (n4.b - .5)), way); c = mix(c, vec3(.52, .24, .035) * (.8 + .4 * bl.r), rim);
    // slot drain and the kerb at the foot of the stand
    float along = e.x > 0. && e.y > 0. ? atan(e.y, e.x) * FRONT.z : (e.x > e.y ? p.y : p.x), slot = cov(abs(fract(along / .05) - .5) * .05, -1., .012, wd);
    float drain = cov(d, -.62, -.36, wd), kerb = cov(d, -.36, 1., wd);
    c = mix(c, vec3(.17, .175, .175) * mix(1., .12, slot * step(abs(d + .49), .095)), drain); c = mix(c, vec3(.31, .30, .285) * (.8 + .4 * n4.b), kerb);
    c *= 1. - .5 * cov(d, -.64, -.62, wd); c *= smoothstep(0., .05, -edge) * .55 + .45;
    bent = normalize(vec3(lean2.x * .35, 1., lean2.y * .35) * vec3(1. - kerb, 1., 1. - kerb));
  }
  diffuseColor.rgb = c;
  // light of the boards on the ground in front of them, at dusk and night
  float gz = exp(-max(0., ${f1(BOARDS[0].a[1])} - p.y) / 1.5) * step(p.y, ${f1(BOARDS[0].a[1])}) * smoothstep(53., 49., abs(p.x)), gx2 = exp(-max(0., ${f1(BOARDS[1].a[0])} - abs(p.x)) / 1.5) * step(abs(p.x), ${f1(BOARDS[1].a[0])}) * smoothstep(35., 31., abs(p.y));
  totalEmissiveRadiance += c * uGlow * (gz + gx2);`).replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(bent, 0.)).xyz);');
  };
  return m;
}

function bladeMaterial(u) {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }); m.name = 'blades';
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
attribute vec4 aTuft, aBlade; uniform vec4 uPatch; uniform vec2 uSize; varying vec3 vCol;
${TURF}
#define NOISE(k) textureLod(tNoise, k, 0.)`).replace('#include <beginnormal_vertex>', /* glsl */`
  // the patch is a torus carried along ahead of the eye: a tuft stays where it is on the field until it is out of reach
  float S = uPatch.z, H = S * .5; vec2 at = aTuft.xy * S; at += S * floor((uPatch.xy - at) / S + .5);
  float ca = cos(aTuft.z), sa = sin(aTuft.z); vec2 root = at + mat2(ca, sa, -sa, ca) * position.xz; float t = position.y;
  vec2 rim = abs(root - uPatch.xy) / H; float jit = aBlade.w - .5;
  float grow = (1. - smoothstep(.50, .84, distance(root, cameraPosition.xz) / (H + uPatch.w) + jit * .3)) * (1. - smoothstep(.66, .88, max(rim.x, rim.y) + jit * .1));
  grow *= step(max(abs(root.x) - GRASS.x, abs(root.y) - GRASS.y), -.02);
  vec3 toEye = normalize(cameraPosition - vec3(root.x, 0., root.y));
  vec4 n1 = NOISE(root * .0143), n2 = NOISE(R1 * root * .0531), n3 = NOISE(R2 * root * .263), n4 = NOISE(R1 * root * 1.31);
  float wear = wearAt(root, vec4(n2.r, n2.g, n3.b, n4.b)); vec2 bend = bendAt(root, vec2(.01), (n4.a - .5) * 2. + (n4.g - .5) * 2.);
  float yaw = aBlade.z + aTuft.z; vec2 dir = vec2(cos(yaw), sin(yaw)); float high = uSize.x * aBlade.y * grow * (1. - .65 * wear) * (.8 + .5 * n4.b);
  vec2 tip = (dir * (.25 + .75 * aBlade.w) + bend * .42) * high;
  vec3 blade = vec3(root.x, -.002, root.y) + vec3(tip.x, high, tip.y) * t + vec3(-dir.y, 0., dir.x) * aBlade.x * uSize.y * min(1., grow * 3.);
  float white = paintAt(root, vec2(.012)), tone = fract(aBlade.w * 7.31 + aTuft.w * 3.7);
  vCol = turfAt(root, bend, toEye, n1, n2, n3, wear) * (1. + .34 * (n4.b - .5) + .30 * (n4.r - .5));
  vCol = mix(vCol, vec3(.165, .155, .070), step(.95, tone) * .45); vCol = mix(vCol, vec3(.74, .76, .70) * .85, white * step(tone, .86) * smoothstep(-.4, .5, t));
  vCol *= mix(.60, 1.65, t) * (.80 + .40 * fract(tone * 5.3));
  vec3 objectNormal = normalize(vec3(bend.x * .12 + (aBlade.x > 0. ? -dir.y : dir.y) * .3, 1., bend.y * .12 + (aBlade.x > 0. ? dir.x : -dir.x) * .3));`)
      .replace('#include <begin_vertex>', 'vec3 transformed = blade;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCol;').replace('#include <color_fragment>', 'diffuseColor.rgb = vCol;')
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
  };
  return m;
}

/** Blades in tufts of 12 triangles, spread evenly over a square of side `size` that runs `ahead` metres in front of the visitor. */
function bladePatch(size, ahead, triangles, height, width, seed, shared) {
  const N = 12, r = rng(seed), g = new THREE.InstancedBufferGeometry(), pos = new Float32Array(N * 9), own = new Float32Array(N * 12), tufts = Math.round(triangles / N), off = new Float32Array(tufts * 4), spread = Math.min(0.16, 0.9 * size / Math.sqrt(tufts));
  for (let i = 0; i < N; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * spread, x = Math.cos(a) * d, z = Math.sin(a) * d, h = 0.6 + 0.8 * r(), yaw = r() * 6.283, w = r();
    for (let k = 0; k < 3; k++) { pos.set([x, k === 2 ? 1 : 0, z], (i * 3 + k) * 3); own.set([k === 2 ? 0 : k - 0.5, h, yaw, w], (i * 3 + k) * 4); } }
  for (let i = 0; i < tufts; i++) off.set([r(), r(), r() * 6.283, r()], i * 4);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(N * 9).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('aBlade', new THREE.BufferAttribute(own, 4)); g.setAttribute('aTuft', new THREE.InstancedBufferAttribute(off, 4)); g.instanceCount = tufts;
  const patch = new THREE.Vector4(0, 0, size, ahead), m = new THREE.Mesh(g, bladeMaterial({ ...shared, uPatch: { value: patch }, uSize: { value: new THREE.Vector2(height, width) } }));
  m.frustumCulled = false; m.receiveShadow = true;
  // The eye decides, so turning the head spends no blade behind it. An override material (normals or depth for a post effect)
  // does not know where the blades stand: draw none then; none either from the stands.
  m.onBeforeRender = (_r, _s, camera, _g, material) => {
    const e = camera.matrixWorld.elements, x = e[12], y = e[13], z = e[14], use = material === m.material && y < 5 && Math.abs(x) < GRASS.x + 10 && Math.abs(z) < GRASS.z + 10;
    g.instanceCount = use ? tufts : 0; patch.x = x - e[8] * ahead; patch.y = z - e[10] * ahead;
  };
  return m;
}

// --------------------------------------------------------------------------------------------------------------- geometry
const placed = (x, y, z, yaw = 0, s = 1) => new THREE.Matrix4().compose(V3(x, y, z), new THREE.Quaternion().setFromAxisAngle(V3(0, 1, 0), yaw), V3(s, s, s));
function rod(a, b, r, seg = 8) { const d = b.clone().sub(a), g = new THREE.CylinderGeometry(r, r, d.length(), seg); return g.applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), d.normalize()), V3(1, 1, 1))); }
/** Grid surface f(u, v) -> [x, y, z], uv from `uv(u, v)`. */
function surface(nu, nv, f, uv = (u, v) => [u, v]) {
  const p = [], t = [], ix = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { p.push(...f(i / nu, j / nv)); t.push(...uv(i / nu, j / nv)); if (i < nu && j < nv) { const a = j * (nu + 1) + i, b = a + nu + 1; ix.push(a, a + 1, b, a + 1, b + 1, b); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2)); g.setIndex(ix); g.computeVertexNormals(); return g;
}

function goalNet(s) {
  const zp = GOAL.w / 2 + GOAL.r, yb = GOAL.h + GOAL.r, n = GOAL.r, X = o => s * (GOAL.x + o), hump = v => Math.sin(Math.PI * clamp(v)), M = 0.48;                  // M = metres per tile of the net texture
  const len = [GOAL.topDepth - n, Math.hypot(GOAL.depth - GOAL.topDepth, yb), 0.22], all = len[0] + len[1] + len[2];
  // roof, back and the slack that lies on the grass, in one sheet
  const sheet = surface(44, 40, (u, v) => { const z = (u * 2 - 1) * zp, d = v * all, across = hump(u) ** 0.7;
    if (d < len[0]) { const k = d / len[0]; return [X(n + d), yb - 0.02 - 0.05 * k - (0.15 * hump(k) + 0.11 * k * k) * across - 0.015 * Math.sin(u * 40) * hump(k), z]; }
    if (d < len[0] + len[1]) { const k = (d - len[0]) / len[1], y0 = yb - 0.07 - 0.11 * across; return [X(GOAL.topDepth + (GOAL.depth - GOAL.topDepth) * k + (0.13 * hump(k ** 0.8) + 0.02 * Math.sin(u * 23 + k * 5) * k) * across), y0 * (1 - k) + 0.02, z]; }
    const k = (d - len[0] - len[1]) / len[2]; return [X(GOAL.depth - k * 0.2), 0.02 + 0.03 * hump(k) + 0.012 * Math.sin(u * 60), z]; }, (u, v) => [(u * 2 - 1) * zp / M, v * all / M]);
  const flank = q => surface(16, 20, (u, v) => { const o = n + u * (GOAL.topDepth + (GOAL.depth - GOAL.topDepth) * v - n), y = (yb - 0.02 - 0.05 * u) * (1 - v) + 0.01; return [X(o), y, q * (zp + 0.10 * hump(u) * hump(v ** 0.8) + 0.01 * Math.sin(v * 14 + u * 5))]; }, (u, v) => [u * GOAL.depth / M, v * yb / M]);
  return [sheet, flank(1), flank(-1)];
}

/** A padded bench seat: a rounded cross-section swept along pan, back and head rest. Colours go into the vertices. */
function padSeat() {
  const S = [[0.33, 0.40, 0.44, 0.03], [0.335, 0.425, 0.50, 0.07], [0.29, 0.445, 0.53, 0.11], [0.12, 0.43, 0.54, 0.12], [-0.06, 0.41, 0.54, 0.12], [-0.16, 0.44, 0.55, 0.12], [-0.215, 0.54, 0.56, 0.12], [-0.25, 0.68, 0.57, 0.12], [-0.285, 0.84, 0.56, 0.11], [-0.31, 0.98, 0.50, 0.10], [-0.325, 1.06, 0.36, 0.09], [-0.335, 1.15, 0.32, 0.09], [-0.345, 1.23, 0.31, 0.08], [-0.348, 1.265, 0.26, 0.03]];
  const U = [-1, -0.92, -0.74, -0.66, -0.62, -0.3, 0, 0.3, 0.62, 0.66, 0.74, 0.92, 1, 0.8, 0, -0.8], P = [], C = [], T = [], I = [], n = U.length, col = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
  const dark = col(0x1b2326), teal = col(0x14576a), amber = col(0xc98a35);
  S.forEach(([z, y, w, th], i) => { const a = S[Math.max(0, i - 1)], b = S[Math.min(S.length - 1, i + 1)], tz = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tz, ty), nz = ty / l, ny = -tz / l;
    U.forEach((u, j) => { const front = j < 13, k = Math.abs(u), o = front ? th / 2 * Math.sqrt(1 - Math.min(1, k) ** 8) + (i > 0 && i < 10 ? 0.045 * k ** 4 * (1 - k ** 12) : 0) : -th / 2 * (1 - 0.35 * k ** 4);
      P.push(u * w / 2, y + ny * o, z + nz * o); T.push(u * w / 2, i * 0.09); C.push(...(!front || k > 0.7 || i > 11 || i < 1 ? dark : k > 0.63 ? amber : teal)); }); });
  for (let i = 0; i < S.length - 1; i++) for (let j = 0; j < n; j++) { const a = i * n + j, b = i * n + (j + 1) % n; I.push(a, b, a + n, b, b + n, a + n); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}

const DUG = { back: -1.5, front: 1.3, step: 0.24, rows: [{ z: -0.88, y: 0.24 }, { z: 0.12, y: 0 }] };
const DUG_CURVE = new THREE.CatmullRomCurve3([[0, 0, -1.5], [0, 0.7, -1.49], [0, 1.35, -1.40], [0, 1.9, -1.12], [0, 2.22, -0.62], [0, 2.36, 0.1], [0, 2.38, 0.75], [0, 2.32, 1.3]].map(p => V3(...p)), false, 'centripetal');

// ---------------------------------------------------------------------------------------------------------------- builder
export function buildPitch(ctx) {
  const { M, quality, colliders, state } = ctx, low = quality === 'low', high = quality === 'high', aniso = low ? 2 : 8, group = new THREE.Group(); group.name = 'pitch';
  const parts = [], put = (material, geometry, matrix) => { if (geometry.attributes.uv === undefined || !geometry.index) metreUV(geometry); parts.push({ geometry, material, matrix }); };
  const solid = (material, geometry, matrix) => { const g = geometry.index ? geometry.toNonIndexed() : geometry; metreUV(g); parts.push({ geometry: g, material, matrix }); };

  // ---- ground
  const shared = { tNoise: { value: noiseTexture(256) }, tBlade: { value: bladeTexture(low ? 512 : 1024, low ? 0.55 : 1.1, aniso) }, uGlow: { value: new THREE.Color(0, 0, 0) } };
  const rim = 160, gp = [0, 0, 0], gi = []; for (let i = 0; i < rim; i++) { const q = ring(0.02, i / rim); gp.push(q.x, 0, q.z); gi.push(0, 1 + (i + 1) % rim, 1 + i); }
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3)); gg.setAttribute('normal', new THREE.Float32BufferAttribute(gp.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); gg.setIndex(gi);
  const ground = new THREE.Mesh(gg, groundMaterial(shared)); ground.receiveShadow = true; ground.name = 'turf'; group.add(ground);
  const blades = low ? [] : high ? [bladePatch(6.8, 1.5, 100000, 0.030, 0.0042, 51, shared), bladePatch(13.6, 3.6, 130000, 0.033, 0.0068, 52, shared)] : [bladePatch(6.6, 1.5, 62000, 0.030, 0.0050, 51, shared), bladePatch(13.2, 3.6, 78000, 0.033, 0.0084, 52, shared)];
  blades.forEach((b, i) => { b.name = 'blades' + i; group.add(b); });

  // ---- goals
  const nets = [];
  for (const s of [-1, 1]) {
    const zp = GOAL.w / 2 + GOAL.r, yb = GOAL.h + GOAL.r, x = s * GOAL.x, back = s * (GOAL.x + GOAL.depth), seg = low ? 12 : 24;
    for (const q of [-1, 1]) {
      put(M.white, rod(V3(x, 0, q * zp), V3(x, yb, q * zp), GOAL.r, seg)); put(M.white, new THREE.SphereGeometry(GOAL.r, seg, 8).translate(x, yb, q * zp));
      put(M.white, rod(V3(x, 0.03, q * zp), V3(back, 0.03, q * zp), 0.025)); put(M.black, new THREE.CylinderGeometry(0.085, 0.085, 0.012, 16).translate(x, 0.004, q * zp));
      // free-standing stanchion and the cords that hold the net up and out
      const px = s * (GOAL.x + GOAL.depth + 0.85), pz = q * (zp + 0.35), top = V3(px, 2.85, pz), corner = V3(s * (GOAL.x + GOAL.topDepth), yb - 0.07, q * zp);
      put(M.steelDark, rod(V3(px, 0, pz), top, 0.035, 10)); put(M.steelDark, new THREE.CylinderGeometry(0.12, 0.14, 0.03, 14).translate(px, 0.015, pz)); put(M.white, rod(corner, top, 0.004, 4));
      colliders.wall(x, q * zp, back, q * zp, 0, yb); colliders.wall(px, pz, px + 0.02, pz, 0, 2.8);
    }
    put(M.white, rod(V3(x, yb, -zp), V3(x, yb, zp), GOAL.r, seg)); put(M.white, rod(V3(back, 0.03, -zp), V3(back, 0.03, zp), 0.025)); colliders.wall(back, -zp, back, zp, 0, yb);
    nets.push(...goalNet(s));
  }
  const uHit = { value: new THREE.Vector4(0, 0, 0, 0) }, uHitDir = { value: V3(0, 0, 0) };
  const netMat = new THREE.MeshLambertMaterial({ map: netTexture(low ? 256 : 512, aniso), transparent: true, depthWrite: false, side: THREE.DoubleSide }); netMat.name = 'net';
  netMat.onBeforeCompile = s => { Object.assign(s.uniforms, { uHit, uHitDir }); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 uHit; uniform vec3 uHitDir;').replace('#include <begin_vertex>', 'vec3 transformed = position; { vec3 d = position - uHit.xyz; transformed += uHitDir * uHit.w * exp(-dot(d, d) * 1.3) * smoothstep(0., .3, position.y); }'); };
  const [net] = mergeStatic(nets.map(geometry => ({ geometry, material: netMat }))); net.name = 'net'; net.renderOrder = 2; group.add(net);

  // ---- corner flags
  const flagPos = [], flagUV = [], flagBase = [], FW = 0.5, FH = 0.36, nu = 10, nv = 4;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * HX, z = sz * HZ; put(M.white, rod(V3(x, 0, z), V3(x, 1.62, z), 0.0175, 10)); put(M.fabricAmber, new THREE.SphereGeometry(0.026, 10, 8).translate(x, 1.63, z)); put(M.black, new THREE.CylinderGeometry(0.035, 0.045, 0.05, 12).translate(x, 0.02, z));
    colliders.wall(x, z, x + 0.01, z, 0, 1.6);
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 0], [1, 1], [0, 1]]) { const u = (i + a) / nu, v = (j + b) / nv; flagPos.push(u * FW, 1.6 - FH + v * FH, 0); flagUV.push(u, v); flagBase.push(x, z, sx * 1.7 + sz); }
  }
  const signs = new THREE.MeshStandardMaterial({ map: canvasTexture(low ? 512 : 1024, low ? 512 : 1024, drawSigns, { aniso }), roughness: 0.7 }); signs.name = 'signs';
  const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(flagPos, 3)); fg.setAttribute('uv', new THREE.Float32BufferAttribute(flagUV, 2)); fg.setAttribute('normal', new THREE.Float32BufferAttribute(flagPos.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3)); fg.setAttribute('aBase', new THREE.Float32BufferAttribute(flagBase, 3)); signUV(fg, 'flag');
  const uTime = { value: 0 }, flagMat = new THREE.MeshLambertMaterial({ map: signs.map, side: THREE.DoubleSide }); flagMat.name = 'flag';
  flagMat.onBeforeCompile = s => { s.uniforms.uTime = uTime;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aBase; uniform float uTime;').replace('#include <beginnormal_vertex>', /* glsl */`
  float k = position.x / ${f1(FW)}, ph = uTime * 5.2 - k * 5.5 + aBase.z, gust = .62 + .38 * sin(uTime * .7 + aBase.z), yaw = .55 + .35 * sin(uTime * .43 + aBase.z * .5), droop = (1. - gust) * .8 + .12;
  float swing = .075 * k * sin(ph + position.y * 3.), slope = .075 * (sin(ph + position.y * 3.) - 5.5 * k * cos(ph + position.y * 3.)) / ${f1(FW)}; vec2 dir = vec2(cos(yaw), sin(yaw));
  vec3 cloth = vec3(aBase.x, position.y - droop * k * k * .22, aBase.y) + vec3(dir.x, 0., dir.y) * position.x * (1. - .18 * droop * k) + vec3(-dir.y, 0., dir.x) * swing;
  vec3 objectNormal = normalize(vec3(-dir.y, .15, dir.x) - vec3(dir.x, 0., dir.y) * slope);`).replace('#include <begin_vertex>', 'vec3 transformed = cloth;'); };
  const flags = new THREE.Mesh(fg, flagMat); flags.name = 'flags'; flags.frustumCulled = false; flags.receiveShadow = true; group.add(flags);

  // ---- LED boards: housing, feet, and one lit face
  const lp = [], lu = [], ls = [], tilt = 0.07;
  BOARDS.forEach(({ a, b }, k) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz), ux = dx / len, uz = dz / len, nx = -uz, nz = ux, yaw = Math.atan2(-uz, ux), mid = placed((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2, yaw);   // n points to the pitch
    const P = (s, y, o) => [a[0] + ux * s + nx * o, y, a[1] + uz * s + nz * o], y0 = 0.06, y1 = BOARD.h, o0 = 0.055, o1 = o0 - tilt;
    for (const [s, v] of [[0, 0], [len, 0], [0, 1], [len, 0], [len, 1], [0, 1]]) { lp.push(...P(s, v ? y1 - 0.02 : y0, v ? o1 : o0)); lu.push(s - len / 2, v); ls.push(k); }
    const shell = new THREE.Shape([[0.05, 0.04], [0.05 - tilt, BOARD.h], [-0.055 - tilt, BOARD.h], [-0.055, 0.04]].map(q => new THREE.Vector2(...q))), hull = new THREE.ExtrudeGeometry(shell, { depth: len, bevelEnabled: false }).translate(0, 0, -len / 2).rotateY(-Math.PI / 2);
    solid(M.steelDark, hull, mid); const feet = Math.round(len / 2);
    for (let i = 0; i <= feet; i++) { const s = -len / 2 + 0.1 + (len - 0.2) * i / feet; solid(M.black, box(0.04, 0.03, 0.5, s, 0, -0.2), mid); solid(M.black, new THREE.BoxGeometry(0.03, 0.68, 0.03).rotateX(0.42).translate(s, 0.36, -0.27), mid); }
    colliders.wall(a[0], a[1], b[0], b[1], 0, BOARD.h);
  });
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3)); lg.setAttribute('uv', new THREE.Float32BufferAttribute(lu, 2)); lg.setAttribute('aSide', new THREE.Float32BufferAttribute(ls, 1));
  const adverts = canvasTexture(low ? 1024 : 2048, low ? 320 : 640, drawAdverts, { aniso }); adverts.wrapS = THREE.RepeatWrapping;
  const uGain = { value: 1 }, ledMat = new THREE.MeshBasicMaterial({ map: adverts }); ledMat.name = 'led';
  ledMat.onBeforeCompile = s => { Object.assign(s.uniforms, { uTime, uGain });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aSide; varying float vSide; varying vec2 vM;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvM = uv; vSide = aSide;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uTime, uGain; varying float vSide; varying vec2 vM;').replace('#include <map_fragment>', /* glsl */`
  // every 14 s the next advert rolls up; the picture drifts slowly along the board
  float beat = uTime / 14. + vSide * .21, k = floor(beat) + floor(vSide + .5) * 2., roll = smoothstep(.92, 1., fract(beat)), v = vM.y - roll, row = mod(k + step(v, 0.), ${f1(AD_ROWS)}); v = clamp(fract(v), .012, .988);
  vec2 at = vec2(vM.x / ${f1(AD_LENGTH)} + uTime * .012, 1. - (row + 1. - v) / ${f1(AD_ROWS)}), dx = dFdx(vM), dy = dFdy(vM), sc = vec2(1. / ${f1(AD_LENGTH)}, 1. / ${f1(AD_ROWS)});
  vec3 ad = textureGrad(map, at, dx * sc, dy * sc).rgb; vec2 cell = vec2(vM.x, vM.y * .84) / .0125, fw = fwidth(cell), q = abs(fract(cell) - .5);
  float led = 1.75 * smoothstep(.46, .26, max(q.x, q.y)) + .12, seam = step(abs(fract(vM.x / .96) - .5), .497);
  diffuseColor.rgb = ad * mix(led, 1., clamp(max(fw.x, fw.y) * 1.8 - .25, 0., 1.)) * mix(seam, 1., clamp(fwidth(vM.x) * 120., 0., 1.)) * uGain;`); };
  const led = new THREE.Mesh(lg, ledMat); led.name = 'boards'; group.add(led);

  // ---- dugouts
  const roofGlass = M.glass.clone(); roofGlass.name = 'glassTinted'; roofGlass.color.set(0x7fa9b0); roofGlass.opacity = 0.3;
  const seats = [], glass = [], lampZ = DUG.front - 0.06;
  DUGOUTS.forEach((d, k) => {
    const W = d.w, at = placed(d.x, 0, d.z), curve = DUG_CURVE.getSpacedPoints(26), pane = (u0, u1, x0, x1) => surface(1, 18, (u, v) => { const q = DUG_CURVE.getPointAt(u0 + (u1 - u0) * v); return [x0 + (x1 - x0) * u, q.y, q.z]; });
    const total = DUG_CURVE.getLength(), wall = 0.86 / total; glass.push({ geometry: pane(wall, 1, -W / 2, W / 2), material: roofGlass, matrix: at });
    put(M.fabricTeal, pane(0.01, wall, -W / 2 + 0.02, W / 2 - 0.02).translate(0, 0, 0.02), at); put(M.steelDark, pane(0.01, wall, W / 2, -W / 2).translate(0, 0, -0.02), at);
    const ribs = 6; for (let i = 0; i <= ribs; i++) { const x = -W / 2 + W * i / ribs; put(M.steelPainted, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curve.map(q => V3(x, q.y, q.z))), low ? 12 : 24, i % ribs ? 0.022 : 0.04, 8), at); }
    for (const [y, z] of [[2.32, 1.3], [2.3, -0.35], [0.88, -1.48]]) put(M.steelPainted, rod(V3(-W / 2, y, z), V3(W / 2, y, z), 0.028), at);
    // ends: glass cheeks, cut back at the front so that one walks in easily
    const cheek = new THREE.Shape([[1.5, 0.12], ...curve.map(q => [-q.z, q.y]).filter(q => q[0] > -0.55), [-0.55, 2.34], [-0.3, 0.7], [-0.3, 0.12]].map(q => new THREE.Vector2(...q)));
    for (const s of [-1, 1]) { const x = s * W / 2; glass.push({ geometry: new THREE.ShapeGeometry(cheek).rotateY(Math.PI / 2).translate(x, 0, 0), material: roofGlass, matrix: at }); put(M.steelPainted, rod(V3(x, 0, 0.3), V3(x, 0.7, 0.3), 0.025), at); put(M.steelPainted, rod(V3(x, 0.7, 0.3), V3(x, 2.34, 0.55), 0.025), at);
      colliders.wall(d.x + x, d.z + DUG.back, d.x + x, d.z + 0.3, 0, 2.3); }
    solid(M.rubber, box(W - 0.1, 0.02, DUG.front - DUG.back, 0, 0, (DUG.front + DUG.back) / 2), at); solid(M.steelDark, box(W - 0.12, DUG.step, 1.02, 0, 0, -0.96), at); solid(M.fabricAmber, box(W - 0.12, 0.02, 0.03, 0, DUG.step - 0.012, -0.445), at);
    solid(M.lampCool, box(W - 0.6, 0.015, 0.03, 0, 2.285, lampZ - 0.12), at); solid(M.black, box(W, 0.17, 0.03, 0, 2.24, DUG.front + 0.02), at);
    put(signs, signUV(new THREE.PlaneGeometry(3.4, 0.17 * 0.92).translate(0, 2.325, DUG.front + 0.037), k ? 'barAway' : 'barHome'), at);
    const n = 15, pitch = 0.69; DUG.rows.forEach(r => { solid(M.steelDark, box(n * pitch, 0.06, 0.08, 0, r.y + 0.26, r.z - 0.02), at); for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * pitch; seats.push(placed(d.x + x, r.y, d.z + r.z)); if (i % 2 === 0) solid(M.steelDark, box(0.06, 0.28, 0.3, x, r.y, r.z - 0.02), at); } });
    colliders.wall(d.x - W / 2, d.z + DUG.back, d.x + W / 2, d.z + DUG.back, 0, 2.3); colliders.wall(d.x - W / 2, d.z + 0.45, d.x + W / 2, d.z + 0.45, 0, 1);
    // drinks and a kit case at the end of the bench
    for (let i = 0; i < 6; i++) put(M.white, new THREE.CylinderGeometry(0.035, 0.038, 0.2, 10).translate(W / 2 - 0.5 - (i % 3) * 0.1, 0.52, 0.86 + Math.floor(i / 3) * 0.1), at);
    solid(M.fabricTeal, box(0.5, 0.36, 0.34, W / 2 - 0.6, 0.02, 0.9), at); solid(M.black, box(0.52, 0.03, 0.36, W / 2 - 0.6, 0.38, 0.9), at); solid(M.fabricAmber, box(0.51, 0.03, 0.35, W / 2 - 0.6, 0.2, 0.9), at);
  });

  // ---- the fourth official, between tunnel and home dugout
  { const at = placed(6.7, 0, -38.9); solid(M.white, box(2, 0.04, 0.62, 0, 0.72, 0), at); solid(M.fabricTeal, box(1.94, 0.66, 0.03, 0, 0.05, 0.26), at); put(signs, signUV(new THREE.PlaneGeometry(1.9, 0.633).translate(0, 0.385, 0.2765), 'table'), at);
    for (const s of [-1, 1]) solid(M.steelDark, box(0.04, 0.72, 0.5, s * 0.94, 0, 0), at);
    solid(M.black, box(0.56, 0.36, 0.03, -0.5, 0.84, 0.05), at); solid(M.black, box(0.2, 0.09, 0.16, -0.5, 0.76, 0.05), at); put(signs, signUV(new THREE.PlaneGeometry(0.52, 0.32).rotateY(Math.PI).translate(-0.5, 1.02, 0.034), 'monitor'), at);
    const lean = new THREE.Matrix4().makeRotationX(-0.22).setPosition(1.42, 0.03, 0.2).premultiply(at); solid(M.black, new THREE.BoxGeometry(0.62, 0.44, 0.05).translate(0, 0.3, 0), lean); put(signs, signUV(new THREE.PlaneGeometry(0.56, 0.36).translate(0, 0.3, 0.027), 'sub'), lean); put(M.steelPainted, rod(V3(0, -0.02, 0), V3(0, 0.1, 0), 0.02), lean);
    for (const x of [-0.5, 0.45]) { seats.push(placed(6.7 + x, 0, -39.5)); solid(M.steelDark, box(0.36, 0.34, 0.36, x, 0, -0.62), at); }
    colliders.wall(5.7, -38.6, 7.7, -38.6, 0, 0.9); colliders.wall(5.7, -39.2, 7.7, -39.2, 0, 0.9); colliders.wall(5.7, -39.2, 5.7, -38.6, 0, 0.9); colliders.wall(7.7, -39.2, 7.7, -38.6, 0, 0.9); }

  // ---- cameras: head on a pedestal, long lens; two beside each goal, two on the touch line
  const camera = (x, z, yaw) => { const at = placed(x, 0, z, yaw), b = (m, w, h, d, px, py, pz) => solid(m, box(w, h, d, px, py, pz), at);
    for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5; put(M.steelDark, rod(V3(0, 0.78, 0), V3(Math.sin(a) * 0.5, 0.06, Math.cos(a) * 0.5), 0.024), at); put(M.black, new THREE.CylinderGeometry(0.06, 0.06, 0.05, 12).rotateZ(Math.PI / 2).translate(Math.sin(a) * 0.5, 0.06, Math.cos(a) * 0.5), at); }
    put(M.steelPainted, new THREE.CylinderGeometry(0.05, 0.06, 0.62, 14).translate(0, 0.95, 0), at); b(M.black, 0.2, 0.14, 0.24, 0, 1.24, 0); b(M.steelDark, 0.2, 0.27, 0.42, 0, 1.38, -0.12); b(M.black, 0.22, 0.24, 0.52, 0, 1.4, 0.34);
    put(M.black, new THREE.CylinderGeometry(0.15, 0.12, 0.16, 20, 1, true).rotateX(Math.PI / 2).translate(0, 1.52, 0.66), at); put(M.glassDark, new THREE.SphereGeometry(0.2, 18, 8, 0, 6.3, 0, 0.64).rotateX(Math.PI / 2).translate(0, 1.52, 0.44), at);
    b(M.black, 0.24, 0.16, 0.14, 0, 1.68, -0.18); put(M.black, rod(V3(0.08, 1.4, -0.3), V3(0.24, 1.18, -0.78), 0.014), at); put(M.fabricAmber, rod(V3(0.2, 1.235, -0.66), V3(0.245, 1.173, -0.795), 0.02), at); b(M.fabricAmber, 0.03, 0.02, 0.05, 0, 1.655, 0.02);
    b(M.fabricTeal, 0.36, 0.05, 0.36, 0.15, 0.6, -0.95); put(M.steelDark, rod(V3(0.15, 0, -0.95), V3(0.15, 0.6, -0.95), 0.03), at); put(M.black, new THREE.CylinderGeometry(0.2, 0.22, 0.03, 16).translate(0.15, 0.015, -0.95), at);
    colliders.block(x - 0.35, x + 0.35, 0, 1.5, z - 0.35, z + 0.35); };
  for (const s of [-1, 1]) { camera(s * 58.7, 9.5, -s * Math.PI / 2 + s * 0.12); camera(s * 58.7, -9.5, -s * Math.PI / 2 - s * 0.12); camera(s * 33, -39.9, -s * 0.2); }

  // ---- sprinklers at the edge of the grass, lids of the pop-up ones within
  for (const sx of [-1, 1]) for (const [x, z] of [[17, 36.2], [40, 36.2], [17, -36.2], [40, -36.2], [54.7, 17], [54.7, -17]]) { const at = placed(sx * x, 0, z, Math.atan2(-sx * x, -z)); put(M.steelDark, new THREE.CylinderGeometry(0.05, 0.06, 0.16, 12).translate(0, 0.08, 0), at); put(M.black, new THREE.CylinderGeometry(0.035, 0.035, 0.07, 10).translate(0, 0.19, 0), at); put(M.fabricAmber, rod(V3(0, 0.2, 0), V3(0, 0.23, 0.1), 0.011, 6), at); }
  for (const x of [-35, -12, 12, 35]) for (const z of [-17, 17]) put(M.black, new THREE.CylinderGeometry(0.05, 0.075, 0.012, 14).translate(x, 0.005, z), null);

  // ---- grow lights for the turf, folded and parked behind the boards, one at each end
  for (const s of [-1, 1]) { const at = placed(s * 59.15, 0, s * 21, Math.PI / 2), L = 9;
    for (const x of [-L / 2 + 0.4, 0, L / 2 - 0.4]) { for (const z of [-0.45, 0.45]) { put(M.black, new THREE.CylinderGeometry(0.16, 0.16, 0.1, 16).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).translate(x, 0.16, z), at); solid(M.steelPainted, box(0.05, 1.1, 0.05, x, 0.2, z), at); } solid(M.steelPainted, box(0.05, 0.05, 0.95, x, 0.3, 0), at); solid(M.steelPainted, box(0.05, 0.05, 0.95, x, 1.28, 0), at); }
    for (const z of [-0.45, 0.45]) for (const y of [0.62, 1.1]) { solid(M.steelPainted, box(L, 0.05, 0.05, 0, y, z), at); }
    for (let i = 0; i < 12; i++) for (const y of [0.68, 1.16]) { const x = -L / 2 + 0.55 + i * (L - 1.1) / 11; put(M.steelPainted, new THREE.CylinderGeometry(0.07, 0.2, 0.17, 14, 1, true).translate(x, y, 0), at); put(M.white, new THREE.CylinderGeometry(0.035, 0.045, 0.2, 8).translate(x, y - 0.03, 0), at); solid(M.steelDark, box(0.1, 0.09, 0.8, x, y + 0.07, 0), at); }
    const x0 = Math.min(s * 58.55, s * 59.75), x1 = Math.max(s * 58.55, s * 59.75), zc = s * 21; colliders.wall(x0, zc - L / 2, x1, zc - L / 2, 0, 1.4); colliders.wall(x0, zc + L / 2, x1, zc + L / 2, 0, 1.4); colliders.wall(x0, zc - L / 2, x0, zc + L / 2, 0, 1.4); colliders.wall(x1, zc - L / 2, x1, zc + L / 2, 0, 1.4); }

  // ---- video screens under the roof behind the goals: above every line of sight from the last row, below the underside of the roof
  const SW = 22, SH = 8.25, SX = 67.5, SY = 49.2, lean = 0.14, faces = [];
  for (const s of [-1, 1]) {
    const at = new THREE.Matrix4().makeTranslation(s * SX, SY, 0).multiply(new THREE.Matrix4().makeRotationY(-s * Math.PI / 2)).multiply(new THREE.Matrix4().makeRotationX(lean));
    faces.push({ geometry: new THREE.PlaneGeometry(SW, SH).translate(0, 0, 0.02), matrix: at }); solid(M.steelDark, new THREE.BoxGeometry(SW + 0.5, SH + 0.5, 0.7).translate(0, 0, -0.36), at);
    for (const y of [-1, 1]) solid(M.bronze, new THREE.BoxGeometry(SW + 0.6, 0.16, 0.9).translate(0, y * (SH / 2 + 0.3), -0.3), at);
    for (let i = -4; i <= 4; i++) solid(M.steelPainted, new THREE.BoxGeometry(0.12, SH, 0.12).translate(i * 2.6, 0, -1.2), at); for (const y of [-3.4, 0, 3.4]) solid(M.steelPainted, new THREE.BoxGeometry(SW, 0.12, 0.12).translate(0, y, -1.2), at);
    solid(M.steelDark, new THREE.BoxGeometry(SW, 0.06, 0.8).translate(0, -3.9, -1.15), at);
    const len = ringLength(SX - FRONT.hx), t0 = (FRONT.hx - FRONT.r + Math.PI * (FRONT.r + SX - FRONT.hx) / 2 + FRONT.hz - FRONT.r) / len;
    for (const x of [-9.5, -3.2, 3.2, 9.5]) for (const z of [-0.2, -1.2]) { const p = V3(x, SH / 2 + 0.3, z).applyMatrix4(at), t = t0 + s * p.z / len + (s < 0 ? 0.5 : 0); put(M.steelDark, rod(p, V3(p.x, roofHeight(t, Math.abs(p.x) - FRONT.hx) - ROOF.thickness + 1.2, p.z), 0.05, 6)); }
  }
  const cw = low ? 512 : 1024, ch = low ? 192 : 384, canvas = document.createElement('canvas'); canvas.width = cw; canvas.height = ch; const pen = canvas.getContext('2d'), screenMap = new THREE.CanvasTexture(canvas); screenMap.colorSpace = THREE.SRGBColorSpace; screenMap.anisotropy = 4;
  const screenMat = new THREE.MeshBasicMaterial({ map: screenMap }); screenMat.name = 'screen'; const [screens] = mergeStatic(faces.map(f => ({ ...f, material: screenMat })), { receive: false }); screens.name = 'screens'; group.add(screens);

  // ---- put together. Only what throws a shadow worth its price goes into the shadow pass.
  const caster = new Set([M.white, M.steelDark, M.steelPainted, M.fabricTeal]);
  for (const cast of [true, false]) for (const m of mergeStatic(parts.filter(p => caster.has(p.material) === cast), { cast })) { m.name = 'pitch:' + m.material.name; if (m.material === M.lampCool) m.receiveShadow = false; group.add(m); }
  for (const m of mergeStatic(glass, { receive: false })) { m.name = 'pitch:glass'; m.renderOrder = 3; group.add(m); }
  const pad = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, normalMap: M.leather.normalMap, normalScale: new THREE.Vector2(0.22, 0.22) }); pad.name = 'seatPad';
  const bench = new THREE.InstancedMesh(padSeat(), pad, seats.length); seats.forEach((m, i) => bench.setMatrixAt(i, m)); bench.name = 'seats'; bench.receiveShadow = true; bench.computeBoundingSphere(); group.add(bench);
  colliders.floor(Array.from({ length: 80 }, (_, i) => { const q = ring(0, i / 80); return [q.x, q.z]; }), 0);

  // ---- every frame
  const NEWS = ['云脊竞技场欢迎您', '晨光能源 · 点亮今晚', '北坡咖啡 · 主环廊 12 号门', '远帆航运 · 祝比赛精彩', '请勿进入比赛场地 …… 今天例外']; let shown = '';
  function scoreboard(st) {
    const t = Math.max(0, Math.floor(st.time)), run = Math.min(t, 5400), goal = st.goalAt !== undefined && st.time - st.goalAt < 6, blink = goal && Math.floor(st.time * 3) % 2 === 0, score = st.score || [0, 0];
    const s = { score, goal, blink, half: run < 2700 ? '上半场' : run < 5400 ? '下半场' : '全场结束', clock: `${String(Math.floor(run / 60)).padStart(2, '0')}:${String(run % 60).padStart(2, '0')}`, news: NEWS[Math.floor(t / 9) % NEWS.length] }, key = JSON.stringify(s);
    if (key !== shown) { shown = key; drawScore(pen, cw, ch, s); screenMap.needsUpdate = true; }
  }
  const look = { day: [1.15, 0, 1.05], dusk: [0.95, 0.25, 0.85], night: [0.8, 0.5, 0.72] };
  function update(dt, st = state) {
    uTime.value = st.time % 7000; const [gain, glow, screen] = look[st.mode] || look.day; uGain.value = gain; shared.uGlow.value.setRGB(glow * 0.9, glow, glow * 1.05); screenMat.color.setScalar(screen);
    const h = st.netHit, age = h ? st.time - h.time : 9; if (h && age >= 0 && age < 2) { uHit.value.set(h.x, h.y, h.z, Math.min(0.5, h.speed * 0.024) * Math.exp(-3 * age) * Math.cos(10 * age)); uHitDir.value.set(h.axis === 0 ? Math.sign(h.x) : 0, h.axis === 1 ? 1 : 0, h.axis === 2 ? Math.sign(h.z) : 0); } else uHit.value.w = 0;
    scoreboard(st);
  }
  update(0, state);
  return { group, update };
}
