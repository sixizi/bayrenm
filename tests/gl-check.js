// Smallest possible page: does this browser render WebGL2 through the vendored three.js?
import * as THREE from '../vendor/three/three.module.js';
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
r.setSize(innerWidth, innerHeight); document.body.append(r.domElement);
const s = new THREE.Scene(), c = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 100);
c.position.set(3, 2, 4); c.lookAt(0, 0, 0);
s.add(new THREE.HemisphereLight(0xffffff, 0x334455, 2), new THREE.Mesh(new THREE.TorusKnotGeometry(1, 0.35, 128, 24), new THREE.MeshStandardMaterial({ color: 0xc58a3a, metalness: 0.6, roughness: 0.35 })));
r.render(s, c);
const gl = r.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info');
document.getElementById('o').textContent = `three r${THREE.REVISION} | ${gl.getParameter(gl.VERSION)} | ${e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : '?'}`;
