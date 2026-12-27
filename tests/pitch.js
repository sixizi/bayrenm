// The pitch alone. ?view=eye|top-tier|goal|net-close|dugout|corner|screen|grass-close|ball|bench|rig|table|tunnel|behind|boards|down
// bare=1 leaves out the stand-in for the stands (then the numbers are those of the pitch and the ball only); shot=<power> kicks the ball at the start.
import * as THREE from '../vendor/three/three.module.js';
import { makeStage } from './stage.js';
import { TIERS, TREAD, ring } from '../js/plan.js';
import { buildPitch } from '../js/pitch.js';
import { buildBall } from '../js/ball.js';

const q = new URLSearchParams(location.search), st = makeStage({ views: {
  eye: { from: [1.5, 1.68, 6], to: [-14, 0.4, -20] }, 'top-tier': { from: [14, 43.5, 96], to: [2, 0, -6], fov: 55 }, goal: { from: [38, 1.68, 6], to: [53, 1.3, 0] }, 'net-close': { from: [55.9, 1.5, 2.2], to: [54, 1.25, 0.4], fov: 55 },
  dugout: { from: [17.5, 1.68, -34], to: [14, 1.1, -40] }, corner: { from: [48.5, 1.68, 30], to: [53.5, 0.5, 35.2] }, screen: { from: [20, 1.68, 4], to: [67, 40, 0], fov: 60 }, 'grass-close': { from: [6, 0.55, 3], to: [4.6, 0.05, 1.2], fov: 50 },
  ball: { from: [0.45, 0.5, 0.75], to: [0, 0.1, 0], fov: 45 }, bench: { from: [12, 1.5, -37.6], to: [15.5, 0.7, -40], fov: 60 }, rig: { from: [55.8, 1.68, 14], to: [59.5, 0.7, 20] }, table: { from: [5, 1.68, -35.6], to: [7.2, 0.7, -39], fov: 55 },
  tunnel: { from: [0, 1.68, -46], to: [0, 1.2, 0] }, behind: { from: [80, 15, 0], to: [20, 0, 0], fov: 60 }, boards: { from: [10, 1.68, 33], to: [2, 0.6, 38.5], fov: 55 }, down: { from: [8, 1.68, 0], to: [8.6, 0, -1.1] }, side: { from: [0, 14, -62], to: [0, 0, 0], fov: 70 }, far: { from: [-51, 1.68, 0], to: [30, 0, 3], fov: 50 },
} });
const t0 = performance.now(), pitch = buildPitch(st.ctx), t1 = performance.now(), ball = buildBall(st.ctx), t2 = performance.now(); st.add(pitch); st.add(ball);
if (q.has('shot')) { const b = ball.ball; st.ctx.state.playerPos = new THREE.Vector3(b.p[0] - 0.8, 1.68, b.p[2]); ball.kick({ x: 1, y: 0.02, z: 0.02 }, +q.get('shot')); }
console.log(`PITCH build ${(t1 - t0).toFixed(0)} ms, ball ${(t2 - t1).toFixed(0)} ms, meshes ${pitch.group.children.length + ball.group.children.length}`);
if (!q.get('bare')) {
  const pos = [], N = 200, quad = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d), P = (d, y, j) => { const p = ring(d, j / N); return [p.x, y, p.z]; };
  for (let k = 0; k < N; k++) quad(P(0, 0, k), P(0, 0, k + 1), P(0, 1, k + 1), P(0, 1, k));
  for (const t of TIERS) t.rows.forEach((r, i) => { const y1 = t.rows[i + 1]?.y ?? r.y; for (let k = 0; k < N; k++) { quad(P(r.d, r.y, k), P(r.d, r.y, k + 1), P(r.d + TREAD, r.y, k + 1), P(r.d + TREAD, r.y, k)); quad(P(r.d + TREAD, r.y, k), P(r.d + TREAD, r.y, k + 1), P(r.d + TREAD, y1, k + 1), P(r.d + TREAD, y1, k)); } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  const steps = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x36616b, roughness: 0.9, side: THREE.DoubleSide })); steps.receiveShadow = true; const back = new THREE.Group(); back.add(steps); st.add({ group: back });
}
st.run();
