// The pitch alone. ?view=eye|top-tier|goal|net-close|dugout|corner|screen|grass-close|ball|bench|rig|table|tunnel|behind|boards|down
// bare=1 leaves out the stand-in for the stands (then the numbers are those of the pitch and the ball only); shot, ball, sim: see below.
import * as THREE from '../vendor/three/three.module.js';
import { makeStage } from './stage.js';
import { TIERS, TREAD, ring } from '../js/plan.js';
import { buildPitch } from '../js/pitch.js';
import { buildBall } from '../js/ball.js';

const q = new URLSearchParams(location.search), st = makeStage({ views: {
  eye: { from: [1.5, 1.68, 6], to: [-14, 0.4, -20] }, 'top-tier': { from: [14, 43.5, 96], to: [2, 0, -6], fov: 55 }, goal: { from: [38, 1.68, 6], to: [53, 1.3, 0] }, 'net-close': { from: [55.9, 1.5, 2.2], to: [54, 1.25, 0.4], fov: 55 },
  dugout: { from: [17.5, 1.68, -34], to: [14, 1.1, -40] }, corner: { from: [48.5, 1.68, 30], to: [53.5, 0.5, 35.2] }, screen: { from: [20, 1.68, 4], to: [67, 40, 0], fov: 60 }, 'grass-close': { from: [6, 0.55, 3], to: [4.6, 0.05, 1.2], fov: 50 },
  ball: { from: [0.45, 0.5, 0.75], to: [0, 0.1, 0], fov: 45 }, bench: { from: [12, 1.5, -37.6], to: [15.5, 0.7, -40], fov: 60 }, rig: { from: [55.8, 1.68, 14], to: [59.5, 0.7, 20] }, table: { from: [5, 1.68, -35.6], to: [7.2, 0.7, -39], fov: 55 },
  tunnel: { from: [0, 1.68, -41.6], to: [0, 1.2, 0] }, behind: { from: [80, 15, 0], to: [20, 0, 0], fov: 60 }, boards: { from: [10, 1.68, 33], to: [2, 0.6, 38.5], fov: 55 }, down: { from: [8, 1.68, 0], to: [8.6, 0, -1.1] }, side: { from: [0, 14, -62], to: [0, 0, 0], fov: 70 }, far: { from: [-51, 1.68, 0], to: [30, 0, 3], fov: 50 },
} });
const t0 = performance.now(), pitch = buildPitch(st.ctx), t1 = performance.now(), ball = buildBall(st.ctx), t2 = performance.now();
// shot=<power>&ball=x,z&sim=<s>: the visitor stands behind the ball and shoots along x; the picture is frozen s seconds later
if (q.has('ball')) ball.place(...q.get('ball').split(',').map(Number));
if (q.has('shot')) { const b = ball.ball, s = st.ctx.state, eye = s.playerPos; s.playerPos = new THREE.Vector3(b.p[0] - 0.8, 1.68, b.p[2]); ball.kick({ x: 1, y: +(q.get('up') || 0), z: 0.02 }, +q.get('shot'));
  for (let t = 0; t < +(q.get('sim') || 1); t += 1 / 120) { s.time += 1 / 120; ball.update(1 / 120, s); } pitch.update(0, s); s.playerPos = eye; ball.update = pitch.update = undefined; console.log('BALL', JSON.stringify(ball.ball.p), 'score', s.score.join(':')); }
console.log(`PITCH build ${(t1 - t0).toFixed(0)} ms, ball ${(t2 - t1).toFixed(0)} ms, meshes ${pitch.group.children.length + ball.group.children.length}`);
if (!q.get('bare')) {
  const pos = [], N = 200, quad = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d), P = (d, y, j) => { const p = ring(d, j / N); return [p.x, y, p.z]; };
  for (let k = 0; k < N; k++) quad(P(0, 0, k), P(0, 0, k + 1), P(0, 1, k + 1), P(0, 1, k));
  for (const t of TIERS) t.rows.forEach((r, i) => { const y1 = t.rows[i + 1]?.y ?? r.y; for (let k = 0; k < N; k++) { quad(P(r.d, r.y, k), P(r.d, r.y, k + 1), P(r.d + TREAD, r.y, k + 1), P(r.d + TREAD, r.y, k)); quad(P(r.d + TREAD, r.y, k), P(r.d + TREAD, r.y, k + 1), P(r.d + TREAD, y1, k + 1), P(r.d + TREAD, y1, k)); } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  const steps = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x36616b, roughness: 0.9, side: THREE.DoubleSide })); steps.receiveShadow = true; const back = new THREE.Group(); back.add(steps); st.add({ group: back });
}
// hide=blades,turf,...: leave out meshes by the start of their name; perf=1: GPU + CPU time of 150 frames, for a run under a real clock (the best tenth is the figure without other programs on the GPU)
for (const h of (q.get('hide') || '').split(',').filter(Boolean)) for (const m of pitch.group.children) if (m.name.startsWith(h)) m.visible = false;
if (q.get('perf')) { const draw = st.renderer.render.bind(st.renderer), gl = st.renderer.getContext(), px = new Uint8Array(4), ms = []; let n = 0;
  st.renderer.render = (s, c) => { gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const a = performance.now(); draw(s, c); const b = performance.now(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (n++ > 40) ms.push([performance.now() - a, b - a]);
    if (ms.length === 150) { const at = (k, i) => ms.map(v => v[k]).sort((x, y) => x - y)[i].toFixed(1), mid = k => at(k, 75), e = gl.getExtension('WEBGL_debug_renderer_info'); console.log(`PERF best tenth ${at(0, 15)} ms, median ${mid(0)} ms (cpu ${mid(1)}) at ${innerWidth}x${innerHeight} on ${gl.getParameter(e.UNMASKED_RENDERER_WEBGL)}`); } }; }
st.add(pitch); st.add(ball); st.run();
