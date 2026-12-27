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
  ['pitch', './pitch.js', 'buildPitch', '铺设草坪', 2],
  ['inside', './inside.js', 'buildInside', '布置更衣室、通道与环廊', 4],
  ['crowd', './crowd.js', 'buildCrowd', '观众入场', 2],
  ['ball', './ball.js', 'buildBall', '给足球打气', 1],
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
  const zones = Object.values(parts).flatMap(p => p.zones || []);
  const inBox = (b, p) => p.x >= b[0] && p.x <= b[1] && p.y >= b[2] && p.y <= b[3] && p.z >= b[4] && p.z <= b[5];
  const world = {
    scene, state, colliders, parts, zones, failed, times, zone: null,
    /** The smallest zone around a point; null in the open. */
    zoneAt(p) { let best = null, size = Infinity; for (const z of zones) if (inBox(z.box, p)) { const b = z.box, v = (b[1] - b[0]) * (b[3] - b[2]) * (b[5] - b[4]); if (v < size) { size = v; best = z; } } return best; },
    update(dt, eye) {
      state.time += dt; state.playerPos.copy(eye); world.zone = world.zoneAt(eye); state.zone = world.zone ? world.zone.id : '';
      for (const name in parts) parts[name].update?.(dt, state);
    },
  };
  onProgress(1, '开门迎客'); return world;
}
