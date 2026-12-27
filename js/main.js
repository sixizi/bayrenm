// The integrator: owns renderer, frame loop and visitor, and wires the parts to each other. No part calls another one.
// Query (for tests and direct links): at=<stop id> | at=x,y,z,yaw,pitch   time=day|dusk|night   q=low|medium|high   crowd=0..1   hud=0   stats=1   fixed=1 (no dynamic resolution)
import * as THREE from '../vendor/three/three.module.js';
import { STOPS, PITCH } from './plan.js';
import { buildWorld } from './world.js';
import { makeInput } from './input.js';
import { Walker, surfaceAt, BODY } from './walk.js';
import { makeUI } from './ui.js';
import { makeAudio } from './audio.js';
import { makePost } from './post.js';

const q = new URLSearchParams(location.search), canvas = document.getElementById('view'), ui = makeUI(document.getElementById('ui')), audio = makeAudio(), input = makeInput(canvas);
const settings = { ...ui.settings }, CLOSED = new Set(['home', 'away', 'press', 'mixed']), INNER = new Set([...CLOSED, 'corridor', 'lobby', 'core']);
const SURFACE = { home: 'carpet', away: 'carpet', press: 'carpet', boxes: 'carpet', lobby: 'tile', corridor: 'concrete', mixed: 'tile', core: 'tile' };
let renderer, world, walker, post, camera, pmrem, envTarget, running = false, last = 0, tour = null, shooting = false, busy = false, prompt = '', bob = 0, goalAt = -1, eventAt = -1, indoor = 0, built = '';
const quality = { auto: !q.has('fixed'), scale: 1, max: 1, slow: 0, fast: 0, avg: 16 };

try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); } catch { ui.showError(); throw new Error('no WebGL 2'); }
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.info.autoReset = false;
camera = new THREE.PerspectiveCamera(settings.fov, 1, 0.08, 1400); camera.rotation.order = 'YXZ';

// ---- size: the drawing buffer shrinks when the GPU cannot keep up, and grows again when it can
function resize() {
  const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight), cap = { low: 1, medium: 1.25, high: 2 }[settings.quality] || 1.25;
  quality.max = Math.min(devicePixelRatio || 1, cap); renderer.setPixelRatio(quality.max * quality.scale); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); post?.setSize(w, h);
}
function adapt(ms) {
  quality.avg += (Math.min(ms, 120) - quality.avg) * 0.06; if (document.hidden || !quality.auto) return;
  quality.slow = quality.avg > 25 ? quality.slow + 1 : 0; quality.fast = quality.avg < 17.5 ? quality.fast + 1 : 0;
  const to = quality.slow > 45 ? Math.max(0.6, quality.scale - 0.1) : quality.fast > 600 ? Math.min(1, quality.scale + 0.1) : quality.scale;
  if (Math.abs(to - quality.scale) > 0.01) { quality.scale = to; quality.slow = quality.fast = 0; resize(); }
}
addEventListener('resize', resize);

// ---- light
function setTime(mode) {
  const sky = world.parts.sky; world.state.mode = mode; if (!sky) return;
  sky.jump?.(mode); sky.update?.(0, world.state); const old = envTarget; envTarget = pmrem.fromScene(sky.envScene, 0, 0.1, 2000); world.scene.environment = envTarget.texture; old?.dispose(); world.state.shadowDirty = true;
}
/** While the visitor is inside: a short curtain with the name of the hour, since the shaders are built anew for other lamps. */
async function changeTime() {
  busy = true; try { do { const mode = settings.time; await ui.fade(true, { text: { day: '白昼', dusk: '黄昏', night: '夜场' }[mode], ms: 260 }); setTime(mode); await post.compile(); } while (settings.time !== world.state.mode); } finally { busy = false; last = 0; }
  draw(0); await ui.fade(false, { ms: 360 }); if (settings.quality !== built) apply('quality');            // chosen while the curtain was down
}
function light() {
  const sky = world.parts.sky, id = world.state.zone, goal = INNER.has(id) ? 1 : id === 'tunnel' ? Math.min(1, Math.max(0, (-44 - walker.z) / 12)) : 0; indoor = goal;
  if (sky) { sky.indoor = indoor; world.scene.environmentIntensity = (sky.envIntensity ?? 0.6) * (1 - 0.35 * indoor); }
  post.setLook({ exposure: (sky?.exposure ?? 1) * (1 - indoor) + 1.0 * indoor, grade: indoor > 0.5 ? 'indoor' : world.state.mode });
}

// ---- building and rebuilding
async function load() {
  busy = true; running = false; ui.show('loading'); const keep = walker && { x: walker.x, y: walker.y, z: walker.z, yaw: walker.yaw };
  if (world) { post.dispose?.(); world.scene.traverse(o => { o.geometry?.dispose(); for (const m of [].concat(o.material || [])) { for (const k in m) if (m[k]?.isTexture) m[k].dispose(); m.dispose(); } }); }
  resize(); built = settings.quality; world = await buildWorld(renderer, { quality: built, mode: settings.time, crowd: settings.crowd }, (p, text) => ui.setProgress(p * 0.94, text));
  renderer.setOpaqueSort(world.nearFirst); pmrem ??= new THREE.PMREMGenerator(renderer); walker = new Walker(world.colliders); const sky = world.parts.sky; if (sky?.fog) world.scene.fog = sky.fog;
  post = makePost(renderer, world.scene, camera, settings.quality); setTime(settings.time); resize();
  for (let n = 1, k = 0; n && k < 400; k++) { n = world.parts.inside?.prepare?.() || 0; if (k % 4 === 0) { ui.setProgress(0.95, '擦亮最后一块玻璃'); await new Promise(r => setTimeout(r)); } }
  ui.setProgress(0.97, '调试灯光'); await post.compile(); goTo(keep || STOPS[0]); ui.setProgress(1, '开门迎客'); await new Promise(r => setTimeout(r, 60)); busy = false; running = true; last = 0;
}
function goTo(p) { walker.place(p); if (p.pitch) walker.pitch = p.pitch; follow(0); world.update(0, camera.position); world.state.shadowDirty = true; }

// ---- the visitor
/** The angle of view is given for the height. A phone held upright would see only a slit: there the width gets at least 52 degrees. */
const lens = () => Math.min(100, Math.max(settings.fov, 2 * Math.atan(Math.tan(26 * Math.PI / 180) / camera.aspect) * 180 / Math.PI));
function follow() {
  const b = settings.bob && !matchMedia('(prefers-reduced-motion: reduce)').matches ? bob : 0, a = walker.stride / 0.72 * Math.PI;
  camera.position.set(walker.x, walker.eyeY + Math.abs(Math.sin(a)) * 0.026 * b, walker.z); camera.rotation.set(walker.pitch, walker.yaw + Math.PI, 0); const fov = lens(); if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
}
const nearLift = () => { let best = null, d = 1.7; for (const l of world.parts.inside?.lifts || []) { if (Math.abs(l.y - walker.y) > 0.8) continue; const e = Math.hypot(l.x - walker.x, l.z - walker.z); if (e < d) { d = e; best = l; } } return best; };
const nearBall = () => { const b = world.parts.ball?.ball; return !!b && walker.y < 0.5 && Math.hypot(b.p[0] - walker.x, b.p[2] - walker.z) < 1.6; };
function use() {
  const l = nearLift(); if (l) { const all = world.parts.inside.lifts; ui.openLift(l.id, [l, ...l.to.map(id => all.find(o => o.id === id))].sort((a, b) => b.y - a.y)); return; }
  shoot(0.55);
}
function shoot(power) { if (!world.parts.ball) return; const d = new THREE.Vector3(); camera.getWorldDirection(d); if (world.parts.ball.kick(d, power)) audio.kick(power); }
function hints() {
  const l = nearLift(), b = !l && nearBall(), key = l ? 'lift' : b ? 'ball' : ''; if (key === prompt) return; prompt = key;
  ui.setPrompt(l ? { key: 'E', text: '乘电梯' } : b ? { key: 'E', text: '射门', quick: true } : null);
}
function listen() {
  const s = world.state, e = s.ballEvent; if (walker.stepped) audio.step(SURFACE[s.zone] || (Math.abs(walker.x) < PITCH.length / 2 + 4 && Math.abs(walker.z) < PITCH.width / 2 + 4 && walker.y < 0.1 ? 'grass' : surfaceAt(walker.x, walker.z, walker.y)), walker.speed);
  if (e && e.time !== eventAt) { eventAt = e.time; if (e.type !== 'reset' && e.speed > 1.5) audio.kick(Math.min(0.6, e.speed / 30)); }
  if (s.goalAt !== undefined && s.goalAt !== goalAt) { goalAt = s.goalAt; if (goalAt > 0) { audio.whistle('long'); audio.cheer(1); } }
  const z = world.zone; audio.setZone({ indoor: z ? (z.indoor === false ? 0.2 : INNER.has(z.id) ? 1 : 0.55) : 0, reverb: z?.reverb ?? 0.45 });
}

// ---- frame
function frame(now) {
  requestAnimationFrame(frame); if (!running || busy) return;
  const ms = last ? now - last : 16, dt = Math.min(0.1, ms / 1000); last = now; adapt(ms);
  if (!ui.blocking) {
    const t = ui.input.look?.(); if (t && (t.dx || t.dy)) input.turnBy(t.dx, t.dy); input.setStick(ui.input.y || 0, ui.input.x || 0, ui.input.run); const [dx, dy] = input.takeLook(), m = input.move();
    if (dx || dy) walker.look(dx, dy); if (tour !== null && (m.f || m.s || dx || dy)) tour.still = true; if (tour !== null && !tour.still) walker.yaw += Math.sin((tour.t += dt) * 0.35) * 0.05 * dt;
    walker.update(dt, m); bob += ((walker.grounded ? Math.min(1, walker.speed / 1.5) : 0) - bob) * Math.min(1, dt * 8);
  } else walker.update(dt, { f: 0, s: 0, run: false });
  draw(dt); listen(); hints(); audio.update(dt); ui.setVisitor(walker.x, walker.y, walker.z, walker.yaw);
  const name = world.zone?.name || (Math.abs(walker.x) < 53 && Math.abs(walker.z) < 35 && walker.y < 0.5 ? '球场草坪' : walker.y > 0.6 ? '看台' : '场外广场'); ui.setZone(name);
}
function draw(dt) {
  follow(); world.update(dt, camera.position); const shut = CLOSED.has(world.state.zone); for (const k of ['bowl', 'crowd', 'shell', 'pitch', 'ball']) if (world.parts[k]) world.parts[k].group.visible = !shut;
  light(); renderer.info.reset(); post.render(dt);
}

// ---- wiring
const wake = () => { input.setActive(true); input.lock(); };
async function travel(name, p) { if (busy) return; await ui.travel(name, () => goTo(p)); audio.ui('arrive'); }
ui.on('start', async s => { Object.assign(settings, s); audio.start(); applyAll(); await load(); ui.show('hud'); wake(); });
ui.on('pause', () => input.setActive(false)); ui.on('resume', () => { last = 0; wake(); });
ui.on('travel', id => { const s = STOPS.find(o => o.id === id); if (s) { stopTour(); travel(s.name, s); } });
ui.on('lift', id => { const l = world.parts.inside.lifts.find(o => o.id === id); if (l) travel(l.name, l); });
ui.on('action', use); ui.on('sound', n => audio.ui(n));
ui.on('setting', (k, v) => { settings[k] = v; apply(k); });
ui.on('tour', a => { if (a === 'stop') return stopTour(); const i = a === 'start' ? 0 : ((tour?.index ?? 0) + (a === 'prev' ? STOPS.length - 1 : 1)) % STOPS.length; tour = { index: i, t: 0, still: false }; audio.ui('travel'); travel(STOPS[i].name, STOPS[i]).then(() => tour && ui.setTour(tour.index)); });
ui.on('photo', async a => { if (a !== 'shoot' || shooting) return; shooting = true; draw(0); await ui.savePhoto(canvas); shooting = false; });
function stopTour() { tour = null; ui.setTour(null); }
function apply(k) {
  if (k === 'volume') audio.setVolume(settings.volume); else if (k === 'muted') audio.setMuted(settings.muted); else if (k === 'sensitivity') input.setSensitivity(settings.sensitivity);
  else if (k === 'crowd') { audio.setCrowd(settings.crowd); if (world) world.state.crowd = settings.crowd; } else if (k === 'time') { if (world && !busy) changeTime(); }
  else if (k === 'quality' && world && !busy) { quality.scale = 1; load().then(() => { ui.show('hud'); wake(); }); }
}
function applyAll() { for (const k of ['volume', 'muted', 'sensitivity', 'crowd']) apply(k); }
input.on('key', code => { if (ui.blocking || busy) return; if (code === 'KeyE') use(); else if (code === 'KeyF') shoot(0.95); });
input.on('action', () => { if (!ui.blocking && nearBall()) shoot(0.75); });
input.on('unlocked', () => { if (!ui.blocking) ui.open('pause'); });
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); running = false; ui.showError('显卡暂时中断了画面。请刷新页面，或在设置里选择“流畅”画质。'); });

requestAnimationFrame(frame);
if (q.has('at')) direct(); else { resize(); ui.show('title'); }

/** Opens at a place without the title screen: for direct links and for screenshots. */
async function direct() {
  for (const [k, v] of [['time', q.get('time')], ['quality', q.get('q')], ['crowd', q.has('crowd') ? +q.get('crowd') : null]]) if (v !== null) { settings[k] = v; ui.set(k, v); }
  const a = q.get('at'), n = a.split(',').map(Number), t0 = performance.now(); await load(); goTo(STOPS.find(s => s.id === a) || { x: n[0] || 0, y: n[1] || 0, z: n[2] || 0, yaw: n[3] || 0, pitch: n[4] || 0 }); ui.show('hud'); if (q.get('hud') === '0') ui.setHud(false); input.setActive(true);
  if (q.has('stats')) setTimeout(() => console.log(`ARENA ready ${Math.round(performance.now() - t0)} ms | parts ${Object.entries(world.times).map(e => e.join(' ')).join(', ')} | failed ${world.failed.join() || 'none'} | zone ${world.state.zone || '-'} | y ${walker.y.toFixed(2)} | calls ${renderer.info.render.calls} | triangles ${renderer.info.render.triangles} | textures ${renderer.info.memory.textures}`), +(q.get('stats')) || 1200);
}
globalThis.__arena = { get world() { return world; }, get walker() { return walker; }, get post() { return post; }, renderer, camera, quality, settings, ui, goTo: p => goTo(p), BODY };
