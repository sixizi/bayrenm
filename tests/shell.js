// The shell and the sky on their own. The light of the stage is taken out: sun, floods, fog and environment come from js/sky.js.
// Query: see stage.js; also with=bowl,pitch,inside (real parts), bare=1 (without the stand-in for stands and pitch), fade=<mode> (start in `mode`, change to <mode>), bench=1 (times all views on the real clock, then closes the page)
import * as THREE from '../vendor/three/three.module.js';
import { makeStage } from './stage.js';
import { TIERS, TREAD, ring, PITCH, ROOF, FACADE } from '../js/plan.js';
import { buildShell } from '../js/shell.js';
import { buildSky } from '../js/sky.js';

const q = new URLSearchParams(location.search);
const VIEWS = {
  outside: { from: [-128, 1.68, 196], to: [-40, 27, 70], fov: 68 },
  entrance: { from: [5, 1.68, 158], to: [0, 13, 104], fov: 62 },
  'fins-close': { from: [-40, 1.68, 118], to: [-26, 11, 104], fov: 65 },
  'roof-under': { from: [0, 1.68, 0], to: [38, 40, 34], fov: 70 },
  'roof-stand': { from: [0, 43.2, 92.6], to: [38, 50, -10], fov: 72 },
  aerial: { from: [-215, 135, 235], to: [0, 18, 0], fov: 50 },
  forecourt: { from: [62, 1.68, 176], to: [120, 14, 90], fov: 65 },
  gates: { from: [9, 1.68, 141], to: [-2, 4, 120], fov: 60 },
  foyer: { from: [-10, 1.68, 98], to: [20, 2.2, 95], fov: 70 },
  skywalk: { from: [-12, 43.96, 100], to: [30, 38, 130], fov: 70 },
  pitch: { from: [-22, 9.4, 56], to: [6, 20, -30], fov: 78 },
  edge: { from: [0, 44, 90], to: [30, 56, 40], fov: 50 },
  bikes: { from: [36, 1.68, 141], to: [28, 0.6, 135], fov: 60 },
  door: { from: [2, 1.68, 109], to: [0, 1.6, 80], fov: 65 },
  lobby: { from: [-17, 1.68, -100], to: [-2, 2.4, -91], fov: 70 },
  main: { from: [7, 1.68, -122], to: [0, 4.5, -100], fov: 65 },
  atrium: { from: [-20, 43.9, -102.4], to: [4, 26, -96], fov: 70 },
  terrace: { from: [132, 1.68, 118], to: [146, 1, 129], fov: 65 },
};
const st = makeStage({ views: VIEWS }), { scene, renderer, ctx } = st;
for (const o of [...scene.children]) if (o.isLight) scene.remove(o);

const t0 = performance.now(), sky = st.add(buildSky(ctx)), t1 = performance.now(), shell = st.add(buildShell(ctx)), t2 = performance.now();
scene.fog = sky.fog; scene.background = null;
// one environment for each mode, taken from the sky itself
const pmrem = new THREE.PMREMGenerator(renderer), env = {}, first = ctx.state.mode;
for (const m of ['day', 'dusk', 'night']) { sky.jump(m); env[m] = pmrem.fromScene(sky.envScene, 0, 0.1, 10).texture; }
sky.jump(first);
if (q.get('fade')) ctx.state.mode = q.get('fade');
st.add({ group: new THREE.Group(), update(dt, state) { scene.environment = env[state.mode]; scene.environmentIntensity = sky.envIntensity; renderer.toneMappingExposure = sky.exposure; } });

// the real parts of others, or a stand-in for the stands and the pitch, so that shadows and openings can be judged
if (q.get('with')) for (const n of q.get('with').split(',')) { const m = await import(`../js/${n}.js`), t = performance.now(), part = st.add(m['build' + n[0].toUpperCase() + n.slice(1)](ctx)); part.update?.(0, ctx.state); console.log(`${n} ${Math.round(performance.now() - t)} ms`); }
else if (!q.get('bare')) {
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

// Real frame times: each view is drawn 60 times in a row, waiting for the GPU every time; fast tenth .. median, because other programs use the GPU too. Needs a real clock, not the virtual one of shot.sh.
if (q.get('bench')) setTimeout(() => {
  const gl = renderer.getContext(), px = new Uint8Array(4), e = gl.getExtension('WEBGL_debug_renderer_info'), out = [];
  if (q.get('bench') === 'mesh') {                       // what does each mesh cost in this view: the time saved by hiding it
    const time = (n = 30) => { const a = []; for (let i = 0; i < n; i++) { const t = performance.now(); renderer.render(scene, st.camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); a.push(performance.now() - t); } return a.sort((x, y) => x - y)[n >> 2]; };
    const all = []; scene.traverse(o => { if ((o.isMesh || o.isPoints) && o.visible) all.push(o); }); time(); const full = time();
    for (const o of all) { o.visible = false; out.push([full - time(16), o.name || o.geometry.type + (o.count || '') + (o.isPoints ? 'stars' : '')]); o.visible = true; } for (const o of all) o.visible = false; const none = time(); for (const o of all) o.visible = true;
    console.log(`MESH ${q.get('view')} full ${full.toFixed(1)} empty ${none.toFixed(1)} again ${time().toFixed(1)} | ` + out.sort((a, b) => b[0] - a[0]).slice(0, 14).map(([t, n]) => `${n} ${t.toFixed(1)}`).join(' | ')); window.close(); return;
  }
  for (const [name, v] of Object.entries(VIEWS)) {
    st.camera.position.set(...v.from); st.camera.fov = v.fov; st.camera.updateProjectionMatrix(); st.camera.lookAt(...v.to); ctx.state.playerPos.copy(st.camera.position); shell.update(0, ctx.state);
    const ts = []; for (let i = 0; i < 60; i++) { const t = performance.now(); renderer.render(scene, st.camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); ts.push(performance.now() - t); }
    ts.sort((a, b) => a - b); out.push(`${name} ${ts[6].toFixed(1)}..${ts[30].toFixed(1)} ms / ${renderer.info.render.calls} / ${Math.round(renderer.info.render.triangles / 1000)}k`);
  }
  console.log(`BENCH ${e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : '?'} | ${innerWidth}x${innerHeight} | ` + out.join(' | ')); window.close();
}, 6000);
