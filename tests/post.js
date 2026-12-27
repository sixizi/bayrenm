// The demo bowl of the stage, with rails, people and lamps added, seen through js/post.js.
// Query: fx=on|off|ao|bloom   q=low|medium|high   view=...   clay=1 (one grey: shows the occlusion alone)   aa=taa|smaa|none   samples=0|2|4   turn=<degrees per second>   grade=...
//        exposure= bloom= ao= vignette= (numbers)   gpu=medium,medium*2,high (time these with GPU timer queries, prints GPU lines; *2, *4 = multisampling, *smaa)   parts=bowl,pitch,shell (real modules)
import * as THREE from '../vendor/three/three.module.js';
import { makeStage } from './stage.js';
import { TIERS, TREAD, ring, PITCH } from '../js/plan.js';
import { rng } from '../js/util.js';
import { makePost } from '../js/post.js';

const q = new URLSearchParams(location.search), fx = q.get('fx') || 'on', quality = q.get('q') || 'medium';
if (fx !== 'off') { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, a) { return get.call(this, t, { ...a, antialias: false }); }; }   // as in the real page: SMAA does it
const st = makeStage({ views: {
  bowl: { from: [-40, 24, 62], to: [10, 4, -20], fov: 75 }, people: { from: [0.6, 1.68, 6], to: [0, 1.0, -4], fov: 65 }, rail: { from: [-6, 2.0, 38], to: [4, 1.4, 47], fov: 65 },
  steps: { from: [30, 9.5, 58], to: [44, 5, 40], fov: 65 }, lamps: { from: [10, 1.68, 10], to: [-30, 20, -60], fov: 60 }, sky: { from: [0, 1.68, 0], to: [0, 60, -50], fov: 75 }, wall: { from: [8, 1.68, 6], to: [13, 1.2, -2], fov: 65 },
} });
const { scene, camera, renderer, ctx } = st, grey = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 });

const parts = (q.get('parts') || '').split(',').filter(Boolean);
if (!parts.length) {
  const pos = [], N = 240, quad = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (const t of TIERS) t.rows.forEach((r, i) => { const y1 = t.rows[i + 1]?.y ?? r.y; for (let k = 0; k < N; k++) { const p = (d, y, j) => { const e = ring(d, j / N); return [e.x, y, e.z]; };
    quad(p(r.d, r.y, k), p(r.d, r.y, k + 1), p(r.d + TREAD, r.y, k + 1), p(r.d + TREAD, r.y, k)); quad(p(r.d + TREAD, r.y, k), p(r.d + TREAD, r.y, k + 1), p(r.d + TREAD, y1, k + 1), p(r.d + TREAD, y1, k)); } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  const steps = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x9b9a95, roughness: 0.9, side: THREE.DoubleSide })), lawn = new THREE.Mesh(new THREE.PlaneGeometry(PITCH.length + 14, PITCH.width + 14).rotateX(-Math.PI / 2), grey(0x3f7d2c));
  steps.castShadow = steps.receiveShadow = lawn.receiveShadow = true; const group = new THREE.Group(); group.add(steps, lawn); st.add({ group });
}
// Things that show halos and glare: people, rails in front of open ground, a corner, crates, lamps.
const extra = new THREE.Group(), r = rng(7), put = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; extra.add(m); return m; };
for (let i = 0; i < 9; i++) { const x = (r() - 0.5) * 9, z = -1 - r() * 9, m = grey([0x0f4c5c, 0xe8e2d2, 0x59636b][i % 3]); put(new THREE.CapsuleGeometry(0.23, 0.95, 6, 16), m, x, 0.7, z); put(new THREE.SphereGeometry(0.125, 20, 14), grey(0xc49a7c), x, 1.58, z); }
const steel = new THREE.MeshStandardMaterial({ color: 0xb8bec2, roughness: 0.35, metalness: 0.9 }), rail = (x0, z0, n) => { for (let i = 0; i <= n; i++) put(new THREE.CylinderGeometry(0.02, 0.02, 1.1, 8), steel, x0 + i * 1.2, 0.55, z0); for (const y of [0.35, 0.72, 1.1]) put(new THREE.CylinderGeometry(0.022, 0.022, n * 1.2, 8).rotateZ(Math.PI / 2), steel, x0 + n * 0.6, y, z0); };
rail(-8, 40.5, 14); rail(-6, -3.5, 5);
put(new THREE.BoxGeometry(6, 3, 0.3), grey(0xd8d4cb), 13, 1.5, -4); put(new THREE.BoxGeometry(0.3, 3, 6), grey(0xd8d4cb), 16, 1.5, -1); put(new THREE.BoxGeometry(1, 1, 1), grey(0x9a6a3a), 14.2, 0.5, -3.2); put(new THREE.BoxGeometry(0.7, 0.6, 0.7), grey(0x9a6a3a), 14.1, 1.3, -3.2);
for (let i = 0; i < 24; i++) { const e = ring(30, (i + 0.5) / 24), m = put(new THREE.BoxGeometry(5, 1.1, 0.4), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.94, 0.84).multiplyScalar(9) }), e.x, 47, e.z); m.lookAt(0, 0, 0); m.castShadow = false; }
st.add({ group: extra });
for (const p of parts) { const mod = await import(`../js/${p}.js`), make = Object.entries(mod).find(([k, f]) => /^build[A-Z]/.test(k) && typeof f === 'function'); st.add(make[1](ctx)); }
if (q.get('clay')) { scene.overrideMaterial = new THREE.MeshBasicMaterial({ color: 0xbababa, side: THREE.DoubleSide }); scene.background = new THREE.Color(0x888888); }

const plain = renderer.render.bind(renderer); let post, inside = false;
if (fx !== 'off') {
  post = makePost(renderer, scene, camera, quality); if (fx === 'ao' || fx === 'bloom') post.debug({ only: fx }); if (q.get('aa')) post.debug({ aa: q.get('aa') }); if (q.get('samples')) post.debug({ samples: +q.get('samples') });
  const look = { grade: q.get('clay') ? 'neutral' : q.get('grade') || ctx.state.mode, snap: true }; for (const k of ['exposure', 'bloom', 'ao', 'vignette']) if (q.get(k)) look[k] = +q.get(k); post.setLook(look);
  renderer.render = (s, c) => { if (inside || s !== scene) return plain(s, c); inside = true; if (q.get('turn')) camera.rotateOnWorldAxis(camera.up, q.get('turn') / 60 * Math.PI / 180); post.render(1 / 60); inside = false; };
}
if (q.get('gpu')) {                                    // needs real time, not the virtual clock of shot.sh
  renderer.setPixelRatio(1); renderer.setSize(1280, 720); camera.aspect = 16 / 9; camera.updateProjectionMatrix(); post?.setSize(1280, 720);
  const gl = renderer.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'), px = new Uint8Array(4), names = q.get('gpu') === '1' ? ['medium'] : q.get('gpu').split(','), sums = {}, wait = []; let n = 0, mode = '';
  console.log('GPU timer ' + !!ext + ' on ' + gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL || gl.RENDERER)); post ??= makePost(renderer, scene, camera, 'medium');
  // One query per draw of a pass, and one for the scene: each pass has a named material.
  renderer.render = (s, c) => { const query = ext && gl.createQuery(); if (query) gl.beginQuery(ext.TIME_ELAPSED_EXT, query); plain(s, c); if (query) { gl.endQuery(ext.TIME_ELAPSED_EXT); if (n % 40 >= 10) wait.push([mode, s === scene ? 'scene' : s.material.name, query, n]); } };
  const tick = () => {
    mode = names[Math.floor(n / 40) % names.length]; if (n % 40 === 0) { const [level, how] = mode.split('*'); post.setQuality(level); post.debug({ samples: +how || null, aa: how === 'smaa' ? 'smaa' : 'taa' }); } post.render(1 / 60); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    for (let i = wait.length - 1; i >= 0; i--) { const [m, k, w, f] = wait[i]; if (gl.getQueryParameter(w, gl.QUERY_RESULT_AVAILABLE)) { const o = (sums[m] ??= {})[k] ??= {}; o[f] = (o[f] || 0) + gl.getQueryParameter(w, gl.QUERY_RESULT) / 1e6; wait.splice(i, 1); } }
    if (++n < names.length * 40 * 4) return void setTimeout(tick, 4);
    for (const m of names) { let all = 0; const line = Object.entries(sums[m]).map(([k, o]) => { const v = Object.values(o).sort((x, y) => x - y), t = v[Math.floor(v.length * 0.3)]; if (k !== 'scene') all += t; return `${k} ${t.toFixed(2)}`; }); console.log(`GPU ${m}: passes ${all.toFixed(2)} ms = ${line.join(', ')}`); }
    console.log('GPU done'); };
  setTimeout(tick, 500);
} else st.run();
