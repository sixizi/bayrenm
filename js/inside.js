import * as THREE from '../vendor/three/three.module.js';
import { makeKit, bake, toMeshes, placeSolids } from './inside/kit.js';
import { Signs } from './inside/signs.js';
import { buildHome } from './inside/dressing.js';
export function buildInside(ctx) {
  const kit = makeKit(ctx), atlas = kit.atlas(2048), S = new Signs(atlas), group = new THREE.Group(); group.name = 'inside'; const T = () => performance.now(); let t = T();
  const lap = n => { const q = T(); console.log(n, (q - t).toFixed(0)); t = q; };
  const h = buildHome(kit, S, ctx.plan); lap('draw'); bake(h.pen, h.bake); lap('bake');
  for (const m of toMeshes(kit, [{ pen: h.pen }], atlas.materials)) { group.add(m); console.log(m.name, m.geometry.index.count / 3); } lap('mesh'); placeSolids(h.pen.solids, ctx.colliders);
  return { group, update() {}, zones: [], doors: [], lifts: [] };
}
