// Sky and light: day, dusk, night. One dome shader (gradient, sun or moon, clouds, far ridges), stars, four lights in all:
// `sun` (the only shadow caster; the moon at night), `hemi`, and two flood lights without shadows at the roof ring.
//
// For the integrator:
//   const sky = buildSky(ctx); scene.add(sky.group); scene.fog = sky.fog;
//   sky.jump(mode)          switch without a fade; afterwards PMREMGenerator.fromScene(sky.envScene) gives the environment of that mode
//   sky.exposure, sky.envIntensity    the values for this moment (they fade); sky.look[mode] holds the fixed ones
//   sky.refreshShadow(), or state.shadowDirty = true    the shadow map is drawn on demand only (and when mode or zone change):
//                           use one of them when something that casts a shadow was shown, hidden or moved
//   sky.indoor = 0..1       takes sun and floods away in closed rooms (the floods cast no shadow, so they would shine through walls)
import { ring, FACADE, ROOF, FRONT } from './plan.js';
import { rng } from './util.js';

const MODES = ['day', 'dusk', 'night'];

/** Weights of the three modes, moving towards state.mode in `seconds`. Shared by sky and shell so that both fade alike. */
export class ModeFade {
  constructor(mode, seconds = 3) { this.seconds = seconds; this.w = { day: 0, dusk: 0, night: 0 }; this.w[mode] = 1; this.moving = true; }
  jump(mode) { for (const m of MODES) this.w[m] = +(m === mode); this.moving = true; }
  /** Returns true while something changes (and once after a jump). */
  step(dt, mode) {
    const was = this.moving; this.moving = false;
    for (const m of MODES) { const goal = +(m === mode), d = goal - this.w[m]; if (d) { this.moving = true; this.w[m] = Math.abs(d) <= dt / this.seconds ? goal : this.w[m] + Math.sign(d) * dt / this.seconds; } }
    return was || this.moving;
  }
  mix(a) { const s = this.w.day + this.w.dusk + this.w.night; return (a.day * this.w.day + a.dusk * this.w.dusk + a.night * this.w.night) / s; }
}

const LOOK = {
  day: { dir: [-90, 118, 70], sun: 0xfff0da, sunI: 3.4, hemiSky: 0xc4dcf5, hemiGround: 0x948d78, hemiI: 0.55, flood: 0, fog: 0xc6d7e4, fogD: 0.00095, exposure: 0.82, env: 0.62,
    zenith: 0x2a68b4, mid: 0x7fb0dd, horizon: 0xd3e2ec, glow: 0xfff4e0, glowI: 0.5, cloudLit: 0xffffff, cloudDark: 0xa9b9cb, cover: 0.5, ridge: 0x8ba6bd, ground: 0x8b8a80, disc: 14, stars: 0 },
  dusk: { dir: [-100, 24, 62], sun: 0xffa866, sunI: 2.7, hemiSky: 0x93a2c4, hemiGround: 0x6b5f55, hemiI: 0.6, flood: 0.5, fog: 0xc2a08e, fogD: 0.00105, exposure: 0.95, env: 0.68,
    zenith: 0x27406f, mid: 0x7f88a6, horizon: 0xf4b482, glow: 0xff8a48, glowI: 1.0, cloudLit: 0xffb486, cloudDark: 0x625f7e, cover: 0.47, ridge: 0x6d6580, ground: 0x4c4544, disc: 9, stars: 0.03 },
  night: { dir: [70, 95, 60], sun: 0x9fb6ee, sunI: 0.22, hemiSky: 0x3f5080, hemiGround: 0x33343a, hemiI: 1.0, flood: 1, fog: 0x18223a, fogD: 0.00125, exposure: 1.0, env: 0.85,
    zenith: 0x050a19, mid: 0x0c1630, horizon: 0x202e4c, glow: 0x5a78b8, glowI: 0.1, cloudLit: 0x2a3654, cloudDark: 0x0b1122, cover: 0.52, ridge: 0x0d1424, ground: 0x14161a, disc: 1.1, stars: 1 },
};
const COLOURS = ['zenith', 'mid', 'horizon', 'glow', 'cloudLit', 'cloudDark', 'ridge', 'ground'], NUMBERS = ['glowI', 'cover', 'disc'];

/** Tileable value noise n x n, summed over octaves, in 0..1. */
export function tileNoise(n, seed, base, octaves, gain = 0.52) {
  const acc = new Float32Array(n * n); let amp = 1, sum = 0;
  for (let o = 0; o < octaves; o++) {
    const f = base << o, r = rng(seed + o), g = new Float32Array(f * f).map(() => r());
    for (let y = 0; y < n; y++) { const v = y / n * f, j = Math.floor(v), b = v - j, sb = b * b * (3 - 2 * b), j1 = (j + 1) % f;
      for (let x = 0; x < n; x++) { const u = x / n * f, i = Math.floor(u), a = u - i, sa = a * a * (3 - 2 * a), i1 = (i + 1) % f;
        acc[y * n + x] += amp * ((g[j * f + i] * (1 - sa) + g[j * f + i1] * sa) * (1 - sb) + (g[j1 * f + i] * (1 - sa) + g[j1 * f + i1] * sa) * sb); } }
    sum += amp; amp *= gain;
  }
  return acc.map(v => v / sum);
}
/** Four independent noise channels in one texture. */
function noiseTexture(THREE, n) {
  const data = new Uint8Array(n * n * 4);
  for (let c = 0; c < 4; c++) { const a = tileNoise(n, 900 + c * 31, 4, 5); for (let i = 0; i < n * n; i++) data[i * 4 + c] = Math.round(255 * Math.min(1, Math.max(0, (a[i] - 0.5) * 1.55 + 0.5))); }
  const t = new THREE.DataTexture(data, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
/** Outlines of three far ridges round the horizon, as heights 0..1 in r, g, b. Midpoint displacement, periodic. */
function ridgeTexture(THREE, n) {
  const data = new Uint8Array(n * 4);
  for (let c = 0; c < 3; c++) {
    const h = new Float32Array(n), r = rng(70 + c), step0 = n / (8 << c); let amp = 1;
    for (let i = 0; i < n; i += step0) h[i] = r();
    for (let s = step0; s > 1; s /= 2) { amp *= 0.52; for (let i = 0; i < n; i += s) h[i + s / 2] = (h[i] + h[(i + s) % n]) / 2 + (r() - 0.5) * amp; }
    let lo = Infinity, hi = -Infinity; for (const v of h) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    for (let i = 0; i < n; i++) data[i * 4 + c] = Math.round(255 * (h[i] - lo) / (hi - lo));
  }
  const t = new THREE.DataTexture(data, n, 1); t.wrapS = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

// The dome follows the camera by itself: only the rotation of the view matrix is used, and the depth is set to the far plane.
const FAR = `
  #ifdef USE_REVERSED_DEPTH_BUFFER
    gl_Position.z = 0.0;
  #else
    gl_Position.z = gl_Position.w;
  #endif
`;
const domeVertex = `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); ${FAR} }`;
const domeFragment = `
  uniform vec3 haze2, zenith, mid, horizon, glow, cloudLit, cloudDark, ridge, ground, sunDir, sunColour; uniform float glowI, cover, disc, time; uniform sampler2D noise, ridges; varying vec3 vDir;
  void main() {
    vec3 d = normalize(vDir); float h = d.y, up = max(h, 0.0), mu = max(dot(d, sunDir), 0.0);
    vec3 col = mix(horizon, mid, 1.0 - exp(-up * 9.0)); col = mix(col, zenith, 1.0 - exp(-up * 2.1));
    float low = exp(-up * 5.0);
    col += glow * glowI * (0.55 * pow(mu, 5.0) * low + 0.35 * pow(mu, 40.0));
    if (h > 0.0) {
      #ifndef ENV
        col += sunColour * disc * smoothstep(0.99990, 0.99996, mu) + sunColour * disc * 0.02 * pow(mu, 900.0);
      #endif
      vec2 p = d.xz / (h + 0.16) * 0.16 + time * vec2(0.00045, 0.0002), toSun = sunDir.xz * 0.02;
      float n = texture2D(noise, p).r * 0.58 + texture2D(noise, p * 2.9 + 0.3).g * 0.28 + texture2D(noise, p * 7.3 + time * 0.0006).b * 0.14;
      float m = texture2D(noise, p + toSun).r * 0.58 + texture2D(noise, p * 2.9 + 0.3 + toSun * 2.0).g * 0.28 + 0.07;
      float c = smoothstep(cover, cover + 0.24, n) * smoothstep(0.015, 0.16, h), lit = clamp(0.62 + (n - m) * 3.2 - (n - cover) * 0.9, 0.0, 1.0);
      col = mix(col, mix(cloudDark, cloudLit, lit) + glow * glowI * 0.5 * pow(mu, 8.0), c * 0.86);
      // three ridges in the haze, the nearest darkest
      float a = atan(d.z, d.x) * 0.15915494; vec3 r = texture2D(ridges, vec2(a, 0.5)).rgb, top = vec3(0.075, 0.056, 0.042) + r * vec3(0.105, 0.062, 0.034), e = vec3(0.0011);
      vec3 on = 1.0 - smoothstep(top - e, top + e, vec3(h)), haze = horizon + glow * glowI * 0.4 * pow(mu, 5.0);
      vec3 body = vec3(0.38, 0.6, 0.85) * smoothstep(vec3(0.0), top, vec3(h));                       // mist lies in the valleys
      col = mix(col, mix(haze, ridge, body.r), on.r); col = mix(col, mix(haze, ridge, body.g), on.g); col = mix(col, mix(haze, ridge, body.b), on.b);
    } else {
      #ifdef ENV
        col = mix(mix(horizon, ridge, 0.5), ground, smoothstep(0.0, 0.10, -h));
      #else
        col = mix(horizon + glow * glowI * 0.4 * pow(mu, 5.0), haze2, smoothstep(0.0, 0.05, -h));
      #endif
    }
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export function buildSky(ctx) {
  const { THREE, quality, state } = ctx, group = new THREE.Group(); group.name = 'sky';
  const fade = new ModeFade(state.mode), colour = new THREE.Color(), dir = new THREE.Vector3();

  // --- dome, stars
  const U = { noise: { value: noiseTexture(THREE, 256) }, ridges: { value: ridgeTexture(THREE, 2048) }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunColour: { value: new THREE.Color() }, time: { value: 0 } };
  for (const k of COLOURS) U[k] = { value: new THREE.Color() };
  U.haze2 = { value: new THREE.Color() };                                 // the colour of the fog
  for (const k of NUMBERS) U[k] = { value: 0 };
  const domeMaterial = env => new THREE.ShaderMaterial({ uniforms: { ...U }, vertexShader: domeVertex, fragmentShader: domeFragment, side: THREE.BackSide, depthWrite: false, fog: false, defines: env ? { ENV: 1 } : {} });
  const sphere = new THREE.SphereGeometry(1, 48, 24), dome = new THREE.Mesh(sphere, domeMaterial(false));
  dome.frustumCulled = false; dome.renderOrder = 50;                      // after the solid things, so that hidden sky costs nothing
  const envScene = new THREE.Scene(), envDome = new THREE.Mesh(sphere, domeMaterial(true)); envDome.frustumCulled = false; envScene.add(envDome);

  const r = rng(5), stars = 1400, sp = new Float32Array(stars * 3), sm = new Float32Array(stars);
  for (let i = 0; i < stars; i++) { const y = 0.03 + 0.97 * r(), a = r() * Math.PI * 2, q = Math.sqrt(1 - y * y); sp.set([q * Math.cos(a), y, q * Math.sin(a)], i * 3); sm[i] = 0.25 + 0.75 * r() ** 5; }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); sg.setAttribute('mag', new THREE.BufferAttribute(sm, 1));
  const starMaterial = new THREE.ShaderMaterial({ uniforms: { amount: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    vertexShader: `attribute float mag; varying float vMag; void main() { vMag = mag * smoothstep(0.02, 0.3, position.y); gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); ${FAR} gl_PointSize = 1.2 + 1.8 * mag; }`,
    fragmentShader: 'uniform float amount; varying float vMag; void main() { float q = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vec3(0.85, 0.9, 1.0) * vMag * amount * smoothstep(0.55, 0.2, q), 1.0); \n#include <colorspace_fragment>\n }' });
  const starField = new THREE.Points(sg, starMaterial); starField.frustumCulled = false; starField.renderOrder = -50;
  group.add(dome, starField);

  // --- lights
  const sun = new THREE.DirectionalLight(0xffffff, 1), hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1), size = { low: 1024, medium: 2048, high: 4096 }[quality];
  sun.castShadow = true; sun.shadow.mapSize.set(size, size); sun.shadow.autoUpdate = false; sun.target.position.set(0, 25, 0); group.add(sun, sun.target, hemi);
  // The floods stand for the whole ring of lamps: one over each long side, aimed across the pitch. Their range ends short of the facade.
  const floods = [-1, 1].map(s => { const l = new THREE.SpotLight(0xf4f7ff, 0, 150, 1.26, 0.4, 0); l.position.set(0, 54, s * (FRONT.hz + ROOF.inner - 2)); l.target.position.set(0, 0, -s * 14); group.add(l, l.target); return l; });

  // Shadow box: the bowl with its roof, seen from the sun. The far side reaches to where the shadow of the roof meets the ground.
  const hull = []; for (let i = 0; i < 48; i++) { const p = ring(FACADE.d + 5, i / 48); hull.push([p.x, 0, p.z], [p.x, 64, p.z]); }
  const ax = new THREE.Vector3(), ay = new THREE.Vector3(), q = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  function fit() {
    ax.crossVectors(UP, dir).normalize(); ay.crossVectors(dir, ax);
    let x = 0, y0 = 0, y1 = 0, z0 = 0, z1 = 0;
    for (const p of hull) { q.set(...p).sub(sun.target.position); const u = q.dot(ax), v = q.dot(ay), w = q.dot(dir); x = Math.max(x, Math.abs(u)); y0 = Math.min(y0, v); y1 = Math.max(y1, v); z0 = Math.min(z0, w); z1 = Math.max(z1, w); }
    const reach = Math.min(340, 64 / dir.y), dist = z1 + 10, c = sun.shadow.camera;
    sun.position.copy(sun.target.position).addScaledVector(dir, dist);
    Object.assign(c, { left: -x - 1, right: x + 1, bottom: y0 - 1, top: y1 + 1, near: 1, far: dist - z0 + reach }); c.updateProjectionMatrix();
    sun.shadow.bias = -0.12 / c.far; sun.shadow.normalBias = 0.1 * 2048 / size;
  }

  const fog = new THREE.FogExp2(0xffffff, 0.001);
  const mixColour = (key, out) => { let R = 0, G = 0, B = 0, s = 0; for (const m of MODES) { const w = fade.w[m]; if (!w) continue; colour.set(LOOK[m][key]); R += colour.r * w; G += colour.g * w; B += colour.b * w; s += w; } return out.setRGB(R / s, G / s, B / s, THREE.LinearSRGBColorSpace); };
  const mixNumber = key => { let v = 0, s = 0; for (const m of MODES) { v += LOOK[m][key] * fade.w[m]; s += fade.w[m]; } return v / s; };

  const sky = { group, sun, hemi, floods, fog, envScene, indoor: 0, exposure: 1, envIntensity: 1,
    look: Object.fromEntries(MODES.map(m => [m, { exposure: LOOK[m].exposure, envIntensity: LOOK[m].env }])),
    refreshShadow(frames = 2) { pending = Math.max(pending, frames); },
    jump(mode) { state.mode = mode; fade.jump(mode); apply(); pending = 3; },
    update };
  let pending = 3, settle = 1.5, zone = state.zone, lastIndoor = 0;

  function apply() {
    dir.set(0, 0, 0); for (const m of MODES) { q.set(...LOOK[m].dir).normalize(); dir.addScaledVector(q, fade.w[m]); } dir.normalize();
    U.sunDir.value.copy(dir); for (const k of COLOURS) mixColour(k, U[k].value); for (const k of NUMBERS) U[k].value = mixNumber(k);
    mixColour('sun', sun.color); U.sunColour.value.copy(sun.color); mixColour('hemiSky', hemi.color); mixColour('hemiGround', hemi.groundColor); mixColour('fog', fog.color); U.haze2.value.copy(fog.color);
    fog.density = mixNumber('fogD'); sky.exposure = mixNumber('exposure'); sky.envIntensity = mixNumber('env'); starMaterial.uniforms.amount.value = mixNumber('stars'); starField.visible = mixNumber('stars') > 0.01;
    const open = 1 - sky.indoor; sun.intensity = mixNumber('sunI') * open; hemi.intensity = mixNumber('hemiI') * (1 - 0.6 * sky.indoor); const lamps = mixNumber('flood'); for (const l of floods) { l.intensity = 4.4 * lamps * open; l.visible = lamps > 0; }   // a lamp that is off still costs 2 to 3 ms on an Intel UHD; by mode only, since a change rebuilds the shaders
    fit();
  }
  function update(dt, st) {
    U.time.value = st.time; const moving = fade.step(dt, st.mode);
    if (moving || sky.indoor !== lastIndoor) { lastIndoor = sky.indoor; apply(); }
    if (st.zone !== zone) { zone = st.zone; pending = Math.max(pending, 2); }
    if (st.shadowDirty) { st.shadowDirty = false; pending = Math.max(pending, 2); }                 // set by any part that shows something again
    if (settle > 0) settle -= dt;
    if (moving || settle > 0 || pending > 0) { sun.shadow.needsUpdate = true; pending--; }
  }
  apply();
  return sky;
}
