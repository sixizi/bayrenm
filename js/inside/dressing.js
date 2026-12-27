// The dressing rooms. Home: lockers in a horseshoe under a ring of light, a treatment room, showers and ice baths behind.
import { Pen } from './kit.js';
import { SQUAD } from './signs.js';
import { rng } from '../util.js';
import { C, WARM, NEUTRAL, COOL, TAU, shirt, boots, bottle, towels, ball, treatment, screen, clock, doorFrame, drinkTrolley, stool, ridgeWall, flightCase, towelCart } from './props.js';

const DOOR = 1.6;
/** One place: seat, drawer, shelf, cupboard, plate, shirt. Back at z = 0, front at z = 0.56. */
function locker(p, S, no, name, w, r) {
  p.use('wood', 0xf2dcc4).cbox(w, 0.35, 0.46, 0, 0.03, 0.25, 0.006); p.use('wood', 0xffeeda).cbox(w - 0.06, 0.26, 0.02, 0, 0.06, 0.485, 0.005); p.use('bronze').cbox(0.16, 0.018, 0.02, 0, 0.27, 0.5, 0.004);
  p.use('paint', 0x18596a, 0.62).pillow(w - 0.02, 0.1, 0.5, 0, 0.38, 0.27, 0.04, 2);
  p.use('wood', 0xf2dcc4).cbox(w, 0.035, 0.44, 0, 1.76, 0.22, 0.005); p.cbox(w - 0.02, 0.46, 0.02, 0, 1.85, 0.4, 0.005); p.use('bronze').cbox(0.12, 0.014, 0.02, 0, 1.87, 0.415, 0.003);
  p.pic(S.plate(no, name), 0.44, 0.1, 0, 2.17, 0.412, { glow: 0.9 });
  p.use('steelDark').cbox(w - 0.1, 0.018, 0.03, 0, 1.742, 0.36, 0.004); p.lamp(0, 1.741, 0.36, { w: w - 0.14, d: 0.018, I: 0.75, col: WARM, emit: 3, reach: 2.6, shine: 0.25, dir: [0, -0.8, -0.6] });
  p.use('chrome').tube([[-w / 2, 1.62, 0.2], [w / 2, 1.62, 0.2]], 0.009, 6, false);
  p.at(0, 1.565, 0.2, 0, q => shirt(q, S.shirt(no, name)));
  const k = r(); p.use('paint', C.teal, 0.95).pillow(0.3, 0.035, 0.24, -0.16, 0.48, 0.25, 0.014, 1); p.use('paint', C.ivory, 0.95).pillow(0.2, 0.03, 0.12, -0.16, 0.515, 0.25, 0.012, 1);
  if (k > 0.25) p.at(w / 2 - 0.2, 0.0, 0.62, r() * 0.5 - 0.25, q => boots(q, k > 0.6 ? C.amber : 0xe9e5da)); if (k < 0.7) bottle(p, 0.26, 0.48, 0.14); if (k > 0.45) towels(p, 1, 0.2, 0.48, 0.28); if (k > 0.8) ball(p, -0.24, 1.795, 0.2, 0.11);
}
const FIN = (() => { const o = [[0, 0], [0.6, 0], [0.6, 0.44]]; for (let i = 1; i <= 7; i++) { const t = i / 7; o.push([0.6 - 0.15 * Math.sin(t * Math.PI) - 0.05 * t, 0.44 + 1.5 * t]); } o.push([0.55, 2.38], [0, 2.38]); return o; })();

export function buildHome(kit, S, plan) {
  const p = new Pen(kit), [x0, x1, z0, z1] = plan.ROOMS.home.box, H = plan.ROOMS.home.h, cx = (x0 + x1) / 2, cz = z1 - 4.9, R = 5.55, n = 11, step = 0.9 / R, a0 = Math.asin(0.95 / R), a1 = a0 + n * step, r = rng(7), zr = cz - R - 0.25, sx = Math.sin(a1) * R, sz = cz - Math.cos(a1) * R, soft = 2.78;
  p.ground(x0, x1, z0, z1);
  // --- the horseshoe
  for (const s of [-1, 1]) { const f = (a, b) => s > 0 ? [a, b] : [-b, -a];
    p.use('wood', 0xd8c0a6).arc(cx, cz, R, ...f(a0, a1), 0, soft, true, 0.3, true);
    for (let i = 0; i < n; i++) { const a = s * (a0 + (i + 0.5) * step), [no, name] = SQUAD[s < 0 ? n - 1 - i : n + i]; p.at(cx + Math.sin(a) * R, 0, cz - Math.cos(a) * R, -a, q => locker(q, S, no, name, 0.79, r)); }
    for (let i = 0; i <= n; i++) { const a = s * (a0 + i * step); p.at(cx + Math.sin(a) * R, 0, cz - Math.cos(a) * R, -a - Math.PI / 2, q => q.use('wood', 0xffffff).prism(FIN, 0.036, -0.018, true)); }
    for (let i = 0; i < 12; i++) { const a = s * (a0 + (a1 - a0) * i / 12), b = s * (a0 + (a1 - a0) * (i + 1) / 12); p.solidWall(cx + Math.sin(a) * (R - 0.58), cz - Math.cos(a) * (R - 0.58), cx + Math.sin(b) * (R - 0.58), cz - Math.cos(b) * (R - 0.58), 0, 2.4); }
    const e = s * a1; p.solidWall(cx + Math.sin(e) * R, cz - Math.cos(e) * R, cx + Math.sin(e) * (R - 0.6), cz - Math.cos(e) * (R - 0.6), 0, 2.4); const g = s * a0; p.solidWall(cx + Math.sin(g) * R, cz - Math.cos(g) * R, cx + Math.sin(g) * (R - 0.6), cz - Math.cos(g) * (R - 0.6), 0, 2.4);
  }
  // front part: straight walls beside the door
  p.use('plaster', 0xded8cb).wall(cx + sx, sz, cx + sx, z1, 0, soft, { seg: 0.4 }); p.use('plaster', 0xded8cb).wall(cx - sx, z1, cx - sx, sz, 0, soft, { seg: 0.4 });
  p.use('plaster', 0xe9e4d8).wall(cx + sx, z1, cx - sx, z1, 0, soft, { seg: 0.4, holes: [[sx - DOOR / 2, sx + DOOR / 2, 0, 2.3]] });
  p.use('wood', 0xe8d4bc); for (const s of [-1, 1]) { p.at(cx + s * (DOOR / 2 + 0.55), 0, z1, Math.PI, q => { for (let i = 0; i < 7; i++) q.cbox(0.05, soft, 0.05, -0.42 + i * 0.14, 0, 0.026, 0.006); }); }
  p.at(cx, 0, z1 + 0.15, 0, q => doorFrame(q, DOOR, 2.3, 0.3, { mat: 'bronze' })); p.at(cx, 0, z1, Math.PI, q => { const l = S.letters('同登一山', { px: 96, c: '#9a6a3a' }); q.pic(l, 0.24 * l.aspect, 0.24, 0, 2.54, 0.012, { decal: true }); });
  p.at(cx - 3.55, 0, z1, Math.PI, q => { screen(q, S.screen('plan'), 1.7, 0.956, 0, 1.55, 0); clock(q, 1.25, 2.2, 0); }); p.at(cx + 3.55, 0, z1, Math.PI, q => screen(q, S.screen('match'), 1.7, 0.956, 0, 1.55, 0));
  for (const s of [-1, 1]) p.at(cx + s * sx, 0, (sz + z1) / 2, -s * Math.PI / 2, q => { q.use('wood', 0xe8d4bc).cbox(1.6, 0.42, 0.42, 0, 0, 0.22, 0.01); q.use('paint', 0x18596a, 0.62).pillow(1.56, 0.08, 0.42, 0, 0.42, 0.23, 0.03, 2); q.solid(1.6, 0.44, 0.5, 0, 0.22); q.shade(1.6, 0.42, 0, 0.22, 0.5); s > 0 ? q.pic(S.tactics(), 1.92, 1.2, 0, 1.62, 0.03) : ridgeWall(q, 2.4, 1.0, 1.65, { u0: 4, disc: 0.5 }); if (s > 0) q.use('bronze').cbox(2.0, 1.28, 0.025, 0, 0.98, 0.013, 0.006); });
  // floor: carpet with the crest in a bronze ring
  p.use('carpet', 0xffffff).slab(cx - sx - 0.5, cx + sx + 0.5, cz - R, z1, 0, true, { seg: 0.25 }); p.use('bronze').disc(cx, cz, 1.62, 1.68, 0, TAU, 0.005, true, 0.3); p.use('carpet', 0xb9d0cf).disc(cx, cz, 0, 1.62, 0, TAU, 0.003, true, 0.3); p.mark(S.crest(), 2.3, 2.3, cx, cz, 0.007);
  // ceiling: a lower ring with a cove, a high disc with three ridge lines of light
  const RC = 4.25, hi = H - 0.02; p.use('plaster', 0xe6dfd2); for (const s of [0, 1]) p.disc(cx, cz, RC, R, s * Math.PI, (s + 1) * Math.PI, soft, false, 0.4); p.slab(cx - sx, cx + sx, cz, z1, soft + 0.001, false, { seg: 0.45, holes: [[cx - 3.6, cx + 3.6, cz, cz + 3]] });
  p.use('wood', 0xd8c0a6).arc(cx, cz, RC, 0, TAU, soft - 0.08, soft + 0.14, true, 0.35); p.use('plaster', 0xf4eee2).arc(cx, cz, RC + 0.3, 0, TAU, soft + 0.14, hi, true, 0.4); p.disc(cx, cz, 0, RC + 0.3, 0, TAU, hi, false, 0.42); p.use('glow', 0xffdcae, 1, 2.6).disc(cx, cz, RC, RC + 0.29, 0, TAU, soft + 0.14, true, 0.4);
  for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; p.lamp(cx + Math.sin(a) * (RC + 0.1), soft + 0.16, cz - Math.cos(a) * (RC + 0.1), { w: 0.4, d: 0.4, I: 0.9, col: WARM, face: false, dir: [-Math.sin(a) * 0.3, 1, Math.cos(a) * 0.3], reach: 4, shine: 0 }); }
  const Z = [[-3.1, 0.7], [-1.9, -0.5], [-1.1, 0.2], [0.2, -1.5], [1.2, -0.1], [1.9, -0.7], [3.1, 0.7]]; for (const [k, o] of [[1, 0], [0.86, 0.75], [0.66, 1.45]]) for (let i = 0; i + 1 < Z.length; i++) { const a = [cx + Z[i][0] * k, cz + Z[i][1] * k + o], b = [cx + Z[i + 1][0] * k, cz + Z[i + 1][1] * k + o], l = Math.hypot(b[0] - a[0], b[1] - a[1]); p.at((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2, Math.atan2(a[1] - b[1], b[0] - a[0]), q => { q.use('steelDark').box(l + 0.05, 0.08, 0.09, 0, hi - 0.14, 0, { skip: '', seg: 3 }); q.lamp(0, hi - 0.141, 0, { w: l + 0.03, d: 0.055, I: 1.05 * l, col: NEUTRAL, emit: 3.4 }); }); }
  for (const s of [-1, 1]) for (let i = 0; i < n; i += 2) { const a = s * (a0 + (i + 0.5) * step); p.spot(cx + Math.sin(a) * 4.72, soft, cz - Math.cos(a) * 4.72, { I: 3.2, pow: 4 }); }
  for (const x of [-4, -2, 2, 4]) p.spot(cx + x, soft, z1 - 0.9, { I: 4.5 });
  // --- passage to the wet rooms
  const w2 = 0.95; p.use('wood', 0xd8c0a6).wall(cx + w2, zr - 0.02, cx + w2, cz - Math.cos(a0) * R, 0, 2.3).wall(cx - w2, cz - Math.cos(a0) * R, cx - w2, zr - 0.02, 0, 2.3); p.slab(cx - w2, cx + w2, zr, cz - R + 0.12, 2.3, false); p.use('wood', 0xe8d4bc).arc(cx, cz, R - 0.02, -a0, a0, 2.3, soft, true); p.use('steel').slab(cx - w2, cx + w2, zr, cz - R + 0.1, 0.006); p.lamp(cx, 2.298, zr + 0.2, { w: 1.5, d: 0.03, I: 1.6, col: WARM });
  p.at(cx, 0, cz - R + 0.03, 0, q => { const l = S.letters('康复 · 淋浴', { px: 60, c: '#f3efe4', weight: 500 }); q.pic(l, 0.16 * l.aspect, 0.16, 0, 2.52, 0.02, { decal: true }); });
  // --- treatment
  const xa = x0 + 4.5, xb = x1 - 4.5, hw = 3.0, zb = z0; p.use('floorPolished', 0xd5e6e4, 1.4).slab(xa, xb, zb, zr, 0, true); p.use('plaster', 0xece8dd).slab(x0, x1, zb, zr, hw, false, { seg: 0.45 });
  p.use('plaster', 0xe2ded2).wall(xb, zr, xa, zr, 0, hw, { seg: 0.4, holes: [[xb - cx - w2, xb - cx + w2, 0, 2.3]] }); p.use('tile', 0xdfe9e6).wall(xa, zb, xb, zb, 0, 1.2).use('plaster', 0xe2ded2).wall(xa, zb, xb, zb, 1.2, hw);
  for (const x of [cx - 2.9, cx, cx + 2.9]) p.at(x, 0, zb + 1.45, 0, q => treatment(q)); for (const x of [cx - 1.45, cx + 1.45]) p.at(x, 0, zb + 0.85, 0, q => { q.use('steelPainted').cbox(0.44, 0.85, 0.42, 0, 0.06, 0, 0.012); q.use('steel'); for (const y of [0.32, 0.58]) q.cbox(0.4, 0.006, 0.012, 0, y, 0.212, 0.002); towels(q, 3, 0, 0.91, 0); q.solid(0.46, 0.44, 0.95); q.shade(0.44, 0.42); });
  p.at(cx, 0, zb, 0, q => { q.use('wood', 0xffeeda); for (let i = 0; i < 6; i++) q.cbox(0.98, 0.7, 0.34, -2.5 + i, 1.75, 0.18, 0.008); q.use('bronze'); for (let i = 0; i < 6; i++) q.cbox(0.2, 0.014, 0.02, -2.5 + i, 1.8, 0.36, 0.003); q.use('steelDark').cbox(5.9, 0.02, 0.05, 0, 1.728, 0.28, 0.004); q.lamp(0, 1.727, 0.28, { w: 5.8, d: 0.025, I: 1.1, col: NEUTRAL, reach: 4 }); });
  for (const x of [cx - 3.2, cx, cx + 3.2]) p.lamp(x, hw - 0.01, zb + 2.3, { w: 1.2, d: 1.2, I: 8, col: NEUTRAL, emit: 1.9 });
  p.at(cx + 3.1, 0, zr, Math.PI, q => { q.use('chrome').cbox(1.5, 1.7, 0.01, 0, 0.5, 0.006, 0.003); q.use('bronze').cbox(1.56, 1.76, 0.006, 0, 0.47, 0.004, 0.002); }); p.at(cx - 3.1, 0, zr, Math.PI, q => q.at(0, 0, 0.32, 0, k => drinkTrolley(k)));
  // --- showers (low x) and ice baths (high x)
  for (const [xi, xo, s] of [[xa, x0, -1], [xb, x1, 1]]) { const lo = Math.min(xi, xo), hi2 = Math.max(xi, xo), gap = [zr - 1.65, zr - 0.35], t = 0.12;
    const back = [[zr - gap[1], zr - gap[0], 0, 2.2]], fwd = [[gap[0] - zb, gap[1] - zb, 0, 2.2]];
    p.use('plaster', 0xe2ded2); s > 0 ? p.wall(xi, zb, xi, zr, 0, hw, { holes: fwd }) : p.wall(xi, zr, xi, zb, 0, hw, { holes: back });
    p.use('tile', s < 0 ? 0xcfe2e0 : 0xb9cdd2); s > 0 ? p.wall(xi + t, zr, xi + t, zb, 0, hw, { holes: back }) : p.wall(xi - t, zb, xi - t, zr, 0, hw, { holes: fwd });
    p.at(xi + s * t / 2, 0, (gap[0] + gap[1]) / 2, Math.PI / 2, q => doorFrame(q, 1.3, 2.2, t, { mat: 'steelPainted', tint: 0x9aa3a6 }));
    const a = lo + (s > 0 ? t : 0), b = hi2 - (s < 0 ? t : 0); p.use('tile', s < 0 ? 0xcfe2e0 : 0xb9cdd2).wall(a, zb, b, zb, 0, hw).wall(b, zr, a, zr, 0, hw); s > 0 ? p.wall(xo, zb, xo, zr, 0, hw) : p.wall(xo, zr, xo, zb, 0, hw);
    p.use('tile', 0x8fa3a6, 0.9).slab(a, b, zb, zr, 0.0, true); for (const x of [a + 1.1, b - 1.1]) for (const z of [zb + 1.2, zr - 1.2]) p.spot(x, hw, z, { I: 6.5, col: NEUTRAL, pow: 2 });
    if (s < 0) { const head = (x, z, yaw) => p.at(x, 0, z, yaw, q => { q.use('chrome').tube([[0, 1.05, 0.03], [0, 2.12, 0.03], [0, 2.18, 0.1], [0, 2.18, 0.36]], 0.011, 6); q.cyl(0.02, 0.1, 0.03, 14, 0, 2.14, 0.36); q.cbox(0.07, 0.16, 0.05, 0, 1.02, 0.03, 0.01); q.cbox(0.3, 0.02, 0.1, 0, 1.3, 0.05, 0.005); bottle(q, 0.08, 1.32, 0.06, 0xe8e2d2, C.amber); bottle(q, -0.06, 1.32, 0.06, 0x1f6b7c, C.white); q.use('steel').cbox(0.14, 0.004, 0.14, 0, 0.001, 0.36, 0.001); });
      for (let i = 0; i < 4; i++) head(x0 + 0.62 + i * 1.02, zb, 0); for (let i = 0; i < 3; i++) head(x0, zb + 1.5 + i * 1.1, Math.PI / 2);
      p.use('glass'); for (let i = 1; i < 4; i++) { p.box(0.012, 1.7, 0.8, x0 + 0.11 + i * 1.02, 0.25, zb + 0.4, { skip: '' }); p.solidWall(x0 + 0.11 + i * 1.02, zb, x0 + 0.11 + i * 1.02, zb + 0.8, 0, 2); }
    } else { for (const z of [zb + 1.15, zb + 3.35]) p.at(xo - 1.15, 0, z, 0, q => { q.shade(1.4, 1.4, 0, 0, 0.6); q.use('steel').lathe([[0.86, 0], [0.88, 0.05], [0.88, 0.86], [0.92, 0.9], [0.92, 0.94], [0.8, 0.94], [0.8, 0.6]], 28); q.use('paint', 0x5fa3ad, 0.12).disc(0, 0, 0, 0.8, 0, TAU, 0.78, true, 0.2); q.use('paint', 0xe8f4f5, 0.25); for (let i = 0; i < 26; i++) { const a2 = r() * TAU, d = Math.sqrt(r()) * 0.7; q.at(Math.sin(a2) * d, 0.755, Math.cos(a2) * d, r() * 3, k => k.cbox(0.07, 0.05, 0.06, 0, 0, 0, 0.012), r() * 0.4); } q.use('rubber').cbox(0.6, 0.22, 0.4, -1.12, 0, 0, 0.02).cbox(0.6, 0.44, 0.22, -1.03, 0, 0, 0.02); q.solid(1.5, 1.5, 0.94); q.solid(0.3, 0.6, 0.4, -1.0, 0); q.use('chrome').tube([[-0.8, 0.9, 0.42], [-0.8, 1.35, 0.42], [-1.1, 1.35, 0.42], [-1.1, 0.5, 0.42]], 0.016, 6); });
      p.at(xo, 0, zb + 2.25, -Math.PI / 2, q => { const l = S.letters('冰水 8°C', { px: 70, c: '#0f4c5c' }); q.pic(l, 0.2 * l.aspect, 0.2, 0, 1.9, 0.01, { decal: true }); }); } }
  return { pen: p, door: { x: cx, z: (z1 + plan.ROOMS.corridor.box[2]) / 2, w: DOOR, h: 2.3, axis: 'x', kind: 'wood' }, bake: { ambient: 0.3, cell: 0.2 } };
}

/** Visitors: a plain, bright room with steel lockers and long benches; washroom behind. */
export function buildAway(kit, S, plan) {
  const p = new Pen(kit), [x0, x1, z0, z1] = plan.ROOMS.away.box, H = plan.ROOMS.away.h - 0.3, cx = (x0 + x1) / 2, zi = z0 + 4.6, r = rng(17), W = x1 - x0; p.ground(x0, x1, z0, z1); const pale = 0xe4e2da, tileC = 0xe2e3dd;
  p.use('floorPolished', 0xdfe2dd, 1.3).slab(x0, x1, zi, z1, 0, true, { seg: 0.27 }); p.use('tile', 0xa8b0b3, 0.9).slab(x0, x1, z0, zi - 0.15, 0, true, { seg: 0.3 }); p.use('steelPainted', 0xb8bdbf).slab(cx - 0.9, cx + 0.9, zi - 0.16, zi + 0.01, 0.004);
  p.use('plaster', 0xf0ece2).slab(x0, x1, zi, z1, H, false, { seg: 0.45 }).slab(x0, x1, z0, zi - 0.15, H - 0.2, false, { seg: 0.45 });
  const walls = (mat, tint, a, b) => { p.use(mat, tint).wall(x1, z1, x0, z1, a, b, { holes: [[x1 - cx - DOOR / 2, x1 - cx + DOOR / 2, 0, 2.3]], solid: a === 0, seg: 0.42 }).wall(x0, z1, x0, zi, a, b, { solid: a === 0, seg: 0.42 }).wall(x1, zi, x1, z1, a, b, { solid: a === 0, seg: 0.42 }).wall(x0, zi, x1, zi, a, b, { holes: [[cx - 0.9 - x0, cx + 0.9 - x0, 0, 2.3]], solid: a === 0, seg: 0.42 }); };
  walls('paint', 0x6d7b85, 0, 1.0); walls('plaster', pale, 1.0, H);
  p.at(cx, 0, z1 + 0.15, 0, q => doorFrame(q, DOOR, 2.3, 0.3, { mat: 'steelDark' })); p.at(cx, 0, zi - 0.075, 0, q => doorFrame(q, 1.8, 2.3, 0.17, { mat: 'steelPainted', tint: 0x9aa3a6 }));
  // lockers along both sides and the back wall, benches in front of them
  const unit = (q, n, i0) => { for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * 0.62, k = r(); q.use('steelPainted', 0xffffff).cbox(0.6, 1.72, 0.03, x, 0.42, 0.015, 0.004); for (const s of [-1, 1]) q.box(0.02, 1.95, 0.4, x + s * 0.3, 0.42, 0.2, { skip: 'y', seg: 0.5 }); q.box(0.6, 0.025, 0.4, x, 1.95, 0.2, { skip: '', seg: 0.6 }).box(0.6, 0.025, 0.4, x, 2.36, 0.2, { skip: '', seg: 0.6 }); q.use('paint', 0x4d5b66, 0.5).cbox(0.56, 0.37, 0.018, x, 1.98, 0.4, 0.004); q.use('paint', C.ivory, 0.5).cbox(0.16, 0.06, 0.004, x, 2.24, 0.41, 0.001); q.use('chrome').tube([[x - 0.29, 1.8, 0.18], [x + 0.29, 1.8, 0.18]], 0.008, 5, false); if (k > 0.3) q.at(x, 1.745, 0.18, 0, m => shirt(m, S.shirt(i0 + i + 1 + (i0 + i > 11 ? 1 : 0), '海岬', true), { s: 0.8 })); if (k < 0.6) towels(q, 1, x + 0.05, 0.505, 0.45); if (k > 0.55) q.at(x, 0, 0.62, 0.1, m => boots(m, C.slate)); if (k > 0.8) bottle(q, x - 0.2, 0.505, 0.4); }
    const L = n * 0.62; q.use('wood', 0xffeeda).cbox(L, 0.05, 0.42, 0, 0.45, 0.42, 0.01); q.use('steelDark'); for (let i = 0; i <= 4; i++) q.box(0.05, 0.45, 0.36, (i / 4 - 0.5) * (L - 0.2), 0, 0.4, { seg: 1 }); q.solid(L, 0.64, 2.3, 0, 0.32); q.shade(L, 0.5, 0, 0.36, 0.55); q.use('steelDark').cbox(L, 0.02, 0.04, 0, 2.39, 0.36, 0.004); q.lamp(0, 2.42, 0.3, { w: L - 0.1, d: 0.05, I: 1.0, col: NEUTRAL, face: false, dir: [0, 1, 0.2], reach: 2.5, shine: 0 }); };
  const zc = (zi + z1) / 2; p.at(x0, 0, zc, Math.PI / 2, q => unit(q, 14, 0)); p.at(x1, 0, zc, -Math.PI / 2, q => unit(q, 8, 14)); 
  for (const x of [cx - 3.2, cx + 3.2]) p.at(x, 0, z1 - 5.2, 0, q => { q.use('wood', 0xffeeda).cbox(0.42, 0.05, 2.6, 0, 0.42, 0, 0.01); q.use('steelDark'); for (const z of [-1.05, 0, 1.05]) q.box(0.34, 0.42, 0.05, 0, 0, z, { seg: 1 }); q.solid(0.42, 2.6, 0.47); q.shade(0.4, 2.6); }); p.at(cx - 5.0, 0, zi + 1.6, Math.PI / 2, q => treatment(q, 0x4d5b66)); p.at(cx - 1.6, 0, zi + 2.4, 0, q => flightCase(q, S, 1.1, 0.8, 0.6)); p.at(cx + 2.1, 0, z1 - 0.7, Math.PI, q => flightCase(q, S, 0.9, 0.6, 0.55));
  p.use('carpet', 0xb9bdbb).slab(cx - 2.3, cx + 2.3, z1 - 7.2, z1 - 2.2, 0.004, true, { seg: 0.3 }); p.mark(S.crestAway(), 1.9, 1.9, cx, z1 - 4.7, 0.009); p.at(cx - 5.6, 0, z1, Math.PI, q => unit(q, 7, 7)); p.at(x1 - 0.7, 0, zi + 0.8, -Math.PI / 2, q => towelCart(q)); p.at(cx + 5.4, 0, zi + 0.4, 0, q => drinkTrolley(q));
  p.at(cx - 3.1, 0, zi, 0, q => { q.use('steelDark').cbox(1.98, 1.26, 0.025, 0, 1.0, 0.013, 0.006); q.pic(S.tactics(false), 1.9, 1.19, 0, 1.63, 0.03); }); p.at(cx + 3.1, 0, zi, 0, q => screen(q, S.screen('match'), 1.6, 0.9, 0, 1.75, 0)); p.at(cx, 0, zi, 0, q => { q.pic(S.crestAway(), 0.42, 0.42, 0, 2.69, 0.01, { decal: true }); }); p.at(cx - 2.2, 0, z1, Math.PI, q => clock(q, 0, 2.3, 0)); p.at(cx + 3.6, 0, z1, Math.PI, q => { const l = S.letters('欢迎来到山城', { px: 84, c: '#4d5b66' }); q.pic(l, 0.36 * l.aspect, 0.36, 0, 1.95, 0.01, { decal: true }); });
  for (const x of [cx - 5.4, cx - 1.8, cx + 1.8, cx + 5.4]) p.at(x, 0, zc, 0, q => { q.use('steelPainted', 0xd8dbda).box(0.36, 0.05, 7.6, 0, H - 0.055, 0, { seg: 2 }); q.lamp(0, H - 0.057, 0, { w: 0.28, d: 7.4, I: 2.7, col: NEUTRAL, emit: 2.4 }); });
  // washroom
  const zw = zi - 0.15, h = H - 0.2; p.use('tile', tileC).wall(x0, z0, x1, z0, 0, h).wall(x1, zw, x0, zw, 0, h, { holes: [[x1 - cx - 0.9, x1 - cx + 0.9, 0, 2.3]] }).wall(x0, zw, x0, z0, 0, h).wall(x1, z0, x1, zw, 0, h); for (const x of [x0 + 3, cx, x1 - 3]) p.lamp(x, h - 0.01, (z0 + zw) / 2, { w: 1.2, d: 0.6, I: 8.5, col: NEUTRAL, emit: 2 });
  for (let i = 0; i < 7; i++) p.at(x0 + 0.7 + i * 1.05, 0, z0, 0, q => { q.use('chrome').tube([[0, 1.05, 0.03], [0, 2.12, 0.03], [0, 2.18, 0.1], [0, 2.18, 0.34]], 0.011, 6); q.cyl(0.02, 0.09, 0.03, 12, 0, 2.14, 0.34); q.cbox(0.07, 0.14, 0.05, 0, 1.02, 0.03, 0.01); if (i) { q.use('steelPainted', 0xd2d6d5).box(0.03, 1.6, 0.9, -0.52, 0.25, 0.45, { skip: '', seg: 0.8 }); q.solidWall(-0.52, 0, -0.52, 0.9, 0, 2); } });
  p.at(cx + 5.2, 0, z0, 0, q => { q.use('steelPainted', 0xf4f4f0).cbox(5.2, 0.1, 0.5, 0, 0.8, 0.25, 0.015); q.use('chrome').cbox(5.2, 1.0, 0.01, 0, 1.15, 0.006, 0.003); for (let i = 0; i < 5; i++) { const x = -2.1 + i * 1.05; q.use('paint', C.white, 0.15).lathe([[0.14, 0.04], [0.2, 0.12], [0.215, 0.12], [0.215, 0.1]], 18, x, 0.8, 0.26); q.use('chrome').tube([[x, 0.9, 0.05], [x, 1.08, 0.05], [x, 1.1, 0.16], [x, 1.06, 0.18]], 0.011, 6); } q.solid(5.2, 0.5, 1.0, 0, 0.25); q.shade(5.2, 0.4, 0, 0.25, 0.4); q.lamp(0, 2.25, 0.12, { w: 5, d: 0.05, I: 1.4, col: NEUTRAL }); });
  return { pen: p, bake: { ambient: 0.38, cell: 0.2 } };
}
