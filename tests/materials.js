// Swatches of the material library: a ball and a slab of each, on one sheet.
import * as THREE from '../vendor/three/three.module.js';
import { RoomEnvironment } from '../vendor/three/addons/environments/RoomEnvironment.js';
import { makeMaterials, metreUV } from '../js/materials.js';
const r = new THREE.WebGLRenderer({ antialias: true }); r.setSize(innerWidth, innerHeight); r.toneMapping = THREE.ACESFilmicToneMapping; r.shadowMap.enabled = true; document.body.append(r.domElement);
const t0 = performance.now(), M = makeMaterials(r, new URLSearchParams(location.search).get('q') || 'medium'), ms = performance.now() - t0;
const s = new THREE.Scene(); s.background = new THREE.Color(0x1a1f23); s.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.03).texture; s.environmentIntensity = 0.55;
const sun = new THREE.DirectionalLight(0xfff1dc, 2.6); sun.position.set(-6, 9, 8); s.add(sun);
const names = Object.keys(M), cols = 7, rows = Math.ceil(names.length / cols), c = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.1, 100); c.position.set(0, 0, 21);
names.forEach((k, i) => { const x = (i % cols - (cols - 1) / 2) * 2.75, y = ((rows - 1) / 2 - Math.floor(i / cols)) * 2.6;
  const slab = new THREE.Mesh(metreUV(new THREE.BoxGeometry(2.3, 2.1, 0.1)), M[k]), ball = new THREE.SphereGeometry(0.55, 48, 32), uv = ball.attributes.uv; for (let j = 0; j < uv.count; j++) uv.setXY(j, uv.getX(j) * 3.4, uv.getY(j) * 1.7);
  const b = new THREE.Mesh(ball, M[k]); slab.position.set(x, y, 0); b.position.set(x, y, 0.75); s.add(slab, b);
  const l = document.createElement('div'); l.textContent = k; l.style.cssText = 'position:absolute;color:#fff;font:12px sans-serif;text-shadow:0 0 3px #000'; const v = new THREE.Vector3(x - 1.1, y - 0.95, 0.1); c.updateMatrixWorld(); v.project(c); l.style.left = (v.x + 1) / 2 * innerWidth + 'px'; l.style.top = (1 - v.y) / 2 * innerHeight - 8 + 'px'; document.body.append(l); });
r.render(s, c); console.log(`materials ${names.length}, made in ${ms.toFixed(0)} ms, calls ${r.info.render.calls}`);
