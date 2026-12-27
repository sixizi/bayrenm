// Common stage for the pages that show one part: same light, same lens, same numbers for everyone.
//   const st = makeStage({ views: { name: { from: [x,y,z], to: [x,y,z], fov? } } });
//   st.add(buildX(st.ctx)); st.run();
// Query: view=<name> | from=x,y,z&to=x,y,z   mode=day|dusk|night   q=low|medium|high   crowd=0..1   t=<seconds>
import * as THREE from '../vendor/three/three.module.js';
import { RoomEnvironment } from '../vendor/three/addons/environments/RoomEnvironment.js';
import * as plan from '../js/plan.js';
import { makeMaterials } from '../js/materials.js';
import { Colliders } from '../js/util.js';

export function makeStage({ views, indoor = false }) {
  const q = new URLSearchParams(location.search), quality = q.get('q') || 'medium', mode = q.get('mode') || 'day', nums = k => q.get(k)?.split(',').map(Number);
  document.body.style.cssText = 'margin:0;overflow:hidden;background:#000';
  const renderer = new THREE.WebGLRenderer({ antialias: true }); renderer.setSize(innerWidth, innerHeight); renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; document.body.append(renderer.domElement);
  const scene = new THREE.Scene(), v = views[q.get('view')] || Object.values(views)[0], from = nums('from') || v.from, to = nums('to') || v.to;
  const camera = new THREE.PerspectiveCamera(v.fov || 65, innerWidth / innerHeight, 0.1, 1200); camera.position.set(...from); camera.lookAt(...to);
  const look = { day: [0x9fc3e6, 0.5, 0xfff0d8, 3], dusk: [0x4a4a6a, 0.3, 0xffa566, 1.6], night: [0x070b14, 0.14, 0xcfdcff, 1.2] }[mode];
  scene.background = new THREE.Color(indoor ? 0x05070a : look[0]); scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.03).texture; scene.environmentIntensity = look[1];
  if (!indoor) { const sun = new THREE.DirectionalLight(look[2], look[3]); sun.position.set(-90, 130, 70); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.08;
    Object.assign(sun.shadow.camera, { left: -130, right: 130, top: 130, bottom: -130, near: 1, far: 400 }); scene.add(sun); }
  const state = { time: +(q.get('t') || 0), mode, crowd: +(q.get('crowd') || 0), playerPos: camera.position.clone(), zone: '' };
  const M = makeMaterials(renderer, quality), ctx = { THREE, plan, M, quality, colliders: new Colliders(), state }, parts = [], t0 = performance.now();
  return { ctx, scene, camera, renderer, add(part) { parts.push(part); scene.add(part.group); return part; },
    run() { const built = performance.now() - t0; let n = 0, sum = 0, last = 0; const gl = renderer.getContext(), px = new Uint8Array(4);
      renderer.setAnimationLoop(now => { const dt = last ? Math.min(0.1, (now - last) / 1000) : 0; last = now; state.time += dt; for (const p of parts) p.update?.(dt, state);
        const a = performance.now(); renderer.render(scene, camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (n++ > 2) sum += performance.now() - a;   // readPixels waits for the GPU
        if (n === 20) console.log(`STAGE built ${built.toFixed(0)} ms | frame ${(sum / (n - 3)).toFixed(1)} ms | calls ${renderer.info.render.calls} | triangles ${renderer.info.render.triangles} | textures ${renderer.info.memory.textures}`); }); } };
}
