// Puts the parts together: builds them one by one (so that the page can show progress), decides what is drawn, runs their updates.
import * as THREE from '../vendor/three/three.module.js';
import * as plan from './plan.js';
import { Colliders } from './util.js';
import { makeMaterials } from './materials.js';

// name, file, builder, label, share of the loading bar
const PARTS = [
  ['sky', './sky.js', 'buildSky', '点亮天空', 1],
  ['bowl', './bowl.js', 'buildBowl', '浇筑看台，安装座椅', 4],
  ['shell', './shell.js', 'buildShell', '架设屋顶与青铜鳍片', 3],
  ['ball', './ball.js', 'buildBall', '给足球打气', 1],
  ['pitch', './pitch.js', 'buildPitch', '铺设草坪', 2],
  ['inside', './inside.js', 'buildInside', '布置更衣室、通道与环廊', 4],
  ['crowd', './crowd.js', 'buildCrowd', '观众入场', 2],
];
const nextFrame = () => new Promise(r => { let done = false; const go = () => { if (!done) { done = true; r(); } }; requestAnimationFrame(() => setTimeout(go)); setTimeout(go, 120); });   // a hidden tab gets no frames

export async function buildWorld(renderer, { quality, mode, crowd }, onProgress = () => {}) {
  const scene = new THREE.Scene(), state = { time: 0, mode, crowd, playerPos: new THREE.Vector3(), zone: '' }, colliders = new Colliders(), parts = {}, failed = [], times = {};
  onProgress(0, '调配材料'); await nextFrame();
  const M = makeMaterials(renderer, quality), ctx = { THREE, plan, M, quality, colliders, state }, total = PARTS.reduce((a, p) => a + p[4], 1); let done = 1;
  for (const [name, file, fn, label, weight] of PARTS) {
    onProgress(done / total, label); await nextFrame();
    const t0 = performance.now();
    try { const part = (await import(file))[fn](ctx); part.group.name ||= name; scene.add(part.group); parts[name] = part; }
    catch (e) { failed.push(name); console.error(`part ${name} failed`, e); }             // one broken part must not close the stadium
    times[name] = Math.round(performance.now() - t0); done += weight;
  }
  // Solid things are drawn from near to far, part by part: what is hidden then costs no shading (7 of 35 ms in a box, on an Intel UHD).
  // three.js alone would sort by material, and the big merged meshes all have the same distance.
  const WITHIN = ['inside', 'crowd', 'bowl', 'shell', 'ball', 'pitch', 'sky'], OUTSIDE = ['shell', 'inside', 'bowl', 'crowd', 'ball', 'pitch', 'sky'], owner = new WeakMap(); let rank = {};
  const partOf = o => { let n = owner.get(o); if (n === undefined) { let g = o; while (g.parent && g.parent !== scene) g = g.parent; n = Object.keys(parts).find(k => parts[k].group === g) || ''; owner.set(o, n); } return n; };
  const nearFirst = (a, b) => a.renderOrder - b.renderOrder || (rank[partOf(a.object)] ?? 9) - (rank[partOf(b.object)] ?? 9) || a.z - b.z || a.id - b.id;
  const zones = Object.values(parts).flatMap(p => p.zones || []);
  const inBox = (b, p) => p.x >= b[0] && p.x <= b[1] && p.y >= b[2] && p.y <= b[3] && p.z >= b[4] && p.z <= b[5];
  const world = {
    scene, state, colliders, parts, zones, failed, times, nearFirst, zone: null,
    /** The smallest zone around a point; null in the open. */
    zoneAt(p) { let best = null, size = Infinity; for (const z of zones) if (z.contains ? z.contains(p.x, p.y, p.z) : inBox(z.box, p)) { const b = z.box, v = (b[1] - b[0]) * (b[3] - b[2]) * (b[5] - b[4]); if (v < size) { size = v; best = z; } } return best; },
    update(dt, eye) {
      state.time += dt; state.playerPos.copy(eye); world.zone = world.zoneAt(eye); state.zone = world.zone ? world.zone.id : '';
      rank = Object.fromEntries((plan.depthAt(eye.x, eye.z) > plan.FACADE.d ? OUTSIDE : WITHIN).map((n, i) => [n, i]));
      for (const name in parts) parts[name].update?.(dt, state);
    },
  };
  onProgress(1, '开门迎客'); return world;
}
