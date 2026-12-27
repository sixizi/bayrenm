// The bowl alone: seats, steps, rails, vomitories, crowd. Views: overview seat-close row-eye vomitory corner crowd ...
import * as THREE from '../vendor/three/three.module.js';
import { makeStage } from './stage.js';
import { TIERS, TREAD, FRONT, PITCH, EYE_SITTING, EYE_STANDING, aisleT, ring, ringLength } from '../js/plan.js';
import { buildBowl } from '../js/bowl.js';
import { VOMITORIES, portals } from '../js/gangways.js';

const q = new URLSearchParams(location.search);
/** Eye over row i of a tier: l metres beside aisle b, `d` behind the edge of the tread, h above it. */
const on = (tier, i, b, l = 0, h = EYE_STANDING, d = 0.45) => { const r = TIERS[tier].rows[i], D = r.d + d, p = ring(D, aisleT(tier, b, D) + l / ringLength(D)); return [p.x, r.y + h, p.z]; };
const v = VOMITORIES.find(v => v.tier === 1), u = VOMITORIES.filter(v => v.tier === 2)[2];
const views = {
  overview: { from: on(2, 20, 29.5, 0, 2.4), to: [-14, 6, -16], fov: 72 },
  pitch: { from: [0, 1.68, 0], to: [38, 14, 40], fov: 70 },
  'seat-close': { from: on(0, 9, 20.4, 0, 1.25, -0.75), to: on(0, 10, 20.4, 0.75, 0.55), fov: 55 },
  'seat-back': { from: on(1, 11, 31.4, 0, 1.68), to: on(1, 9, 31.4, 1.1, 0.5), fov: 60 },
  'row-eye': { from: on(2, 14, 36.4, 0, EYE_SITTING, 0.5), to: [0, 0, 0], fov: 65 },
  aisle: { from: on(2, 3, 36, 0.1, 1.68), to: on(2, 12, 36, 0, 0.6), fov: 60 },
  'aisle-down': { from: on(2, 21, 38, 0.1, 1.68), to: on(2, 8, 38, 0, 0), fov: 65 },
  vomitory: { from: on(1, v.r0 - 3, v.b, 1.6, 2.0), to: on(1, v.r0 + 3, v.b, 0, 0.4), fov: 65 },
  'vom-side': { from: on(2, u.r0 + 9, u.b, 3.4, 1.9), to: on(2, u.r0 + 2, u.b, 0, 0), fov: 65 },
  passage: { from: on(1, v.r0, v.b, 0.2, 1.68, 0.5), to: on(1, v.r0, v.b, 0, 1.3, 8), fov: 65 },
  'passage-out': { from: on(1, v.r0, v.b, 0.3, 1.68, 5.2), to: on(1, v.r0, v.b, 0, 1.2, -6), fov: 70 },
  deck: { from: on(0, 14, 1, -1.5), to: [0, 2.5, -44], fov: 65 },
  far: { from: on(1, v.r0, v.b, 0.3, 1.68, 1), to: on(0, 12, 26), fov: 14 },
  wave: { from: on(2, 20, 29.5, 0, 2.4), to: on(1, 8, 45), fov: 30 },
  portal: { from: on(0, 23, portals('concourse')[3].aisle, 1.2, 1.7), to: on(0, 27, portals('concourse')[3].aisle, 0, 1.6), fov: 70 },
  tunnel: { from: [5.5, 1.68, -26], to: [0, 2.6, -46], fov: 60 },
  'portal-main': { from: on(0, 19, 0, 1.5, 1.68), to: on(0, 27, 0, 0, 1.5), fov: 70 },
  gate: { from: [46, 1.68, 26], to: [56.5, 1.2, 37.8], fov: 60 },
  fascia: { from: on(0, 16, 24.5), to: on(1, 0, 22, 0, 0.2), fov: 60 },
  balustrade: { from: on(1, 1, 24.3, 0, 1.6, 0.5), to: on(1, 0, 26, 0, 0.6, 0), fov: 65 },
  corner: { from: [10, 9, 0], to: [58, 13, 42], fov: 62 },
  crowd: { from: on(0, 12, 24.4, 0, 1.6), to: on(0, 8, 27, 0, 0.8), fov: 60 },
  'crowd-near': { from: on(0, 11, 24.5, 0, 1.5), to: on(0, 13, 25.2, 0, 0.8), fov: 55 },
  top: { from: on(2, 24, 36.4, 0, 1.68), to: on(2, 24, 40, 0, 1), fov: 70 },
};
const st = makeStage({ views });
const lawn = new THREE.Mesh(new THREE.PlaneGeometry(PITCH.length + 16, PITCH.width + 16).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3f7d2c, roughness: 1 })); lawn.receiveShadow = true; st.scene.add(lawn);
const time = (name, f) => { const t = performance.now(), r = f(); console.log(`${name} ${(performance.now() - t).toFixed(0)} ms`); return r; };
st.add(time('bowl', () => buildBowl(st.ctx)));
if (+q.get('crowd') > 0) { const { buildCrowd } = await import('../js/crowd.js'); st.add(time('crowd', () => buildCrowd(st.ctx))); }
let frames = 0; const count = () => { if (++frames < 4) return requestAnimationFrame(count); const out = {}, i = st.renderer.info.render; console.log(`DRAWN calls ${i.calls} triangles ${i.triangles}`); if (!q.get('list')) return;
  st.scene.traverse(o => { if (!o.isMesh || !o.visible) return; const g = o.geometry, n = (g.index ? g.index.count : g.attributes.position.count) / 3 * (g.isInstancedBufferGeometry ? g.instanceCount : 1), k = o.material.name + '/' + o.material.customProgramCacheKey().slice(0, 12); (out[k] ||= [0, 0])[0]++; out[k][1] += Math.round(n); }); console.log(JSON.stringify(out)); };
requestAnimationFrame(count); st.run();
