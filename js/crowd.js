// Spectators: one figure model with two poses (seated, standing) that its shader mixes, so that people can rise when a wave
// comes round. Three levels: a modelled figure near the visitor, a light one further off, a flat figure that turns to the
// camera for the rest. Who comes first is fixed per seat (seatField().rank), so state.crowd only moves a threshold.
import * as THREE from '../vendor/three/three.module.js';
import * as plan from './plan.js';
import { rng } from './util.js';
import { seatField, daylight, patch, NearSet, follower, PLACE, REACH } from './bowl.js';

const NEAR = 3.5, MID = 14, FLAT = 28, SECTORS = 12;
const WAVE = { every: 160, lap: 26, from: 0.45 };                       // seconds between waves, for one lap; least share of crowd

// Colours: 0-15 clothes, 16-19 skin, 20-23 hair, 24-25 shoes, 26-27 visitors
const PALETTE = [0x12616f, 0x1b7c86, 0x0d3d49, 0xe09f3e, 0xf0bb62, 0x23282e, 0x6b7075, 0xb9bcbc, 0xe9e7e0, 0xb8a07c, 0x121416, 0x59604a, 0x7d5a48, 0x35506e, 0x25344a, 0x8a7b60,
  0xe7bd9d, 0xcf9a74, 0x9c6a48, 0x5e3d2a, 0x1b1512, 0x3d2817, 0x7a5633, 0x9a9792, 0x17181a, 0xd8d6cf, 0xf0ece0, 0x5a6672];
const HOME = [0, 0, 0, 1, 1, 2, 2, 3, 3, 4], PLAIN = [5, 5, 6, 7, 8, 9, 10, 10, 11, 12, 13, 14], TROUSERS = [13, 13, 14, 14, 5, 10, 6, 15], AWAY = [26, 26, 26, 27, 27];

// ---------------------------------------------------------------- the figure
// Limbs are swept through rings [x, y, z, rx, rz], given for both poses. Parts: 0 top, 1 trousers, 2 skin, 3 hair, 4 shoes, 5 scarf.
const mirror = list => list.map(([x, ...r]) => [-x, ...r]);
const PARTS = (() => {
  const torso = [1, 0, 0, [[0, 0.46, -0.02, 0.15, 0.11], [0, 0.57, -0.02, 0.172, 0.13], [0, 0.72, -0.035, 0.158, 0.12], [0, 0.9, -0.055, 0.19, 0.125], [0, 1.0, -0.065, 0.185, 0.1], [0, 1.06, -0.065, 0.09, 0.07]],
    [[0, 0.84, 0.12, 0.15, 0.11], [0, 0.95, 0.12, 0.165, 0.12], [0, 1.1, 0.12, 0.155, 0.112], [0, 1.28, 0.115, 0.19, 0.122], [0, 1.39, 0.105, 0.185, 0.1], [0, 1.455, 0.1, 0.09, 0.07]]];
  const ball = (y, z, rx, ry, rz, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => { const a = (a0 + (a1 - a0) * i / n) * Math.PI; return [0, y + ry * Math.sin(a), z, Math.max(0.002, rx * Math.cos(a)), Math.max(0.002, rz * Math.cos(a))]; });
  const skull = (dy, dz, rx, ry, rz, a0, a1) => n => [[1.215, -0.035], [1.615, 0.125]].map(([y, z]) => ball(y + dy, z + dz, rx, ry, rz, a0, a1, n));
  const head = skull(0, 0, 0.075, 0.116, 0.095, -0.4, 0.3), hair = skull(0.002, -0.022, 0.081, 0.122, 0.102, 0.02, 0.5);
  const thigh = [[[0.082, 0.52, -0.03, 0.09, 0.085], [0.1, 0.53, 0.2, 0.08, 0.075], [0.115, 0.525, 0.39, 0.058, 0.06]], [[0.085, 0.92, 0.12, 0.09, 0.095], [0.095, 0.7, 0.13, 0.08, 0.085], [0.1, 0.5, 0.145, 0.056, 0.06]]];
  const shin = [[[0.115, 0.56, 0.385, 0.05, 0.05], [0.115, 0.36, 0.4, 0.055, 0.06], [0.115, 0.07, 0.36, 0.04, 0.045]], [[0.1, 0.53, 0.145, 0.054, 0.056], [0.1, 0.36, 0.13, 0.055, 0.06], [0.1, 0.07, 0.11, 0.04, 0.045]]];
  const shoe = [[[0.115, 0.05, 0.3, 0.035, 0.035], [0.118, 0.055, 0.37, 0.046, 0.05], [0.125, 0.035, 0.5, 0.044, 0.028], [0.127, 0.03, 0.54, 0.02, 0.014]], [[0.1, 0.05, 0.05, 0.035, 0.035], [0.103, 0.055, 0.12, 0.046, 0.05], [0.118, 0.035, 0.25, 0.044, 0.028], [0.121, 0.03, 0.29, 0.02, 0.014]]];
  const arm = [[[0.19, 1.02, -0.065, 0.04, 0.045], [0.222, 0.95, -0.055, 0.054, 0.056], [0.25, 0.72, 0.03, 0.046, 0.046], [0.13, 0.63, 0.235, 0.034, 0.034]], [[0.19, 1.41, 0.105, 0.04, 0.045], [0.222, 1.34, 0.105, 0.054, 0.056], [0.255, 1.1, 0.11, 0.046, 0.046], [0.25, 0.87, 0.18, 0.034, 0.034]]];
  const hand = [[[0.135, 0.635, 0.225, 0.028, 0.026], [0.115, 0.618, 0.28, 0.04, 0.026], [0.1, 0.606, 0.34, 0.022, 0.014]], [[0.25, 0.88, 0.178, 0.028, 0.026], [0.248, 0.82, 0.198, 0.024, 0.042], [0.245, 0.755, 0.215, 0.012, 0.024]]];
  const neck = [[[0, 1.03, -0.062, 0.058, 0.056], [0, 1.13, -0.048, 0.05, 0.054]], [[0, 1.43, 0.1, 0.058, 0.056], [0, 1.53, 0.112, 0.05, 0.054]]];
  const scarf = [[[0, 1.015, -0.06, 0.09, 0.085], [0, 1.045, -0.058, 0.108, 0.1], [0, 1.085, -0.052, 0.092, 0.088], [0, 1.1, -0.05, 0.055, 0.058]], [[0, 1.415, 0.1, 0.09, 0.085], [0, 1.445, 0.1, 0.108, 0.1], [0, 1.485, 0.106, 0.092, 0.088], [0, 1.5, 0.108, 0.055, 0.058]]];
  return { torso, head, hair, thigh, shin, shoe, arm, hand, neck, scarf };
})();

function figure(fine) {
  const out = { p: [], n: [], q: [], m: [], f: [], i: [] }, unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
  /** Sweep one limb; both poses share the topology. arm: -1 / 1 for the arms, head: 1 for what turns with the head. */
  const sweep = (part, seated, standing, sides, { arm = 0, head = 0, tilt = 0, shade = [1, 1] } = {}) => {
    const rings = [seated, standing].map(list => list.map(([x, y, z, rx, rz], k) => { const a = list[Math.max(0, k - 1)], b = list[Math.min(list.length - 1, k + 1)], t = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), d = t[0], u = unit([1 - d * t[0], -d * t[1], -d * t[2]]), w = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]];
      return Array.from({ length: sides + 1 }, (_, s) => { const g = (s + 0.5) / sides * 2 * Math.PI, c = Math.cos(g), e = Math.sin(g); return [[x + u[0] * c * rx + w[0] * e * rz, y + u[1] * c * rx + w[1] * e * rz + tilt * (u[2] * c * rx + w[2] * e * rz) * (1 - k / (list.length - 1)), z + u[2] * c * rx + w[2] * e * rz], unit([u[0] * c / rx + w[0] * e / rz, u[1] * c / rx + w[1] * e / rz, u[2] * c / rx + w[2] * e / rz])]; }); }));
    const base = out.p.length / 3, n = seated.length, W = sides + 1;
    for (let k = 0; k < n; k++) for (let s = 0; s < W; s++) { const f = k / (n - 1); out.p.push(...rings[0][k][s][0]); out.n.push(...rings[0][k][s][1]); out.q.push(...rings[1][k][s][0]); out.m.push(...rings[1][k][s][1]); out.f.push(part, arm, head, shade[0] + (shade[1] - shade[0]) * f); }
    for (let k = 0; k < n - 1; k++) for (let s = 0; s < sides; s++) { const a = base + k * W + s, b = a + 1, c = b + W, d = a + W; out.i.push(a, b, c, a, c, d); }
  };
  const both = (part, pair, sides, o = {}) => { for (const s of [1, -1]) sweep(part, s > 0 ? pair[0] : mirror(pair[0]), s > 0 ? pair[1] : mirror(pair[1]), sides, { ...o, arm: o.arm ? s : 0 }); };
  const P = PARTS, pick = (pair, ids) => pair.map(l => ids.map(i => l[i])), T = [P.torso[3], P.torso[4]];
  if (fine) {
    sweep(0, T[0], T[1], 8, { shade: [0.7, 1.05] }); sweep(2, ...P.neck, 6, { shade: [0.7, 0.8] }); sweep(2, ...P.head(5), 8, { head: 1, shade: [0.85, 1] }); sweep(3, ...P.hair(3), 8, { head: 1, tilt: 0.55 }); sweep(5, ...P.scarf, 8);
    both(1, P.thigh, 6, { shade: [0.75, 1] }); both(1, P.shin, 5, { shade: [0.85, 0.6] }); both(4, P.shoe, 5); both(0, P.arm, 6, { arm: 1, shade: [1, 0.95] }); both(2, P.hand, 4, { arm: 1 });
  } else {
    sweep(0, ...pick(T, [1, 3, 5]), 6, { shade: [0.7, 1.05] }); sweep(2, ...P.head(2), 5, { head: 1, shade: [0.8, 1] }); sweep(3, ...P.hair(2), 5, { head: 1, tilt: 0.55 });
    both(1, pick(P.thigh, [0, 2]), 3, { shade: [0.75, 1] }); both(1, pick(P.shin, [0, 2]), 3, { shade: [0.85, 0.55] }); both(0, pick(P.arm, [0, 2, 3]), 3, { arm: 1 });
  }
  if (fine) {                                                          // a face: brows with eyes, nose, mouth, ears
    const dot = (part, pts, n, shade) => { const k = out.p.length / 3; for (const [x, y, z] of pts) { out.p.push(x, 1.215 + y, -0.035 + z); out.q.push(x, 1.615 + y, 0.125 + z); out.n.push(...n); out.m.push(...n); out.f.push(part, 0, 1, shade); } for (let j = 1; j < pts.length - 1; j++) out.i.push(k, k + j, k + j + 1); };
    for (const s of [-1, 1]) { const c = 0.031 * s, q = (x0, x1, y0, y1, z0, z1) => { const l = [[c + x0, y0, z0], [c + x1, y0, z0], [c + x1, y1, z1], [c + x0, y1, z1]]; return l; };
      dot(2, q(-0.017, 0.017, 0.002, 0.03, 0.0915, 0.09), [0, -0.3, 0.95], 0.78); dot(3, q(-0.0065, 0.0065, 0.009, 0.019, 0.0935, 0.0925), [0, 0, 1], 0.5); dot(3, q(-0.018, 0.018, 0.03, 0.037, 0.0925, 0.0905), [0, 0.2, 1], 0.9);
      const e = 0.077 * s, ear = [[e, -0.03, -0.012], [e + 0.012 * s, -0.012, -0.026], [e + 0.014 * s, 0.022, -0.026], [e, 0.024, -0.006]]; dot(2, ear, [s * 0.8, 0, 0.6], 0.85); dot(2, ear.slice().reverse(), [s * 0.4, 0, -0.9], 0.7);
      dot(2, s > 0 ? [[0, 0.014, 0.096], [0.014, -0.03, 0.09], [0, -0.028, 0.119]] : [[0, 0.014, 0.096], [0, -0.028, 0.119], [-0.014, -0.03, 0.09]], [0.6 * s, 0.1, 0.8], 1); }
    dot(2, [[-0.014, -0.031, 0.09], [0.014, -0.031, 0.09], [0, -0.027, 0.119]].reverse(), [0, -1, 0.2], 0.6); dot(2, [[-0.021, -0.062, 0.0845], [0.021, -0.062, 0.0845], [0.021, -0.053, 0.0865], [-0.021, -0.053, 0.0865]], [0, 0, 1], 0.5);
  }
  const g = new THREE.BufferGeometry(); for (const [k, a, s] of [['position', out.p, 3], ['normal', out.n, 3], ['aStand', out.q, 3], ['aStandN', out.m, 3], ['aF', out.f, 4]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, s)); g.setIndex(out.i); return g;
}
/** Outline of a person as flat pieces: legs, body, head. x across, y up; aStand has the outline of the standing pose. */
function flatFigure(simple) {
  const p = [], q = [], f = [], i = [], piece = (part, a, b, shade) => { const k = p.length / 3; a.forEach(([x, y], j) => { p.push(x, y, 0); q.push(b[j][0], b[j][1], 0); f.push(part, 0, 0, shade[Math.min(j, shade.length - 1)]); }); for (let j = 1; j < a.length - 1; j++) i.push(k, k + j, k + j + 1); };
  const disc = (y, n) => Array.from({ length: n }, (_, k) => { const a = (k + (n > 4 ? 0.5 : 0)) / n * 2 * Math.PI - Math.PI / 2; return [0.088 * Math.cos(a), y + 0.125 * Math.sin(a)]; });
  if (simple) piece(0, [[-0.23, 0.4], [0.23, 0.4], [0.155, 1.09], [-0.155, 1.09]], [[-0.2, 0.6], [0.2, 0.6], [0.17, 1.48], [-0.17, 1.48]], [0.6, 0.6, 1.05, 1.05]);          // the row in front hides the legs
  else { piece(1, [[-0.15, 0.12], [0.15, 0.12], [0.19, 0.58], [-0.19, 0.58]], [[-0.13, 0.04], [0.13, 0.04], [0.17, 0.92], [-0.17, 0.92]], [0.5, 0.5, 0.95, 0.95]);
    piece(0, [[-0.2, 0.52], [0.2, 0.52], [0.25, 0.95], [0, 1.13], [-0.25, 0.95]], [[-0.18, 0.86], [0.18, 0.86], [0.255, 1.35], [0, 1.53], [-0.255, 1.35]], [0.75, 0.75, 1, 1.08, 1]); }
  const n = simple ? 4 : 6, hair = simple ? [2] : [3, 4], k0 = p.length / 3; piece(2, disc(1.215, n), disc(1.615, n), [0.85, 0.9, 1]); for (const h of hair) f[(k0 + h - (simple ? 0 : 1)) * 4] = 3;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((v, k) => k % 3 === 2 ? 1 : 0), 3)); g.setAttribute('aStand', new THREE.Float32BufferAttribute(q, 3)); g.setAttribute('aF', new THREE.Float32BufferAttribute(f, 4)); g.setIndex(i); return g;
}

// ---------------------------------------------------------------- shaders
// iA place and yaw; iB top (+ daylight as fraction), trousers, skin, hair; iC scarf (-1 = none), phase 0..1, size, standing 0 / 1
const COMMON = `attribute vec4 iA, iB, iC, aF; attribute vec3 aStand; uniform vec3 uPal[${PALETTE.length}]; uniform float uT; uniform vec2 uWave;`;
const DRESS = `float part = aF.x + .5, idx = part < 1. ? floor(iB.x) : part < 2. ? iB.y : part < 3. ? iB.z : part < 4. ? iB.w : part < 5. ? 24. + step(.5, fract(iC.y * 13.)) : iC.x < 0. ? floor(iB.x) : iC.x;
  vColor.rgb = uPal[int(idx + .5)] * aF.w * fract(iB.x) / .95;
  float way = abs(fract(atan(iA.z, iA.x) / 6.28318 - uWave.x + .5) - .5), up = uWave.y * (1. - smoothstep(.012, .04, way)) * step(iC.y, .9), stand = max(iC.w, up);`;
const SIZE = 'P.xz *= iC.z; P.y = mix(.48 + (P.y - .48) * iC.z, P.y * iC.z, stand);';
const BODY = { vp: COMMON + 'attribute vec3 aStandN;', v: `${DRESS}
  P = mix(position, aStand, stand); N = normalize(mix(normal, aStandN, stand));
  float w = iC.y * 6.28318;
  if (aF.y != 0.) { float cheer = smoothstep(.9, 1., sin(uT * .11 + w * 5.)) * (.55 + .25 * sin(uT * 9. + w)) * step(.5, iC.w), a = 2.7 * max(up, cheer), ca = cos(a), sa = sin(a); vec2 piv = mix(vec2(.98, -.06), vec2(1.38, .105), stand); P.yz -= piv; P.yz = vec2(ca * P.y + sa * P.z, ca * P.z - sa * P.y) + piv; N.yz = vec2(ca * N.y + sa * N.z, ca * N.z - sa * N.y); P.x += aF.y * .12 * sin(a) * max(0., P.y - piv.x); }
  if (aF.z > .5) { float a = .7 * sin(w * 3.) + .35 * sin(uT * .31 + w * 2.), ca = cos(a), sa = sin(a), z0 = mix(-.045, .115, stand); P.z -= z0; P.xz = vec2(ca * P.x + sa * P.z, ca * P.z - sa * P.x); P.z += z0; N.xz = vec2(ca * N.x + sa * N.z, ca * N.z - sa * N.x); }
  float h = max(0., P.y - mix(.5, .1, stand)); P.x += h * (.02 * sin(uT * (.5 + .5 * iC.y) + w) + .05 * sin(w * 7.)); P.z += h * .035 * sin(uT * .43 + w * 4.) ;
  ${SIZE} ${PLACE}` };
const FLATTENED = { vp: COMMON + 'uniform vec3 uP; uniform float uMid;', v: `${DRESS}
  P = mix(position, aStand, stand); ${SIZE} P.xy *= vec2(1. + .3 * up, 1. + .22 * up); vColor.rgb *= 1. + .5 * up; P.x += .012 * sin(uT * .8 + iC.y * 40.) * P.y;
  vec2 eye = normalize(cameraPosition.xz - iA.xz), side = vec2(eye.y, -eye.x), ahead = vec2(sin(iA.w), cos(iA.w)); float s = P.x;
  P = vec3(iA.xz + side * s + ahead * mix(.1, .16, stand), iA.y + P.y).xzy; N = normalize(vec3(eye * .75 + side * s * 3.2, .62).xzy);
  if (distance(iA.xyz, uP) < uMid) P = vec3(0., -60., 0.);` };

// ---------------------------------------------------------------- builder
export function buildCrowd(ctx) {
  const { M, state } = ctx, group = new THREE.Group(); group.name = 'crowd';
  const S = seatField(), n = S.n, r = rng(90210), iB = new Float32Array(n * 4), iC = new Float32Array(n * 4), pick = a => a[Math.floor(r() * a.length)], [cx, cz] = [plan.FRONT.hx - plan.FRONT.r, plan.FRONT.hz - plan.FRONT.r];
  for (let k = 0; k < n; k++) {
    const x = S.pos[k * 4], z = S.pos[k * 4 + 2], away = S.tier[k] === 2 && x < -cx && z > cz, end = S.tier[k] === 0 && x > cx, home = r() < (end ? 0.82 : 0.5), look = r(), light = 0.95 * daylight(S.tier[k], S.row[k]);
    iB[k * 4] = (away ? (r() < 0.75 ? pick(AWAY) : pick(PLAIN)) : home ? pick(HOME) : pick(PLAIN)) + Math.min(0.96, light); iB[k * 4 + 1] = pick(TROUSERS); iB[k * 4 + 2] = 16 + (look < 0.5 ? 0 : look < 0.8 ? 1 : look < 0.93 ? 2 : 3); iB[k * 4 + 3] = 20 + (look > 0.8 ? 0 : Math.floor(r() * r() * 4));
    iC[k * 4] = r() < (end ? 0.7 : 0.33) ? (away ? 26 : r() < 0.5 ? 3 : 1) : -1; iC[k * 4 + 1] = r(); iC[k * 4 + 2] = 0.9 + 0.15 * r(); iC[k * 4 + 3] = S.stands[k];
  }
  const uniforms = { uPal: { value: PALETTE.map(h => new THREE.Color(h)) }, uT: { value: 0 }, uWave: { value: new THREE.Vector2(0, 0) }, uP: { value: new THREE.Vector3(1e6, 0, 0) }, uMid: { value: MID * (REACH[ctx.quality] || 1) } };
  const cloth = (key, spec) => patch(Object.assign(M.fabricTeal.clone(), { color: new THREE.Color(0xffffff), vertexColors: true, roughness: 0.92, name: key }), key, { ...spec, uniforms }), bodyM = cloth('crowd-body', BODY), flatM = cloth('crowd-flat', FLATTENED); flatM.side = THREE.DoubleSide;
  const data = { iA: [4, S.pos], iB: [4, iB], iC: [4, iC] }, keep = k => S.rank[k] < share; let share = state.crowd;
  const near = [new NearSet(group, figure(true), bodyM, data, { r1: NEAR, cap: 420, keep }), new NearSet(group, figure(false), bodyM, data, { r0: NEAR, r1: uniforms.uMid.value, wedges: 8, cap: 1400, keep })];

  // the far crowd: one set per sector and tier, ordered by rank, so that a smaller share is a shorter list
  const lists = Array.from({ length: SECTORS * 3 }, () => []), far = [], geo = [flatFigure(false), flatFigure(true)]; for (let k = 0; k < n; k++) lists[Math.floor(S.t[k] * SECTORS) % SECTORS + SECTORS * S.tier[k]].push(k);
  for (const ids of lists) { ids.sort((a, b) => S.rank[a] - S.rank[b]); const box = new THREE.Box3(), v = new THREE.Vector3(), attrs = {}; for (const [name, [s, src]] of Object.entries(data)) { const a = new Float32Array(ids.length * s); ids.forEach((k, j) => { for (let c = 0; c < s; c++) a[j * s + c] = src[k * s + c]; }); attrs[name] = new THREE.InstancedBufferAttribute(a, s); }
    for (const k of ids) box.expandByPoint(v.fromArray(S.pos, k * 4)); box.max.y += 1.8; const sphere = box.getBoundingSphere(new THREE.Sphere());
    const meshes = geo.map(g0 => { const g = new THREE.InstancedBufferGeometry(); g.index = g0.index; for (const k in g0.attributes) g.setAttribute(k, g0.attributes[k]); for (const k in attrs) g.setAttribute(k, attrs[k]); g.boundingSphere = sphere; const m = new THREE.Mesh(g, flatM); m.receiveShadow = true; m.matrixAutoUpdate = false; group.add(m); return m; });
    far.push({ box, meshes, ranks: ids.map(k => S.rank[k]) }); }

  const fill = (x, y, z) => { for (const s of near) s.fill(x, y, z);
    for (const f of far) { let a = 0, b = f.ranks.length; while (a < b) { const m = (a + b) >> 1; if (f.ranks[m] < share) a = m + 1; else b = m; } const flat = f.box.distanceToPoint(uniforms.uP.value) > FLAT ? 1 : 0; f.meshes.forEach((m, k) => { m.geometry.instanceCount = a; m.visible = a > 0 && k === flat; }); } };
  const follow = follower(uniforms.uP, fill);
  const update = (dt, st) => { share = Math.max(0, Math.min(1, st.crowd)); group.visible = share > 0; if (!group.visible) return; uniforms.uT.value = st.time % 3600;
    const w = st.time % WAVE.every, run = WAVE.lap * 1.5; uniforms.uWave.value.set((w / WAVE.lap) % 1, share > WAVE.from && st.time > WAVE.every / 2 && w < run ? Math.min(1, w / 3, (run - w) / 3) : 0); follow(st.playerPos, Math.round(share * 200)); };
  update(0, state); return { group, update };
}
