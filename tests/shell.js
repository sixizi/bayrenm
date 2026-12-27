// The shell and the sky on their own. The light of the stage is taken out: sun, floods, fog and environment come from js/sky.js.
// Query: see stage.js; also bare=1 (without the stand-in for stands and pitch), fade=<mode> (start in `mode`, change to <mode>), walk=1 (collider test)
import * as THREE from '../vendor/three/three.module.js';
import { makeStage } from './stage.js';
import { TIERS, TREAD, ring, PITCH, ROOF, FACADE } from '../js/plan.js';
import { buildShell } from '../js/shell.js';
import { buildSky } from '../js/sky.js';

const q = new URLSearchParams(location.search);
const st = makeStage({ views: {
  outside: { from: [-150, 1.68, 205], to: [-40, 26, 60], fov: 62 },
  entrance: { from: [5, 1.68, 158], to: [0, 13, 104], fov: 62 },
  'fins-close': { from: [-40, 1.68, 118], to: [-26, 11, 104], fov: 65 },
  'roof-under': { from: [0, 1.68, 0], to: [38, 40, 34], fov: 70 },
  'roof-stand': { from: [0, 38, 93], to: [40, 50, -10], fov: 70 },
  aerial: { from: [-215, 135, 235], to: [0, 18, 0], fov: 50 },
  forecourt: { from: [62, 1.68, 176], to: [120, 14, 90], fov: 65 },
  gates: { from: [9, 1.68, 141], to: [-2, 4, 120], fov: 60 },
  foyer: { from: [-10, 1.68, 98], to: [20, 2.2, 95], fov: 70 },
  skywalk: { from: [-12, 43.96, 100], to: [30, 38, 130], fov: 70 },
  pitch: { from: [0, 6, 60], to: [0, 14, -30], fov: 75 },
  edge: { from: [0, 44, 90], to: [30, 56, 40], fov: 50 },
  bikes: { from: [36, 1.68, 141], to: [28, 0.6, 135], fov: 60 },
  terrace: { from: [132, 1.68, 118], to: [146, 1, 129], fov: 65 },
} });
const { scene, renderer, ctx } = st;
for (const o of [...scene.children]) if (o.isLight) scene.remove(o);

const t0 = performance.now(), sky = st.add(buildSky(ctx)), t1 = performance.now(), shell = st.add(buildShell(ctx)), t2 = performance.now();
scene.fog = sky.fog; scene.background = null;
// one environment for each mode, taken from the sky itself
const pmrem = new THREE.PMREMGenerator(renderer), env = {}, first = ctx.state.mode;
for (const m of ['day', 'dusk', 'night']) { sky.jump(m); env[m] = pmrem.fromScene(sky.envScene, 0, 0.1, 10).texture; }
sky.jump(first);
if (q.get('fade')) ctx.state.mode = q.get('fade');
st.add({ group: new THREE.Group(), update(dt, state) { scene.environment = env[state.mode]; scene.environmentIntensity = sky.envIntensity; renderer.toneMappingExposure = sky.exposure; } });

// stand-in for the stands and the pitch, so that shadows and openings can be judged
if (!q.get('bare')) {
  const pos = [], N = 160, quad = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d), p = (d, y, j) => { const r = ring(d, j / N); return [r.x, y, r.z]; };
  for (const t of TIERS) { t.rows.forEach((r, i) => { const y1 = t.rows[i + 1]?.y ?? r.y; for (let k = 0; k < N; k++) { quad(p(r.d, r.y, k), p(r.d, r.y, k + 1), p(r.d + TREAD, r.y, k + 1), p(r.d + TREAD, r.y, k)); quad(p(r.d + TREAD, r.y, k), p(r.d + TREAD, r.y, k + 1), p(r.d + TREAD, y1, k + 1), p(r.d + TREAD, y1, k)); } });
    for (let k = 0; k < N; k++) quad(p(t.d0, t.y0 - 0.9, k), p(t.d1, t.y1 - 0.9, k), p(t.d1, t.y1 - 0.9, k + 1), p(t.d0, t.y0 - 0.9, k + 1)); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  const steps = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x2c5d68, roughness: 0.8, side: THREE.DoubleSide })); steps.castShadow = steps.receiveShadow = true;
  const lawn = new THREE.Mesh(new THREE.PlaneGeometry(PITCH.length + 16, PITCH.width + 16).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3f7d2c, roughness: 1 })); lawn.receiveShadow = true; scene.add(steps, lawn);
}
let lights = 0, tris = 0, meshes = 0; scene.traverse(o => { lights += !!o.isLight; });
shell.group.traverse(o => { if (o.isMesh) { meshes++; tris += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); } });
console.log(`SHELL sky ${(t1 - t0).toFixed(0)} ms | shell ${(t2 - t1).toFixed(0)} ms | meshes ${meshes} | triangles ${Math.round(tris)} | lights ${lights} | colliders ${ctx.colliders.count}`);
if (q.get('list')) shell.group.traverse(o => { if (o.isMesh) console.log(o.parent.name, o.material.name || o.material.type, Math.round((o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3), o.isInstancedMesh ? 'x' + o.count : ''); });
st.run();
