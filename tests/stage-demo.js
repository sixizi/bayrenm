// The stage itself, with bare steps of the plan as a stand-in: shows that plan, materials and light fit together.
import * as THREE from '../vendor/three/three.module.js';
import { makeStage } from './stage.js';
import { TIERS, TREAD, ring, PITCH } from '../js/plan.js';
const st = makeStage({ views: { bowl: { from: [-40, 24, 62], to: [10, 4, -20], fov: 75 }, pitch: { from: [0, 1.68, 0], to: [0, 8, -50] } } });
const pos = [], N = 240, quad = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
for (const t of TIERS) t.rows.forEach((r, i) => { const y1 = t.rows[i + 1]?.y ?? r.y; for (let k = 0; k < N; k++) { const p = (d, y, j) => { const q = ring(d, j / N); return [q.x, y, q.z]; };
  quad(p(r.d, r.y, k), p(r.d, r.y, k + 1), p(r.d + TREAD, r.y, k + 1), p(r.d + TREAD, r.y, k)); quad(p(r.d + TREAD, r.y, k), p(r.d + TREAD, r.y, k + 1), p(r.d + TREAD, y1, k + 1), p(r.d + TREAD, y1, k)); } });
const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
const group = new THREE.Group(), steps = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x9b9a95, roughness: 0.9, side: THREE.DoubleSide })); steps.castShadow = steps.receiveShadow = true;
const lawn = new THREE.Mesh(new THREE.PlaneGeometry(PITCH.length + 14, PITCH.width + 14).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3f7d2c, roughness: 1 })); lawn.receiveShadow = true; group.add(steps, lawn);
st.add({ group }); st.run();
